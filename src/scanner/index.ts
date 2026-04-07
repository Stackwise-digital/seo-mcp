import * as crypto from 'crypto';
import type {
  PageScanResult,
  SiteScanResult,
  SiteOverview,
  Severity,
  RuleCategory,
  RobotsTxtResult,
  SitemapResult,
  DuplicateContentGroup,
  FirehoseTap,
  FirehoseRule,
  FirehoseStreamOptions,
  FirehoseStreamResult,
  FirehoseMonitorResult,
  FirehoseCreateRuleOptions,
} from '../types/index.js';
import type { Config } from '../config/config.js';
import { WorkerPool } from '../workers/pool.js';
import { ResultStore } from '../store/result-store.js';
import { Crawler } from './crawler.js';
import { Fetcher } from './fetcher.js';
import { Parser } from './parser.js';
import { RuleEngine } from '../rules/index.js';
import { FirehoseClient } from '../firehose/index.js';
import { TapStore } from '../firehose/index.js';
import { RateLimiter } from '../utils/rate-limiter.js';
import { getDomain, getOrigin } from '../utils/url.js';
import { logger } from '../utils/logger.js';

export interface ScanUrlOptions {
  checkBrokenLinks?: boolean;
}

export interface ScanSiteOptions {
  maxPages?: number;
  maxDepth?: number;
  respectRobotsTxt?: boolean;
  checkBrokenLinks?: boolean;
}

export class ScannerEngine {
  private workerPool: WorkerPool;
  private resultStore: ResultStore;
  private firehoseClient: FirehoseClient;
  private tapStore: TapStore;
  private rateLimiter: RateLimiter;
  private fetcher: Fetcher;
  private parser: Parser;
  private ruleEngine: RuleEngine;
  private config: Config;
  private useWorkers: boolean;

  constructor(cfg: Config) {
    this.config = cfg;
    this.workerPool = new WorkerPool(cfg.workerPoolSize, {
      userAgent: cfg.userAgent,
      requestTimeoutMs: cfg.requestTimeoutMs,
    });
    this.resultStore = new ResultStore();
    this.firehoseClient = new FirehoseClient(cfg.firehoseManagementKey);
    this.tapStore = new TapStore();
    this.rateLimiter = new RateLimiter(cfg.requestsPerSecond);
    this.fetcher = new Fetcher();
    this.parser = new Parser();
    this.ruleEngine = new RuleEngine();
    this.useWorkers = false; // Start with main-thread scanning; enable workers after initialize()
  }

  async initialize(): Promise<void> {
    try {
      await this.workerPool.initialize();
      this.useWorkers = true;
      logger.info('Scanner engine initialized with worker pool');
    } catch (err) {
      logger.info('Worker pool unavailable, falling back to main-thread scanning:', err);
      this.useWorkers = false;
    }
  }

  async scanUrl(url: string, options?: ScanUrlOptions): Promise<PageScanResult> {
    let result: PageScanResult;

    if (this.useWorkers) {
      result = await this.workerPool.scanUrl(url);
    } else {
      result = await this.scanUrlMainThread(url);
    }

    this.resultStore.storePage(result);
    return result;
  }

  private async scanUrlMainThread(url: string): Promise<PageScanResult> {
    const fetchResult = await this.fetcher.fetch(url);
    const parsed = this.parser.parse(fetchResult.html, url);
    const context = {
      url,
      statusCode: fetchResult.statusCode,
      headers: fetchResult.headers,
      html: fetchResult.html,
      $: parsed.$,
      responseTimeMs: fetchResult.responseTimeMs,
      pageSize: fetchResult.pageSize,
      links: parsed.links,
      images: parsed.images,
    };
    const issues = this.ruleEngine.run(context);

    return {
      url: fetchResult.url,
      statusCode: fetchResult.statusCode,
      responseTimeMs: fetchResult.responseTimeMs,
      title: parsed.title,
      metaDescription: parsed.metaDescription,
      h1: parsed.h1,
      wordCount: parsed.wordCount,
      issues,
      links: parsed.links,
      images: parsed.images,
      structuredData: parsed.structuredData,
      headers: fetchResult.headers,
      pageSize: fetchResult.pageSize,
      scannedAt: new Date().toISOString(),
    };
  }

