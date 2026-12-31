import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach } from 'vitest';
import { ScannerEngine } from '../src/scanner/index.js';

const servers: http.Server[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

/** Starts a local site that is closed after the test. No test reaches the internet. */
export async function serve(handler: http.RequestListener): Promise<{ port: number; url: string }> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { port, url: `http://127.0.0.1:${port}` };
}

export function sendPage(res: http.ServerResponse, title: string, body = ''): void {
  res.writeHead(200, { 'content-type': 'text/html' });
  const titleTag = title ? `<title>${title}</title>` : '';
  res.end(`<!doctype html><html lang="en"><head>${titleTag}</head><body><h1>Heading</h1>${body}</body></html>`);
}

export function redirect(res: http.ServerResponse, location: string): void {
  res.writeHead(301, { location });
  res.end();
}

/** An engine without worker threads: the workers need a build, and they run the same PageScanner. */
export function createEngine(): ScannerEngine {
  return new ScannerEngine({
    workerPoolSize: 1,
    defaultMaxPages: 50,
    defaultMaxDepth: 3,
    requestTimeoutMs: 1500,
    requestsPerSecond: 1000,
    userAgent: 'SeoMCP/1.0 (test)',
  });
}

type ToolHandler = (args: Record<string, unknown>) => Promise<{ content: Array<{ text: string }> }>;

/** Calls a tool the way an MCP client would, and returns the text it replies with. */
export async function callTool(
  register: (server: never, scanner: never) => void,
  scanner: unknown,
  args: Record<string, unknown>,
): Promise<string> {
  let handler: ToolHandler | undefined;
  const server = { tool: (_name: string, _description: string, _schema: unknown, h: ToolHandler) => { handler = h; } };
  register(server as never, scanner as never);
  return (await handler!(args)).content[0].text;
}
