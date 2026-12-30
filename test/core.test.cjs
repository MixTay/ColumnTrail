'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { check, createContract, parseContract, decode, InputError, MAX_BYTES } = require('..');
const fixture = file => fs.readFileSync(path.join(__dirname, '..', 'examples', file), 'utf8');
const codes = report => report.issues.map(item => item.code);
const base = createContract('a,b,c');

test('the sample contract can be recreated and reused', () => {
  const contract = createContract(fixture('roster.csv'));
  assert.deepEqual(contract, parseContract(fixture('roster.json')));
  const result = check(contract, fixture('new.csv'));
  assert.equal(result.ok, false);
  assert.equal(result.rows, 3);
  assert.deepEqual(codes(result), ['delimiter', 'missing', 'added', 'order', 'width']);
  assert.deepEqual(result.issues[4].samples, [{ record: 3, fields: 2 }]);
  assert.equal(check(contract, fixture('fixed.csv')).ok, true);
});

test('ignore a UTF-8 BOM, blank lines and mixed record endings', () => {
  const result = check(base, '\uFEFF\r\n\na,b,c\r1,2,3\r\n\n,,\n4,5,6\r');
  assert.equal(result.ok, true);
  assert.equal(result.rows, 3);
});

test('delimiters inside quoted headers, doubled quotes and multiline cells', () => {
  const text = '"a,b,;";"say ""hi""";c\n"line 1\r\nline 2";"";"a;b"\n';
  const contract = createContract(text);
  assert.deepEqual(contract.columns, ['a,b,;', 'say "hi"', 'c']);
  assert.equal(contract.delimiter, ';');
  assert.equal(check(contract, text).rows, 1);
});

test('changed values and row counts do not change the structure', () => {
  const result = check(createContract('a,b,c\n3,4,5'), 'a,b,c');
  assert.equal(result.ok, true);
  assert.equal(result.rows, 0);
  assert.equal(check(base, 'a,b,c\nx,,\n,,').ok, true);
});

test('inserting or removing a column is not a reorder', () => {
  const { issues } = check(base, 'new,b,c');
  assert.deepEqual(issues, [{ code: 'missing', columns: ['a'] }, { code: 'added', columns: ['new'] }]);
});

test('order is compared only among common columns', () => {
  const report = check(base, 'c,x,b');
  assert.deepEqual(report.issues[2], { code: 'order', before: ['b', 'c'], after: ['c', 'b'] });
});

test('names are exact, case-sensitive and safe as keys', () => {
  const contract = createContract('Имя,ID,__proto__,constructor, ID');
  assert.deepEqual(check(contract, 'имя,ID,__proto__,constructor, ID').issues,
    [{ code: 'missing', columns: ['Имя'] }, { code: 'added', columns: ['имя'] }]);
});

test('width diagnostics count logical records and stop after five samples', () => {
  const result = check(base, 'a,b,c\n"two\nlines",x,y\n\nx\nx,x,x,x\n' + 'a,b\n'.repeat(8));
  assert.equal(result.rows, 11);
  const [issue] = result.issues;
  assert.equal(issue.count, 10);
  assert.equal(issue.samples.length, 5);
  assert.deepEqual(issue.samples.slice(0, 2), [{ record: 3, fields: 1 }, { record: 4, fields: 4 }]);
});

test('width is measured against the new header', () => {
  assert.deepEqual(codes(check(base, 'a,b\nx,y')), ['missing']);
  assert.deepEqual(codes(check(base, 'a,b\nx,y,z')), ['missing', 'width']);
});

test('single-column records, including a quoted empty value', () => {
  const contract = createContract('name\n""');
  assert.equal(contract.delimiter, ',');
  assert.equal(check(contract, 'name\n""\n\nZ').rows, 2);
  assert.deepEqual(codes(check(base, 'c\nZ')), ['missing']);
});

test('detect tab and pipe or ask when ambiguous', () => {
  assert.equal(createContract('a\tb').delimiter, '\t');
  assert.equal(createContract('a|b').delimiter, '|');
  assert.throws(() => createContract('a,b;c'), /Ambiguous/);
  const contract = createContract('a,b;c', { delimiter: ';' });
  assert.deepEqual(contract.columns, ['a,b', 'c']);
  assert.equal(check(contract, 'a,b;c\n1;2', { delimiter: ';' }).ok, true);
  assert.throws(() => check(base, 'a,b,c', { delimiter: '!' }), /separator/);
});

test('reject malformed headers, UTF-16-like input and invalid field syntax', () => {
  for (const text of ['', '\uFEFF\n', 'a,a', 'a, ', 'a,', 'a,""', 'a\0,b', 'a,b\n"oops',
    'a,b\n"ok"oops,x', 'a,b\nmis"placed,x']) {
    assert.throws(() => createContract(text), InputError, JSON.stringify(text));
  }
  assert.throws(() => check(base, 'a,a,c'), /Duplicate header/);
  assert.throws(() => check(base, 'a,b,c\nx,"oops'), /record 2, column 2/);
  assert.throws(() => createContract('a,b\nx'), /Reference record 2/);
});

test('reject inputs over the documented limits', () => {
  assert.throws(() => createContract('a'.repeat(257)), /256/);
  assert.throws(() => createContract(Array.from({ length: 513 }, (_, i) => i).join(',')), /512/);
  assert.throws(() => decode(new Uint8Array(MAX_BYTES + 1)), /8 MiB/);
  assert.throws(() => decode(Uint8Array.of(0xff, 0xfe)), /UTF-8/);
});

test('malformed or untrusted contracts do not bypass validation', () => {
  for (const value of [null, 'abc', { ...base, version: 2 }, { ...base, delimiter: ':' },
    { ...base, columns: [] }, { ...base, columns: [null] }, { ...base, columns: ['a', 'a'] }]) {
    assert.throws(() => check(value, 'a,b,c'), InputError);
    assert.throws(() => parseContract(JSON.stringify(value)), InputError);
  }
  assert.throws(() => parseContract('bad json'), /Invalid contract JSON/);
  const parsed = parseContract('\uFEFF' + JSON.stringify({ ...base, ignored: 1 }));
  assert.deepEqual(parsed, base);
  const report = check(parsed, 'b,c');
  report.expected.columns[0] = 'changed';
  assert.deepEqual(parsed, base);
});

test('data values stay out of contracts, reports and CSV syntax errors', () => {
  const token = 'EXAMPLE_PRIVATE_VALUE';
  const reference = createContract('x,y\n' + token + ',2');
  const report = check(reference, 'x,y\n' + token);
  assert.ok(!JSON.stringify([reference, report]).includes(token));
  assert.throws(() => check(reference, 'x,y\n"' + token),
    error => error instanceof InputError && !error.message.includes(token));
});

test('round-trip quoted headers and rows across all supported separators', () => {
  const names = ['first,name', 'a|b', 'c;d', 'a\tb', 'quote"', 'two\nlines', '東京', 'last'];
  const quote = v => '"' + v.replaceAll('"', '""') + '"';
  for (const sep of [',', ';', '|', '\t']) {
    const header = names.map(quote).join(sep);
    const contract = createContract(header);
    assert.deepEqual(contract.columns, names);
    for (const eol of ['\r', '\n', '\r\n']) {
      const candidate = [header, names.slice().reverse().map(quote).join(sep), header].join(eol);
      const result = check(contract, candidate);
      assert.equal(result.ok, true);
      assert.equal(result.rows, 2);
    }
  }
});