  async scanSite(startUrl: string, options?: ScanSiteOptions): Promise<SiteScanResult> {
    const startTime = Date.now();
    const domain = getDomain(startUrl);
    const origin = getOrigin(startUrl);

    // Fetch robots.txt
    let robotsTxt: RobotsTxtResult | null = null;
    let disallowedPaths: string[] = [];
    if (options?.respectRobotsTxt !== false) {
      robotsTxt = await this.fetchRobotsTxt(origin);
      if (robotsTxt?.exists) {
        const wildcardRules = robotsTxt.rules.find(r => r.userAgent === '*');
        disallowedPaths = wildcardRules?.disallow ?? [];
      }
    }

    // Fetch sitemap
    const sitemap = await this.fetchSitemap(origin, robotsTxt);

    // Crawl
    const crawler = new Crawler(startUrl, {
      maxPages: options?.maxPages ?? this.config.defaultMaxPages,
      maxDepth: options?.maxDepth ?? this.config.defaultMaxDepth,
      respectRobotsTxt: options?.respectRobotsTxt ?? true,
      rateLimiter: this.rateLimiter,
      disallowedPaths,
    });

    const pages: PageScanResult[] = [];

    for await (const { url, depth } of crawler.urls()) {
      try {
        logger.debug(`Scanning [depth=${depth}]: ${url}`);
        const pageResult = await this.scanUrl(url);
        pages.push(pageResult);

        // Feed discovered internal links back to crawler
        for (const link of pageResult.links) {
          if (link.isInternal) {
            crawler.enqueue(link.href, depth + 1);
          }
        }
      } catch (err) {
        logger.error(`Failed to scan ${url}:`, err);
      }
    }

    // Detect duplicate content
    const duplicateContent = this.detectDuplicates(pages);

    const issuesBySeverity = this.countBySeverity(pages);
    const issuesByCategory = this.countByCategory(pages);

    const siteResult: SiteScanResult = {
      domain,
      startUrl,
      pagesScanned: pages.length,
      totalIssues: pages.reduce((sum, p) => sum + p.issues.length, 0),
      issuesBySeverity,
      issuesByCategory,
      pages,
      duplicateContent,
      robotsTxt,
      sitemap,
      scanDurationMs: Date.now() - startTime,
      scannedAt: new Date().toISOString(),
    };

    this.resultStore.storeSite(siteResult);
    return siteResult;
  }

  getSiteOverview(domain: string): SiteOverview | null {
    const site = this.resultStore.getSite(domain);
    if (!site) return null;
    return this.buildOverview(site);
  }

  async analyzePage(url: string): Promise<{ pageResult: PageScanResult; html: string }> {
    let pageResult = this.resultStore.getPage(url);
    if (!pageResult) {
      pageResult = await this.scanUrl(url);
    }

    const fetchResult = await this.fetcher.fetch(url);

    return { pageResult, html: fetchResult.html };
  }

