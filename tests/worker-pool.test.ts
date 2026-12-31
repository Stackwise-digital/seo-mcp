import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { WorkerPool } from '../src/workers/pool.js';

const workerPath = fileURLToPath(new URL('./fixtures/worker.mjs', import.meta.url));
let pool: WorkerPool;

afterEach(() => pool.shutdown());

it.each(['crash', 'exit'])('keeps scanning after a worker fails (%s)', async (failure) => {
  pool = new WorkerPool(1, {}, workerPath);
  await pool.initialize();

  const failed = pool.scanUrl(failure).then(() => 'answered', () => 'rejected');
  const queued = pool.scanUrl('queued');

  expect(await failed).toBe('rejected');
  expect((await queued).url).toBe('queued');
  expect((await pool.scanUrl('next')).url).toBe('next');
});

it('rejects instead of retrying forever when no worker can start', async () => {
  pool = new WorkerPool(1, {}, `${workerPath}.missing`);

  expect(await pool.scanUrl('any').then(() => 'answered', () => 'rejected')).toBe('rejected');
});
