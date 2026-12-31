import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { SiteScanResult, Severity } from '../types/index.js';
import { formatFailedPages } from './failed-pages.js';

export function registerScanSiteTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'scan_site',
    'Crawl a website starting from a URL and scan all discovered pages for SEO issues. Returns aggregate results.',
    {
      url: z.string().url().describe('The starting URL to crawl from'),
      maxPages: z.number().int().min(1).max(500).optional().default(50)
        .describe('Maximum number of pages to scan (default: 50, max: 500)'),
      maxDepth: z.number().int().min(1).max(10).optional().default(3)
        .describe('Maximum crawl depth from the start URL (default: 3)'),
      respectRobotsTxt: z.boolean().optional().default(true)
        .describe('Whether to respect robots.txt rules'),
    },
    async ({ url, maxPages, maxDepth, respectRobotsTxt }) => {
      try {
        const result = await scanner.scanSite(url, { maxPages, maxDepth, respectRobotsTxt });
        return {
          content: [{ type: 'text' as const, text: formatSiteResult(result) }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Failed to scan site ${url}: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatSiteResult(result: SiteScanResult): string {
  let output = `# Site Scan: ${result.domain}\n\n`;
  output += formatFailedPages(result.failedPages, result.pagesScanned);
  output += `**Start URL:** ${result.startUrl}\n`;
  if (result.redirectedTo) output += `**Redirected to:** ${result.redirectedTo}\n`;
  output += `**Pages Scanned:** ${result.pagesScanned}\n`;
  output += `**Total Issues:** ${result.totalIssues}\n`;
  output += `**Scan Duration:** ${(result.scanDurationMs / 1000).toFixed(1)}s\n\n`;

  // Issues by severity
  output += `## Issues by Severity\n`;
  const order: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
  for (const sev of order) {
    const count = result.issuesBySeverity[sev] || 0;
    if (count > 0) {
      output += `- **${sev.charAt(0).toUpperCase() + sev.slice(1)}:** ${count}\n`;
    }
  }
  output += '\n';

  // Issues by category
  output += `## Issues by Category\n`;
  for (const [cat, count] of Object.entries(result.issuesByCategory)) {
    if (count > 0) {
      output += `- **${cat.charAt(0).toUpperCase() + cat.slice(1)}:** ${count}\n`;
    }
  }
  output += '\n';

  // Robots.txt
  if (result.robotsTxt) {
    output += `## Robots.txt: ${result.robotsTxt.exists ? 'Found' : 'Not Found'}\n`;
    if (result.robotsTxt.sitemapUrls.length > 0) {
      output += `Sitemaps referenced: ${result.robotsTxt.sitemapUrls.join(', ')}\n`;
    }
    output += '\n';
  }

  // Sitemap
  if (result.sitemap) {
    output += `## Sitemap: ${result.sitemap.exists ? `Found (${result.sitemap.urlCount} URLs)` : 'Not Found'}\n\n`;
  }

  // Duplicate content
  if (result.duplicateContent.length > 0) {
    output += `## Duplicate Content Detected\n`;
    for (const group of result.duplicateContent) {
      output += `- Duplicate title across: ${group.urls.join(', ')}\n`;
    }
    output += '\n';
  }

  // Per-page summary
  output += `## Page Results\n\n`;
  for (const page of result.pages) {
    const critCount = page.issues.filter(i => i.severity === 'critical').length;
    const highCount = page.issues.filter(i => i.severity === 'high').length;
    const icon = critCount > 0 ? '!!' : highCount > 0 ? '!' : '-';
    output += `${icon} **${page.url}** — ${page.issues.length} issues (${page.statusCode}, ${page.responseTimeMs}ms)\n`;
  }

  return output;
}
