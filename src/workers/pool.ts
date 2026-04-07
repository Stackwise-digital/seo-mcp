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

  constructor(poolSize?: number, workerData?: Record<string, unknown>) {
    this.poolSize = poolSize ?? Math.min(os.cpus().length, 8);
    this.workerData = workerData ?? {};
  }

  async initialize(): Promise<void> {
    const workerPath = path.join(__dirname, 'scan-worker.js');
    logger.info(`Initializing worker pool with ${this.poolSize} workers`);

    for (let i = 0; i < this.poolSize; i++) {
      const worker = new Worker(workerPath, { workerData: this.workerData });
      this.workers.push(worker);
      this.available.push(worker);
    }
  }

  async scanUrl(url: string): Promise<PageScanResult> {
    return new Promise<PageScanResult>((resolve, reject) => {
      this.taskQueue.push({ url, resolve, reject });
      this.dispatchNext();
    });
  }

  private dispatchNext(): void {
    if (this.available.length === 0 || this.taskQueue.length === 0) return;

    const worker = this.available.pop()!;
    const task = this.taskQueue.shift()!;

    const onMessage = (msg: { type: string; data?: PageScanResult; error?: string }) => {
      worker.removeListener('message', onMessage);
      worker.removeListener('error', onError);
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
      worker.removeListener('message', onMessage);
      worker.removeListener('error', onError);
      this.available.push(worker);
      task.reject(err);
      this.dispatchNext();
    };

    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.postMessage({ type: 'scan', url: task.url });
  }

  async shutdown(): Promise<void> {
    logger.info('Shutting down worker pool');
    await Promise.all(this.workers.map(w => w.terminate()));
    this.workers = [];
    this.available = [];
    this.taskQueue = [];
  }

  get pendingTasks(): number {
    return this.taskQueue.length;
  }

  get activeWorkers(): number {
    return this.workers.length - this.available.length;
  }
}
