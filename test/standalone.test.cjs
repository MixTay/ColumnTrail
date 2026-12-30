'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const vm = require('node:vm');
const build = require('../scripts/standalone.cjs');

test('the portable page contains both valid scripts and no external assets', () => {
  const html = build();
  assert.doesNotMatch(html, /<script src=|<link rel="stylesheet"|https?:\/\//);
  assert.match(html, /connect-src 'none'/);
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1]);
  assert.equal(scripts.length, 2);
  const context = {};
  vm.runInNewContext(scripts[0], context);
  assert.deepEqual([...context.ColumnTrail.createContract('x,y').columns], ['x', 'y']);
  new vm.Script(scripts[1]);
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  for (const source of [...scripts, style]) {
    const hash = createHash('sha256').update(source).digest('base64');
    assert.ok(html.includes("'sha256-" + hash + "'"));
  }
});

test('every interface id is unique and static bindings resolve', () => {
  const html = build();
  const ids = Array.from(html.matchAll(/ id="([^"]+)"/g), m => m[1]);
  const unique = new Set(ids);
  assert.equal(unique.size, ids.length);
  for (const [, id] of html.matchAll(/byId\('([^']+)'\)/g)) assert.ok(unique.has(id), id);
});
