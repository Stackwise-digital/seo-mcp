import * as crypto from 'crypto';
import type {
  PageScanResult,
  FailedPage,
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
import { PageScanner } from './page-scanner.js';
import { FirehoseClient } from '../firehose/index.js';
import { TapStore } from '../firehose/index.js';
import { RateLimiter } from '../utils/rate-limiter.js';
import { getDomain, getOrigin, normalizeUrl } from '../utils/url.js';
import { parseRobotsTxt, rulesForAgent, type RobotsRules } from '../utils/robots.js';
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
  private pageScanner: PageScanner;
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
    this.pageScanner = new PageScanner(cfg);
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
    if (this.useWorkers) {
      return this.workerPool.scanUrl(url);
    }
    return (await this.pageScanner.scan(url)).pageResult;
  }

  async scanSite(startUrl: string, options?: ScanSiteOptions): Promise<SiteScanResult> {
    const startTime = Date.now();
    const domain = getDomain(startUrl);
    const origin = getOrigin(startUrl);

    // Fetch robots.txt
    const respectRobotsTxt = options?.respectRobotsTxt !== false;
    let robotsTxt = respectRobotsTxt ? await this.fetchRobotsTxt(origin) : null;

    // Fetch sitemap
    let sitemap = await this.fetchSitemap(origin, robotsTxt);

    // Crawl
    const crawler = new Crawler(startUrl, {
      maxPages: options?.maxPages ?? this.config.defaultMaxPages,
      maxDepth: options?.maxDepth ?? this.config.defaultMaxDepth,
      respectRobotsTxt,
      rateLimiter: this.rateLimiter,
      robotsRules: this.robotsRulesFrom(robotsTxt),
    });

    const pagesByUrl = new Map<string, PageScanResult>();
    const failedPages: FailedPage[] = [];
    let redirectedTo: string | undefined;

    for await (const { url, depth } of crawler.urls()) {
      try {
        logger.debug(`Scanning [depth=${depth}]: ${url}`);
        const pageResult = await this.scanUrl(url);
        crawler.markVisited(pageResult.url);

        if (depth === 0 && pageResult.url !== url) {
          redirectedTo = pageResult.url;
          const newOrigin = getOrigin(pageResult.url);
          if (newOrigin !== origin) {
            if (respectRobotsTxt) robotsTxt = await this.fetchRobotsTxt(newOrigin) ?? robotsTxt;
            sitemap = await this.fetchSitemap(newOrigin, robotsTxt) ?? sitemap;
            crawler.moveTo(pageResult.url, this.robotsRulesFrom(robotsTxt));
          }
        }

        // Two links can redirect to the same page: report it once, with every redirect chain
        const pageKey = normalizeUrl(pageResult.url) ?? pageResult.url;
        const alreadyScanned = pagesByUrl.get(pageKey);
        if (alreadyScanned) {
          alreadyScanned.issues.push(...pageResult.issues.filter(i => i.ruleId === 'tech-redirect-chain'));
          continue;
        }
        pagesByUrl.set(pageKey, pageResult);

        // Feed discovered internal links back to crawler
        for (const link of pageResult.links) {
          if (link.isInternal) {
            crawler.enqueue(link.href, depth + 1);
          }
        }
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        logger.error(`Failed to scan ${url}: ${error}`);
        failedPages.push({ url, error });
      }
    }
    const pages = Array.from(pagesByUrl.values());

    // Detect duplicate content
    const duplicateContent = this.detectDuplicates(pages);

    const issuesBySeverity = this.countBySeverity(pages);
    const issuesByCategory = this.countByCategory(pages);

    const siteResult: SiteScanResult = {
      domain,
      startUrl,
      redirectedTo,
      pagesScanned: pages.length,
      totalIssues: pages.reduce((sum, p) => sum + p.issues.length, 0),
      issuesBySeverity,
      issuesByCategory,
      pages,
      failedPages,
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
    // Always read the page again, so that the issues match the HTML returned with them
    return this.pageScanner.scan(url);
  }

  private robotsRulesFrom(robotsTxt: RobotsTxtResult | null): RobotsRules {
    return rulesForAgent(robotsTxt?.rules ?? [], this.config.userAgent);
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

      return { exists: true, url, ...parseRobotsTxt(await response.text()) };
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
      : null;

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
      failedPages: site.failedPages,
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
