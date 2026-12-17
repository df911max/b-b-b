import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const js = new Set(['.js', '.mjs', '.cjs']);
const supported = new Set([...js, '.json', '.ts', '.tsx', '.jsx', '.md',
  '.yaml', '.yml', '.css', '.html']);
let checked = 0;
let issues = 0;
let errors = 0;

function report(file, message) {
  issues++;
  console.error(JSON.stringify(file), message);
}

function check(file, ext) {
  const source = readFileSync(file, 'utf8');
  checked++;
  const lines = source.split(/\r\n?|\n/);
  for (const [index, line] of lines.entries()) {
    if (/^(?:<{7,}|>{7,}|\|{7,})(?:\s|$)/.test(line)) {
      report(file, 'line ' + (index + 1) + ': conflict marker');
    }
  }
  if (ext === '.json') {
    try {
      JSON.parse(source);
    } catch {
      report(file, 'invalid JSON');
    }
  }
  if (js.has(ext)) {
    const result = spawnSync(process.execPath, ['--check', resolve(file)], {
      encoding: 'utf8', timeout: 15000
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      if (!result.stderr.includes('SyntaxError:')) throw new Error('Node check failed');
      const line = result.stderr.split(/\r?\n/, 1)[0].match(/:(\d+)$/);
      report(file, (line ? 'line ' + line[1] + ': ' : '') + 'SyntaxError');
    }
  }
}

function visit(path) {
  try {
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      for (const name of readdirSync(path).sort()) {
        if (name !== '.git' && name !== 'node_modules') visit(join(path, name));
      }
    } else if (stat.isFile()) {
      const ext = extname(path);
      if (supported.has(ext)) check(path, ext);
    }
  } catch (error) {
    errors++;
    console.error(JSON.stringify(path), error.message);
  }
}

if (process.argv.length > 3) {
  console.error('Usage: node review.mjs [path]');
  process.exitCode = 2;
} else {
  visit(process.argv[2] ?? '.');
  console.log('Files:', checked, 'Issues:', issues, 'Errors:', errors);
  process.exitCode = errors || !checked ? 2 : issues ? 1 : 0;
}
