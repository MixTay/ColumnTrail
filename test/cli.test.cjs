'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const run = (...args) => spawnSync(process.execPath, ['bin/columntrail.cjs', ...args], {
  cwd: root, encoding: 'utf8', timeout: 10000
});
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'columntrail-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a matching export exits 0, with help available separately', () => {
  assert.match(run('--help').stdout, /snapshot/);
  const result = run('compare', 'examples/roster.csv', 'examples/fixed.csv');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /MATCH .*data rows: 2/);
});

test('different structure exits 1 and produces a readable report', () => {
  const result = run('compare', 'examples/roster.csv', 'examples/new.csv');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /missing: "role"/);
  assert.match(result.stdout, /record 3: 2 fields/);
  assert.equal(result.stderr, '');
});

test('snapshot and check use paths with spaces, JSON output and safe writes', t => {
  const out = path.join(temp(t), 'contract file.json');
  assert.equal(run('snapshot', 'examples/roster.csv', out).status, 0);
  const saved = fs.readFileSync(out, 'utf8');
  assert.ok(!saved.includes('Robotics'));
  assert.equal(run('snapshot', 'examples/fixed.csv', out).status, 2);
  assert.equal(fs.readFileSync(out, 'utf8'), saved);
  const diff = run('check', out, 'examples/new.csv', '--json');
  assert.equal(diff.status, 1, diff.stderr);
  assert.equal(JSON.parse(diff.stdout).issues.length, 5);
  assert.equal(run('check', out, 'examples/fixed.csv').status, 0);
});

test('bad arguments, invalid contracts and unreadable paths exit 2', () => {
  for (const args of [[], ['check', 'examples/roster.csv', 'examples/fixed.csv'],
    ['compare', 'examples/roster.csv', 'examples/missing.csv', '--json'],
    ['check', 'examples/roster.json', 'examples/new.csv', '--reference', 'comma'],
    ['snapshot', 'examples/fixed.csv', 'invalid-output', '--json'],
    ['compare', 'examples/roster.csv', 'examples/fixed.csv', '--delimiter', 'bad']]) {
    const result = run(...args);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /ColumnTrail/);
  }
});

test('manual separators work on both sides', t => {
  const file = path.join(temp(t), 'ambiguous.csv');
  fs.writeFileSync(file, 'a,b;c\nx;y\n');
  assert.equal(run('compare', file, file).status, 2);
  assert.equal(run('compare', file, file, '--reference', 'semicolon', '--delimiter', 'semicolon').status, 0);
});
