/*
 * Runs all tests, several at a time. "npm test -- toast" runs only those whose name contains "toast".
 * A single one with full output: "node toast.mjs"
 */
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const VARIANTS = {
  'scaling.mjs': [['1'], ['1.25'], ['1.5'], ['1.75'], ['2']],
  'first-board.mjs': [
    ['1707', '930', 'few'],
    ['1707', '841', 'many'],
    ['2560', '1300', 'few'],
    ['1500', '900', 'few'],
    ['1000', '800', 'few'],
    ['500', '800', 'few'],
  ],
};
const TIMEOUT = 90000;

const filter = process.argv[2] ?? '';
const queue = readdirSync(import.meta.dirname)
  .filter((file) => file.endsWith('.mjs') && !['run.mjs', 'helpers.mjs'].includes(file) && file.includes(filter))
  .flatMap((file) => (VARIANTS[file] ?? [[]]).map((args) => [file, ...args]));

let passed = 0;
let failed = 0;

function run(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: import.meta.dirname, timeout: TIMEOUT });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    child.on('close', (code) => {
      const lines = output.split('\n');
      const good = lines.filter((line) => line.startsWith('ok ')).length;
      const bad = lines.filter((line) => line.startsWith('FAIL')).length;
      const success = code === 0 && good > 0;
      passed += good;
      failed += success ? 0 : Math.max(bad, 1);
      console.log(`${success ? 'ok  ' : 'FAIL'} ${args.join(' ')} (${good} checks)`);
      if (!success)
        console.log(lines.filter((line) => line && !line.startsWith('ok ')).join('\n') || `exit code ${code}`);
      resolve();
    });
  });
}

const workers = Math.max(1, Math.min(10, Math.floor(availableParallelism() / 2)));
await Promise.all(
  Array.from({ length: workers }, async () => {
    while (queue.length) await run(queue.shift());
  }),
);
console.log(`\n${passed} checks passed, ${failed} failed`);
process.exitCode = failed || !passed ? 1 : 0;
