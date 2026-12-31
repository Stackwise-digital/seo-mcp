import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { SiteOverview, Severity } from '../types/index.js';
import { formatFailedPages } from './failed-pages.js';

export function registerGetSiteOverviewTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'get_site_overview',
    'Get a summary overview of all SEO issues found across a previously scanned domain. Run scan_site first.',
    {
      domain: z.string().describe('The domain to get the overview for (e.g., "example.com")'),
    },
    async ({ domain }) => {
      const overview = scanner.getSiteOverview(domain);
      if (!overview) {
        return {
          content: [{
            type: 'text' as const,
            text: `No scan results found for "${domain}". Run scan_site first to scan the domain.`,
          }],
        };
      }
      return {
        content: [{ type: 'text' as const, text: formatOverview(overview) }],
      };
    }
  );
}

function formatOverview(overview: SiteOverview): string {
  let output = `# Site Overview: ${overview.domain}\n\n`;
  output += formatFailedPages(overview.failedPages, overview.totalPages);
  output += `**Overall Score:** ${overview.score === null ? 'none, no page was read' : `${overview.score}/100`}\n`;
  output += `**Pages Scanned:** ${overview.totalPages}\n`;
  output += `**Total Issues:** ${overview.totalIssues}\n\n`;

  // Severity breakdown
  output += `## Issues by Severity\n`;
  const order: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
  for (const sev of order) {
    const count = overview.issuesBySeverity[sev] || 0;
    if (count > 0) {
      output += `- **${sev.charAt(0).toUpperCase() + sev.slice(1)}:** ${count}\n`;
    }
  }
  output += '\n';

  // Category breakdown
  output += `## Issues by Category\n`;
  for (const [cat, count] of Object.entries(overview.issuesByCategory)) {
    if (count > 0) {
      output += `- **${cat.charAt(0).toUpperCase() + cat.slice(1)}:** ${count}\n`;
    }
  }
  output += '\n';

  // Top issues
  if (overview.topIssues.length > 0) {
    output += `## Top Issues\n`;
    for (const issue of overview.topIssues) {
      output += `- **[${issue.severity}] ${issue.ruleId}** — ${issue.message} (${issue.affectedPages} page${issue.affectedPages > 1 ? 's' : ''})\n`;
    }
    output += '\n';
  }

  // Page scores
  output += `## Page Scores (worst first)\n`;
  for (const page of overview.pages.slice(0, 20)) {
    output += `- ${page.score}/100 — ${page.url} (${page.issueCount} issues)\n`;
  }
  if (overview.pages.length > 20) {
    output += `- ... and ${overview.pages.length - 20} more pages\n`;
  }

  return output;
}
