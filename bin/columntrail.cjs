#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { check, createContract, parseContract, decode, MAX_BYTES } = require('../docs/columntrail.js');

const usage = `ColumnTrail — compare the structure of two delimited files

  columntrail compare  REFERENCE.csv NEW.csv       [--json]
  columntrail snapshot REFERENCE.csv CONTRACT.json
  columntrail check    CONTRACT.json NEW.csv       [--json]

Options:
  --delimiter NAME      Override detection for NEW.csv
  --reference NAME      Override detection for REFERENCE.csv
  --json                Print a machine-readable comparison
  --help                Print this guide

Names: comma, semicolon, tab, pipe. Use -- before paths starting with a dash.
Exit: 0 match or saved, 1 differences, 2 invalid input or usage.`;

const separators = new Map([['comma', ','], ['semicolon', ';'], ['tab', '\t'], ['pipe', '|']]);
function separator(name) {
  if (name === undefined) return undefined;
  if (!separators.has(name)) throw new Error('Expected comma, semicolon, tab or pipe.');
  return separators.get(name);
}

function read(path) {
  const info = fs.statSync(path);
  if (!info.isFile() || info.size > MAX_BYTES) throw new Error('Select a regular file of at most 8 MiB.');
  return decode(fs.readFileSync(path));
}

// Escape control characters in untrusted header names before displaying them.
function names(columns) {
  return columns.map(value => JSON.stringify(value)).join(', ');
}

function format(result) {
  const { ok, rows, expected, actual, issues } = result;
  const lines = [`${ok ? 'MATCH' : 'DIFFERENCES'} | data rows: ${rows} | columns: ${actual.columns.length}`];
  for (const issue of issues) {
    switch (issue.code) {
      case 'added':
      case 'missing':
        lines.push(`${issue.code}: ${names(issue.columns)}`);
        break;
      case 'delimiter':
        lines.push(`delimiter: ${names([expected.delimiter])} -> ${names([actual.delimiter])}`);
        break;
      case 'order':
        lines.push(`order: ${names(issue.before)} -> ${names(issue.after)}`);
        break;
      case 'width':
        lines.push(`width: ${issue.count} bad row(s), expected ${actual.columns.length} fields`);
        for (const sample of issue.samples) {
          lines.push(`  record ${sample.record}: ${sample.fields} fields`);
        }
        break;
    }
  }
  return lines.join('\n');
}

function run() {
  const { values, positionals } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      reference: { type: 'string' },
      delimiter: { type: 'string' }
    },
    allowPositionals: true
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const [command, first, second] = positionals;
  if (positionals.length !== 3 || !['compare', 'check', 'snapshot'].includes(command)) {
    throw new Error(usage);
  }
  if (command === 'snapshot' && (values.json || values.delimiter !== undefined)) {
    throw new Error('snapshot accepts --reference only.');
  }
  if (command === 'check' && values.reference !== undefined) {
    throw new Error('check reads the reference separator from the contract.');
  }
  const baseline = command === 'check'
    ? parseContract(read(first))
    : createContract(read(first), { delimiter: separator(values.reference) });
  if (command === 'snapshot') {
    fs.writeFileSync(second, JSON.stringify(baseline, null, 2) + '\n', { flag: 'wx' });
    console.log('Saved a new contract. Review header names before sharing it.');
    return 0;
  }
  const result = check(baseline, read(second), { delimiter: separator(values.delimiter) });
  console.log(values.json ? JSON.stringify(result, null, 2) : format(result));
  return result.ok ? 0 : 1;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error('ColumnTrail:', error.code === 'EEXIST' ? 'Output already exists. Choose a new path.' : error.message);
  process.exitCode = 2;
}
