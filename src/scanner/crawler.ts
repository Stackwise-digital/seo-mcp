import { normalizeUrl, isSameDomain } from '../utils/url.js';
import { RateLimiter } from '../utils/rate-limiter.js';
import { isPathAllowed, type RobotsRules } from '../utils/robots.js';

export interface CrawlerOptions {
  maxPages: number;
  maxDepth: number;
  respectRobotsTxt: boolean;
  rateLimiter: RateLimiter;
  robotsRules?: RobotsRules;
}

export class Crawler {
  private visited = new Set<string>();
  private queue: Array<{ url: string; depth: number }> = [];
  private queuedCount = 0;
  private domain: string;
  private readonly maxPages: number;
  private readonly maxDepth: number;
  private readonly rateLimiter: RateLimiter;
  private robotsRules: RobotsRules;

  constructor(startUrl: string, options: CrawlerOptions) {
    this.domain = new URL(startUrl).hostname;
    this.maxPages = options.maxPages;
    this.maxDepth = options.maxDepth;
    this.rateLimiter = options.rateLimiter;
    this.robotsRules = options.robotsRules ?? { disallow: [], allow: [] };
    this.enqueueUrl(startUrl, 0);
  }

  enqueue(url: string, depth?: number): void {
    this.enqueueUrl(url, depth ?? 1);
  }

  /** Continue on another host, after the start URL redirected there. */
  moveTo(url: string, robotsRules: RobotsRules): void {
    this.domain = new URL(url).hostname;
    this.robotsRules = robotsRules;
  }

  /** Don't queue this URL again, for example because a redirect already led to it. */
  markVisited(url: string): void {
    const normalized = normalizeUrl(url);
    if (normalized) this.visited.add(normalized);
  }

  private enqueueUrl(url: string, depth: number): void {
    const normalized = normalizeUrl(url);
    if (!normalized) return;
    if (this.visited.has(normalized)) return;
    if (depth > this.maxDepth) return;
    if (this.queuedCount >= this.maxPages) return;
    if (!isSameDomain(normalized, this.domain)) return;

    // Request the URL as it was linked: without its trailing slash, relative links would resolve wrongly
    const target = new URL(url);
    target.hash = '';

    if (!isPathAllowed(target.pathname + target.search, this.robotsRules)) return;

    // Skip non-HTML resources
    const lower = normalized.toLowerCase();
    const skipExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.svg', '.css', '.js', '.xml', '.zip', '.mp4', '.mp3', '.webp', '.ico'];
    if (skipExtensions.some(ext => lower.endsWith(ext))) return;

    this.queue.push({ url: target.toString(), depth });
    this.queuedCount++;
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
