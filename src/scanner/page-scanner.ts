import type { PageScanResult } from '../types/index.js';
import { RuleEngine } from '../rules/index.js';
import { Fetcher, type FetcherOptions } from './fetcher.js';
import { Parser } from './parser.js';

/** Fetches one page and runs every rule on it. Used by the workers and by the main thread. */
export class PageScanner {
  private readonly fetcher: Fetcher;
  private readonly parser = new Parser();
  private readonly ruleEngine = new RuleEngine();

  constructor(options: FetcherOptions) {
    this.fetcher = new Fetcher(options);
  }

  async scan(url: string): Promise<{ pageResult: PageScanResult; html: string }> {
    const fetched = await this.fetcher.fetch(url);
    // After a redirect, links and rules are judged against the address the page loaded from.
    const parsed = this.parser.parse(fetched.html, fetched.url);

    const issues = this.ruleEngine.run({
      url: fetched.url,
      statusCode: fetched.statusCode,
      headers: fetched.headers,
      html: fetched.html,
      $: parsed.$,
      responseTimeMs: fetched.responseTimeMs,
      pageSize: fetched.pageSize,
      links: parsed.links,
      images: parsed.images,
      redirectChain: fetched.redirectChain,
    });

    return {
      pageResult: {
        url: fetched.url,
        statusCode: fetched.statusCode,
        responseTimeMs: fetched.responseTimeMs,
        title: parsed.title,
        metaDescription: parsed.metaDescription,
        h1: parsed.h1,
        wordCount: parsed.wordCount,
        issues,
        links: parsed.links,
        images: parsed.images,
        structuredData: parsed.structuredData,
        headers: fetched.headers,
        pageSize: fetched.pageSize,
        scannedAt: new Date().toISOString(),
      },
      html: fetched.html,
    };
  }
}
