import { parentPort, workerData } from 'worker_threads';
import * as cheerio from 'cheerio';
import type { SeoIssue, LinkInfo, ImageInfo, StructuredDataInfo, PageScanResult, RuleContext } from '../types/index.js';
import { metaRules } from '../rules/meta.js';
import { contentRules } from '../rules/content.js';
import { technicalRules } from '../rules/technical.js';
import { performanceRules } from '../rules/performance.js';
import { resolveUrl, isSameDomain, getDomain } from '../utils/url.js';

const allRules = [
  ...metaRules,
  ...contentRules,
  ...technicalRules,
  ...performanceRules,
];

const userAgent = (workerData as { userAgent: string })?.userAgent
  || 'SeoMCP/1.0 (+https://github.com/Stackwise-digital/seo-mcp)';

const requestTimeoutMs = (workerData as { requestTimeoutMs: number })?.requestTimeoutMs || 15000;

interface ScanTask {
  type: 'scan';
  url: string;
}

parentPort?.on('message', async (msg: ScanTask) => {
  if (msg.type !== 'scan') return;

  try {
    const result = await scanUrl(msg.url);
    parentPort?.postMessage({ type: 'result', data: result });
  } catch (err) {
    parentPort?.postMessage({ type: 'error', error: String(err) });
  }
});

async function scanUrl(url: string): Promise<PageScanResult> {
  // Fetch
  const start = performance.now();
  const response = await fetch(url, {
    headers: {
      'User-Agent': userAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.5',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  const responseTimeMs = Math.round(performance.now() - start);
  const html = await response.text();
  const pageSize = new TextEncoder().encode(html).length;

  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });

  // Parse
  const $ = cheerio.load(html);
  const domain = getDomain(url);

  const title = $('title').first().text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr('content')?.trim() || null;
  const h1 = $('h1').first().text().trim() || null;

  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const wordCount = bodyText ? bodyText.split(/\s+/).length : 0;

  const links: LinkInfo[] = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;
    const resolved = resolveUrl(url, href);
    if (!resolved) return;
    links.push({
      href: resolved,
      text: $(el).text().trim(),
      isInternal: isSameDomain(resolved, domain),
      nofollow: ($(el).attr('rel') || '').includes('nofollow'),
    });
  });

  const images: ImageInfo[] = [];
  $('img').each((_, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    images.push({
      src: resolveUrl(url, src) || src,
      alt: $(el).attr('alt') ?? null,
      width: $(el).attr('width') ?? null,
      height: $(el).attr('height') ?? null,
    });
  });

  const structuredData: StructuredDataInfo[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).html() || '');
      const type = data['@type'] || 'Unknown';
      structuredData.push({ type, data });
    } catch {
      // skip
    }
  });

  // Run rules
  const context: RuleContext = {
    url,
    statusCode: response.status,
    headers,
    html,
    $,
    responseTimeMs,
    pageSize,
    links,
    images,
  };

  const issues: SeoIssue[] = [];
  for (const rule of allRules) {
    try {
      issues.push(...rule.check(context));
    } catch {
      issues.push({
        ruleId: rule.id,
        category: rule.category,
        severity: 'info',
        message: `Rule "${rule.name}" failed to execute`,
        details: 'Internal rule error.',
      });
    }
  }

  return {
    url: response.url,
    statusCode: response.status,
    responseTimeMs,
    title,
    metaDescription,
    h1,
    wordCount,
    issues,
    links,
    images,
    structuredData,
    headers,
    pageSize,
    scannedAt: new Date().toISOString(),
  };
}
