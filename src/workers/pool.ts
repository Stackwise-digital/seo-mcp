import { Worker } from 'worker_threads';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { PageScanResult } from '../types/index.js';
import { logger } from '../utils/logger.js';

interface PendingTask {
  url: string;
  resolve: (result: PageScanResult) => void;
  reject: (error: Error) => void;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class WorkerPool {
  private workers: Worker[] = [];
  private available: Worker[] = [];
  private taskQueue: PendingTask[] = [];
  private readonly poolSize: number;
  private readonly workerData: Record<string, unknown>;
  private readonly workerPath: string;

  constructor(
    poolSize?: number,
    workerData?: Record<string, unknown>,
    workerPath = path.join(__dirname, 'scan-worker.js'),
  ) {
    this.poolSize = poolSize ?? Math.min(os.cpus().length, 8);
    this.workerData = workerData ?? {};
    this.workerPath = workerPath;
  }

  async initialize(): Promise<void> {
    logger.info(`Initializing worker pool with ${this.poolSize} workers`);

    for (let i = 0; i < this.poolSize; i++) {
      this.addWorker();
    }
  }

  private addWorker(): void {
    const worker = new Worker(this.workerPath, { workerData: this.workerData });
    // A worker can also fail between tasks, when no task is listening
    worker.on('error', (err) => {
      logger.error('Worker crashed:', err);
      this.removeWorker(worker);
    });
    worker.on('exit', () => this.removeWorker(worker));
    this.workers.push(worker);
    this.available.push(worker);
  }

  private removeWorker(worker: Worker): void {
    this.workers = this.workers.filter(w => w !== worker);
    this.available = this.available.filter(w => w !== worker);
  }

  async scanUrl(url: string): Promise<PageScanResult> {
    return new Promise<PageScanResult>((resolve, reject) => {
      this.taskQueue.push({ url, resolve, reject });
      this.dispatchNext();
    });
  }

  private dispatchNext(): void {
    if (this.taskQueue.length === 0) return;
    // Replace a crashed worker only when there is work for it, so a worker that can't start doesn't loop
    if (this.available.length === 0 && this.workers.length < this.poolSize) this.addWorker();
    if (this.available.length === 0) return;

    const worker = this.available.pop()!;
    const task = this.taskQueue.shift()!;

    const stopListening = () => {
      worker.removeListener('message', onMessage);
      worker.removeListener('error', onError);
      worker.removeListener('exit', onExit);
    };

    const onMessage = (msg: { type: string; data?: PageScanResult; error?: string }) => {
      stopListening();
      this.available.push(worker);

      if (msg.type === 'error' || msg.error) {
        task.reject(new Error(msg.error || 'Worker scan failed'));
      } else if (msg.data) {
        task.resolve(msg.data);
      } else {
        task.reject(new Error('Unexpected worker response'));
      }

      this.dispatchNext();
    };

    const onError = (err: Error) => {
      stopListening();
      this.removeWorker(worker); // the thread is gone, so it can't take another task
      task.reject(err);
      this.dispatchNext();
    };

    const onExit = (code: number) => onError(new Error(`Worker stopped with exit code ${code}`));

    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.on('exit', onExit);
    worker.postMessage({ type: 'scan', url: task.url });
  }

  async shutdown(): Promise<void> {
    logger.info('Shutting down worker pool');
    const waiting = this.taskQueue;
    this.taskQueue = [];
    waiting.forEach(task => task.reject(new Error('Worker pool is shutting down')));
    await Promise.all(this.workers.map(w => w.terminate()));
    this.workers = [];
    this.available = [];
  }

  get pendingTasks(): number {
    return this.taskQueue.length;
  }

  get activeWorkers(): number {
    return this.workers.length - this.available.length;
  }
}
