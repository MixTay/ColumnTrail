// One implementation for Node and the offline page. No module loader in the browser.
(function expose(api) {
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ColumnTrail = api;
})(function createAPI() {
  'use strict';

  const delimiters = [',', ';', '\t', '|'];
  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_COLUMNS = 512;
  const MAX_NAME = 256;

  class InputError extends Error {
    constructor(message) {
      super(message);
      this.name = 'InputError';
    }
  }

  function decode(bytes) {
    if (bytes.byteLength > MAX_BYTES) throw new InputError('File exceeds 8 MiB.');
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new InputError('Cannot decode this file. Export it as UTF-8.');
    }
  }

  function validateDelimiter(value) {
    if (!delimiters.includes(value)) {
      throw new InputError('Choose comma, semicolon, tab or pipe as the separator.');
    }
    return value;
  }

  // Count only separators outside quotes in the first non-empty logical record.
  function detect(text, fallback) {
    const counts = new Map(delimiters.map(char => [char, 0]));
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') quoted = !quoted; // Escaped pairs toggle twice.
      if (quoted) continue;
      if (c === '\r' || c === '\n') break;
      if (counts.has(c)) counts.set(c, counts.get(c) + 1);
    }
    const best = Math.max(...counts.values());
    if (best === 0) return fallback;
    const winners = delimiters.filter(c => counts.get(c) === best);
    if (winners.length > 1) {
      throw new InputError('Ambiguous header. Select a separator explicitly.');
    }
    return winners[0];
  }

  function validateColumns(columns) {
    if (!Array.isArray(columns) || !columns.length || columns.length > MAX_COLUMNS) {
      throw new InputError('Expected 1 to 512 column names.');
    }
    const seen = new Set();
    for (let i = 0; i < columns.length; i++) {
      const name = columns[i];
      if (typeof name !== 'string' || !name.trim() || name.includes('\0')) {
        throw new InputError(`Invalid or empty header in column ${i + 1}.`);
      }
      if (name.length > MAX_NAME) throw new InputError(`Header ${i + 1} exceeds 256 characters.`);
      if (seen.has(name)) throw new InputError(`Duplicate header in column ${i + 1}.`);
      seen.add(name);
    }
    return columns.slice();
  }

  function validateContract(value) {
    if (!value || value.version !== 1) throw new InputError('Expected a ColumnTrail v1 contract.');
    return {
      version: 1,
      delimiter: validateDelimiter(value.delimiter),
      columns: validateColumns(value.columns)
    };
  }

  function parseContract(json) {
    let contract;
    try {
      contract = JSON.parse(json.replace(/^\uFEFF/, ''));
    } catch {
      throw new InputError('Invalid contract JSON. Select a saved ColumnTrail contract.');
    }
    return validateContract(contract);
  }

  // Retain header names and a bounded sample of bad widths. Never collect row values.
  function inspect(raw, override, fallback = ',') {
    if (typeof raw !== 'string') throw new InputError('Expected CSV text.');
    const text = raw.replace(/^\uFEFF?[\r\n]*/, '');
    if (!text) throw new InputError('No header found. Select a CSV with a header row.');
    if (text.includes('\0')) throw new InputError('NUL character detected. Export as UTF-8 text.');
    const delimiter = override == null ? detect(text, fallback) : validateDelimiter(override);
    const columns = [];
    const samples = [];
    let field = '';
    let width = 0;
    let records = 0;
    let malformed = 0;
    let state = 'start';

    function fail(reason) {
      throw new InputError(`${reason} in record ${records + 1}, column ${width + 1}.`);
    }

    function append(c) {
      if (records !== 0) return;
      if (field.length >= MAX_NAME) fail('Header longer than 256 characters');
      field += c;
    }

    function endField() {
      if (++width > MAX_COLUMNS) throw new InputError(`Record ${records + 1} exceeds 512 columns.`);
      if (records === 0) columns.push(field);
      field = '';
      state = 'start';
    }

    function endRecord() {
      if (!width && state === 'start') return; // Ignore physically blank lines only.
      endField();
      records++;
      if (records === 1) {
        validateColumns(columns);
      } else if (width !== columns.length) {
        malformed++;
        if (samples.length < 5) samples.push({ record: records, fields: width });
      }
      width = 0;
    }

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (state === 'quoted') {
        if (char !== '"') append(char);
        else if (text[i + 1] === '"') {
          append('"');
          i++;
        } else state = 'closed';
      } else if (char === delimiter) {
        endField();
      } else if (char === '\n' || char === '\r') {
        endRecord();
        if (char === '\r' && text[i + 1] === '\n') i++;
      } else if (state === 'closed') {
        fail('Unexpected text after a closing quote');
      } else if (char === '"') {
        if (state !== 'start') fail('Unexpected quote');
        state = 'quoted';
      } else {
        state = 'plain';
        append(char);
      }
    }
    if (state === 'quoted') fail('Unclosed quote');
    endRecord();
    return { delimiter, columns, rows: records - 1, malformed, samples };
  }

  function createContract(text, options = {}) {
    const info = inspect(text, options.delimiter);
    if (info.malformed) {
      throw new InputError(`Reference record ${info.samples[0].record} has a different width from the header.`);
    }
    return { version: 1, delimiter: info.delimiter, columns: info.columns };
  }

  function check(contract, text, options = {}) {
    const expected = validateContract(contract);
    const { delimiter, columns, rows, malformed, samples } =
      inspect(text, options.delimiter, expected.delimiter);
    const issues = [];
    const oldNames = new Set(expected.columns);
    const newNames = new Set(columns);
    const missing = expected.columns.filter(name => !newNames.has(name));
    const added = columns.filter(name => !oldNames.has(name));
    const before = expected.columns.filter(name => newNames.has(name));
    const after = columns.filter(name => oldNames.has(name));

    if (expected.delimiter !== delimiter) issues.push({ code: 'delimiter' });
    if (missing.length) issues.push({ code: 'missing', columns: missing });
    if (added.length) issues.push({ code: 'added', columns: added });
    if (before.some((name, i) => after[i] !== name)) {
      issues.push({ code: 'order', before, after });
    }
    if (malformed) issues.push({ code: 'width', count: malformed, samples });
    return { ok: !issues.length, rows, expected, actual: { delimiter, columns }, issues };
  }

  return Object.freeze({ createContract, check, parseContract, decode, MAX_BYTES, InputError });
}());
