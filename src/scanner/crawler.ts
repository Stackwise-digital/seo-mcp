import { normalizeUrl, isSameDomain } from '../utils/url.js';
import { RateLimiter } from '../utils/rate-limiter.js';

export interface CrawlerOptions {
  maxPages: number;
  maxDepth: number;
  respectRobotsTxt: boolean;
  rateLimiter: RateLimiter;
  disallowedPaths?: string[];
}

export class Crawler {
  private visited = new Set<string>();
  private queue: Array<{ url: string; depth: number }> = [];
  private readonly domain: string;
  private readonly maxPages: number;
  private readonly maxDepth: number;
  private readonly rateLimiter: RateLimiter;
  private readonly disallowedPaths: string[];

  constructor(startUrl: string, options: CrawlerOptions) {
    this.domain = new URL(startUrl).hostname;
    this.maxPages = options.maxPages;
    this.maxDepth = options.maxDepth;
    this.rateLimiter = options.rateLimiter;
    this.disallowedPaths = options.disallowedPaths ?? [];
    this.enqueueUrl(startUrl, 0);
  }

  enqueue(url: string, depth?: number): void {
    this.enqueueUrl(url, depth ?? 1);
  }

  private enqueueUrl(url: string, depth: number): void {
    const normalized = normalizeUrl(url);
    if (!normalized) return;
    if (this.visited.has(normalized)) return;
    if (depth > this.maxDepth) return;
    if (this.visited.size >= this.maxPages) return;
    if (!isSameDomain(normalized, this.domain)) return;

    // Check robots.txt disallowed paths
    try {
      const pathname = new URL(normalized).pathname;
      if (this.disallowedPaths.some(p => pathname.startsWith(p))) return;
    } catch {
      return;
    }

    // Skip non-HTML resources
    const lower = normalized.toLowerCase();
    const skipExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.svg', '.css', '.js', '.xml', '.zip', '.mp4', '.mp3', '.webp', '.ico'];
    if (skipExtensions.some(ext => lower.endsWith(ext))) return;

    this.queue.push({ url: normalized, depth });
    this.visited.add(normalized);
  }

  async *urls(): AsyncGenerator<{ url: string; depth: number }> {
    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      await this.rateLimiter.acquire();
      yield item;
    }
  }

  get pagesVisited(): number {
    return this.visited.size;
  }

  get remaining(): number {
    return this.queue.length;
  }
}
