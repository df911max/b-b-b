import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

function run(t, files, ...args) {
  const cwd = mkdtempSync(join(tmpdir(), 'review-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [name, source] of Object.entries(files)) {
    const path = join(cwd, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, source);
  }
  const script = fileURLToPath(new URL('./review.mjs', import.meta.url));
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
}

test('checks nested files without executing them or scanning dependencies', t => {
  const r = run(t, { '目录/a b.mjs': 'throw Error()', 'node_modules/b.js': 'let =', '.git/x.json': '{}x' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Files: 1 /);
});

test('reports both syntax and JSON problems', t => {
  const r = run(t, { 'a.cjs': 'const =', 'b.json': '{"x":}' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /SyntaxError/);
  assert.match(r.stderr, /invalid JSON/);
});

test('locates CRLF conflicts and accepts Markdown headings', t => {
  const r = run(t, { 'a.md': 'Title\r\n=======\r\n<<<<<<< HEAD\r\n' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /line 3: conflict marker/);
  assert.match(r.stdout, /Issues: 1 /);
});

test('missing targets and empty scans cannot pass', t => {
  assert.equal(run(t, {}, 'missing').status, 2);
  assert.equal(run(t, {}).status, 2);
});

test('limits review to the requested file', t => {
  assert.equal(run(t, { 'a.json': '{}', 'bad.js': 'const =' }, 'a.json').status, 0);
});

test('does not echo source text in diagnostics', t => {
  const r = run(t, { 'a.js': 'const PRIVATE_VALUE = ;', 'b.json': 'PRIVATE_VALUE' });
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.stderr, /PRIVATE_VALUE/);
});
