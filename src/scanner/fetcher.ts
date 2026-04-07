import { config } from '../config/config.js';

export interface FetchResult {
  url: string;
  statusCode: number;
  headers: Record<string, string>;
  html: string;
  responseTimeMs: number;
  pageSize: number;
  redirectChain: string[];
}

export class Fetcher {
  async fetch(url: string): Promise<FetchResult> {
    const redirectChain: string[] = [];
    const start = performance.now();

    const response = await fetch(url, {
      headers: {
        'User-Agent': config.userAgent,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });

    const responseTimeMs = Math.round(performance.now() - start);
    const html = await response.text();

    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });

    if (response.redirected && response.url !== url) {
      redirectChain.push(url, response.url);
    }

    return {
      url: response.url,
      statusCode: response.status,
      headers,
      html,
      responseTimeMs,
      pageSize: new TextEncoder().encode(html).length,
      redirectChain,
    };
  }
}
