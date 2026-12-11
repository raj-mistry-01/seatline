import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { argv, execPath } from 'node:process';

const requireFromWorkspace = createRequire(resolve('package.json'));
const vitest = join(dirname(requireFromWorkspace.resolve('vitest/package.json')), 'vitest.mjs');
const timestamp = new Date().toISOString().replaceAll(':', '-');
const runId = `${timestamp}-${randomUUID()}`;
const history = resolve('.vitest', 'history');
const report = join(history, `${runId}.xml`);
mkdirSync(history, { recursive: true });

const result = spawnSync(execPath, [
  vitest,
  'run',
  '--reporter=default',
  '--reporter=junit',
  `--outputFile.junit=${report}`,
  ...argv.slice(2),
], { stdio: 'inherit' });

if (result.error) {
  throw result.error;
}

if (existsSync(report)) {
  const temporaryLatest = resolve('.vitest', `${runId}.tmp`);
  copyFileSync(report, temporaryLatest);
  renameSync(temporaryLatest, resolve('.vitest', 'junit.xml'));
}

process.exitCode = result.status ?? 1;
