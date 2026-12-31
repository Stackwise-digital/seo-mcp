import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { PageScanResult, Severity } from '../types/index.js';

export function registerScanUrlTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'scan_url',
    'Scan a single URL for SEO issues. Returns structured results with issues categorized by severity.',
    {
      url: z.string().url().describe('The URL to scan for SEO issues'),
    },
    async ({ url }) => {
      try {
        const result = await scanner.scanUrl(url);
        return {
          content: [{ type: 'text' as const, text: formatPageResult(result) }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Failed to scan ${url}: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatPageResult(result: PageScanResult): string {
  const severityPenalty = result.issues.reduce((sum, i) => {
    const penalties: Record<Severity, number> = { critical: 20, high: 10, medium: 5, low: 2, info: 0 };
    return sum + penalties[i.severity];
  }, 0);
  const score = Math.max(0, 100 - severityPenalty);

  const sizeKb = (result.pageSize / 1024).toFixed(1);

  let output = `# SEO Scan: ${result.url}\n\n`;
  output += `**Score:** ${score}/100\n`;
  output += `**Status:** ${result.statusCode} | **Response Time:** ${result.responseTimeMs}ms | **Page Size:** ${sizeKb} KB\n`;
  output += `**Title:** ${result.title || 'MISSING'}\n`;
  output += `**Meta Description:** ${result.metaDescription ? result.metaDescription.substring(0, 80) + (result.metaDescription.length > 80 ? '...' : '') : 'MISSING'}\n`;
  output += `**H1:** ${result.h1 || 'MISSING'}\n`;
  output += `**Word Count:** ${result.wordCount}\n\n`;

  if (result.issues.length === 0) {
    output += `No SEO issues found!\n`;
  } else {
    output += `## Issues Found (${result.issues.length})\n\n`;

    const bySeverity: Record<string, typeof result.issues> = {};
    for (const issue of result.issues) {
      (bySeverity[issue.severity] ??= []).push(issue);
    }

    const order: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
    for (const sev of order) {
      const issues = bySeverity[sev];
      if (!issues?.length) continue;
      output += `### ${sev.charAt(0).toUpperCase() + sev.slice(1)} (${issues.length})\n`;
      for (const issue of issues) {
        output += `- **[${issue.ruleId}]** ${issue.message}\n`;
        if (issue.details) output += `  ${issue.details}\n`;
      }
      output += '\n';
    }
  }

  const internalLinks = result.links.filter(l => l.isInternal).length;
  const externalLinks = result.links.filter(l => !l.isInternal).length;
  output += `## Links: ${internalLinks} internal, ${externalLinks} external\n`;
  output += `## Images: ${result.images.length} total (${result.images.filter(i => i.alt === null).length} missing alt)\n`;

  if (result.structuredData.length > 0) {
    output += `## Structured Data: ${result.structuredData.map(s => s.type).join(', ')}\n`;
  }

  return output;
}