  private async fetchRobotsTxt(origin: string): Promise<RobotsTxtResult | null> {
    try {
      const url = `${origin}/robots.txt`;
      const response = await fetch(url, {
        headers: { 'User-Agent': this.config.userAgent },
        signal: AbortSignal.timeout(5000),
      });

      if (response.status !== 200) {
        return { exists: false, url, rules: [], sitemapUrls: [] };
      }

      const text = await response.text();
      const rules: RobotsTxtResult['rules'] = [];
      const sitemapUrls: string[] = [];
      let currentAgent: { userAgent: string; disallow: string[]; allow: string[] } | null = null;

      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (trimmed.startsWith('#') || !trimmed) continue;

        const [key, ...valueParts] = trimmed.split(':');
        const value = valueParts.join(':').trim();
        const keyLower = key.toLowerCase().trim();

        if (keyLower === 'user-agent') {
          if (currentAgent) rules.push(currentAgent);
          currentAgent = { userAgent: value, disallow: [], allow: [] };
        } else if (keyLower === 'disallow' && currentAgent) {
          if (value) currentAgent.disallow.push(value);
        } else if (keyLower === 'allow' && currentAgent) {
          if (value) currentAgent.allow.push(value);
        } else if (keyLower === 'sitemap') {
          sitemapUrls.push(value);
        }
      }
      if (currentAgent) rules.push(currentAgent);

      return { exists: true, url, rules, sitemapUrls };
    } catch {
      return null;
    }
  }

  private async fetchSitemap(origin: string, robotsTxt: RobotsTxtResult | null): Promise<SitemapResult | null> {
    try {
      const sitemapUrl = robotsTxt?.sitemapUrls?.[0] || `${origin}/sitemap.xml`;
      const response = await fetch(sitemapUrl, {
        headers: { 'User-Agent': this.config.userAgent },
        signal: AbortSignal.timeout(5000),
      });

      if (response.status !== 200) {
        return { exists: false, url: sitemapUrl, urlCount: 0, urls: [] };
      }

      const text = await response.text();
      const urls: string[] = [];
      const locMatches = text.matchAll(/<loc>(.*?)<\/loc>/g);
      for (const match of locMatches) {
        urls.push(match[1]);
      }

      return { exists: true, url: sitemapUrl, urlCount: urls.length, urls };
    } catch {
      return null;
    }
  }

  private detectDuplicates(pages: PageScanResult[]): DuplicateContentGroup[] {
    const hashMap = new Map<string, string[]>();

    for (const page of pages) {
      if (page.title) {
        const hash = crypto.createHash('md5').update(page.title).digest('hex');
        const existing = hashMap.get(hash) ?? [];
        existing.push(page.url);
        hashMap.set(hash, existing);
      }
    }

    return Array.from(hashMap.entries())
      .filter(([, urls]) => urls.length > 1)
      .map(([hash, urls]) => ({ hash, urls }));
  }

  private countBySeverity(pages: PageScanResult[]): Record<Severity, number> {
    const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const page of pages) {
      for (const issue of page.issues) {
        counts[issue.severity]++;
      }
    }
    return counts;
  }

  private countByCategory(pages: PageScanResult[]): Record<RuleCategory, number> {
    const counts: Record<RuleCategory, number> = { meta: 0, content: 0, technical: 0, performance: 0 };
    for (const page of pages) {
      for (const issue of page.issues) {
        counts[issue.category]++;
      }
    }
    return counts;
  }

  private buildOverview(site: SiteScanResult): SiteOverview {
    // Compute per-page scores
    const pageScores = site.pages.map(page => {
      const issueCount = page.issues.length;
      const severityPenalty = page.issues.reduce((sum, i) => {
        const penalties: Record<Severity, number> = { critical: 20, high: 10, medium: 5, low: 2, info: 0 };
        return sum + penalties[i.severity];
      }, 0);
      const score = Math.max(0, 100 - severityPenalty);
      return { url: page.url, issueCount, score };
    });

    const avgScore = pageScores.length > 0
      ? Math.round(pageScores.reduce((s, p) => s + p.score, 0) / pageScores.length)
      : 100;

    // Top issues across all pages
    const issueMap = new Map<string, { ruleId: string; message: string; severity: Severity; count: number }>();
    for (const page of site.pages) {
      for (const issue of page.issues) {
        const existing = issueMap.get(issue.ruleId);
        if (existing) {
          existing.count++;
        } else {
          issueMap.set(issue.ruleId, {
            ruleId: issue.ruleId,
            message: issue.message,
            severity: issue.severity,
            count: 1,
          });
        }
      }
    }

    const topIssues = Array.from(issueMap.values())
      .sort((a, b) => {
        const severityOrder: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
        return severityOrder[a.severity] - severityOrder[b.severity] || b.count - a.count;
      })
      .slice(0, 10)
      .map(i => ({ ruleId: i.ruleId, message: i.message, severity: i.severity, affectedPages: i.count }));

    return {
      domain: site.domain,
      totalPages: site.pagesScanned,
      totalIssues: site.totalIssues,
      score: avgScore,
      issuesBySeverity: site.issuesBySeverity,
      issuesByCategory: site.issuesByCategory,
      topIssues,
      pages: pageScores.sort((a, b) => a.score - b.score),
    };
  }

  // --- Firehose: Tap management ---

  async firehoseListTaps(): Promise<FirehoseTap[]> {
    return this.firehoseClient.listTaps();
  }

  async firehoseCreateTap(name: string): Promise<FirehoseTap> {
    const tap = await this.firehoseClient.createTap(name);
    if (tap.token) {
      this.tapStore.storeToken(tap.id, tap.token);
    }
    return tap;
  }

  async firehoseDeleteTap(tapId: string): Promise<void> {
    await this.firehoseClient.deleteTap(tapId);
    this.tapStore.removeToken(tapId);
  }

  // --- Firehose: Rule management ---

  private resolveTapToken(tapId: string): string {
    const token = this.tapStore.getToken(tapId);
    if (!token) {
      throw new Error(
        `No tap token found for tap "${tapId}". ` +
        'Tap tokens are only available for taps created in this session. ' +
        'Create a new tap with firehose_manage_taps action=create, or use firehose_monitor for quick setup.'
      );
    }
    return token;
  }

  async firehoseListRules(tapId: string): Promise<FirehoseRule[]> {
    const token = this.resolveTapToken(tapId);
    return this.firehoseClient.listRules(token);
  }

  async firehoseCreateRule(tapId: string, options: FirehoseCreateRuleOptions): Promise<FirehoseRule> {
    const token = this.resolveTapToken(tapId);
    return this.firehoseClient.createRule(token, options);
  }

  async firehoseUpdateRule(tapId: string, ruleId: string, value: string): Promise<FirehoseRule> {
    const token = this.resolveTapToken(tapId);
    return this.firehoseClient.updateRule(token, ruleId, value);
  }

  async firehoseDeleteRule(tapId: string, ruleId: string): Promise<void> {
    const token = this.resolveTapToken(tapId);
    await this.firehoseClient.deleteRule(token, ruleId);
  }

  // --- Firehose: Stream ---

  async firehoseStream(tapId: string, options: FirehoseStreamOptions): Promise<FirehoseStreamResult> {
    const token = this.resolveTapToken(tapId);
    const tap = await this.firehoseClient.getTap(tapId);
    const events = await this.firehoseClient.consumeStream(token, options);

    return {
      events,
      eventCount: events.length,
      tapName: tap.name,
      collectedAt: new Date().toISOString(),
    };
  }

  // --- Firehose: Quick monitor setup ---

  async firehoseMonitor(name: string, domain?: string, query?: string): Promise<FirehoseMonitorResult> {
    const luceneQuery = query ?? (domain ? `domain:${domain}` : null);
    if (!luceneQuery) {
      throw new Error('Either domain or query must be provided for monitoring.');
    }

    const tap = await this.firehoseCreateTap(name);
    const token = this.resolveTapToken(tap.id);
    const rule = await this.firehoseClient.createRule(token, { value: luceneQuery });

    return {
      tap,
      rule,
      message: `Monitor "${name}" created. Use firehose_stream with tap_id="${tap.id}" to consume events.`,
    };
  }

  async shutdown(): Promise<void> {
    await this.workerPool.shutdown();
  }
}
