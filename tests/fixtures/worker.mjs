// A worker that crashes or stops when told to, and otherwise answers.
import { parentPort } from 'node:worker_threads';

parentPort.on('message', ({ url }) => {
  if (url === 'crash') setImmediate(() => { throw new Error('crashed'); });
  else if (url === 'exit') process.exit(3);
  else parentPort.postMessage({ type: 'result', data: { url } });
});
