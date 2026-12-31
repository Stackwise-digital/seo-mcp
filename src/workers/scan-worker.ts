import { parentPort, workerData } from 'worker_threads';
import { PageScanner } from '../scanner/page-scanner.js';

const options = workerData as { userAgent?: string; requestTimeoutMs?: number } | null;

const pageScanner = new PageScanner({
  userAgent: options?.userAgent || 'SeoMCP/1.0 (+https://github.com/Stackwise-digital/seo-mcp)',
  requestTimeoutMs: options?.requestTimeoutMs || 15000,
});

interface ScanTask {
  type: 'scan';
  url: string;
}

parentPort?.on('message', async (msg: ScanTask) => {
  if (msg.type !== 'scan') return;

  try {
    const { pageResult } = await pageScanner.scan(msg.url);
    parentPort?.postMessage({ type: 'result', data: pageResult });
  } catch (err) {
    parentPort?.postMessage({ type: 'error', error: err instanceof Error ? err.message : String(err) });
  }
});
