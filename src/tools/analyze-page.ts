import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { PageScanResult, Severity } from '../types/index.js';

export function registerAnalyzePageTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'analyze_page',
    'Deep SEO analysis of a page. Fetches the page, runs 28 SEO rules, and returns structured data including full HTML content, metadata, issues, links, images, and structured data — ready for AI analysis by the conversation LLM.',
    {
      url: z.string().url().describe('The URL to analyze'),
      focusAreas: z.array(
        z.enum(['keywords', 'content_quality', 'competitive', 'technical', 'ux'])
      ).optional().default(['keywords', 'content_quality', 'technical'])
        .describe('Areas to focus the analysis on (guides the LLM response)'),
    },
    async ({ url, focusAreas }) => {
      try {
        const result = await scanner.analyzePage(url);
        return {
          content: [{ type: 'text' as const, text: formatAnalysis(result.pageResult, result.html, focusAreas) }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Analysis failed for ${url}: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatAnalysis(result: PageScanResult, html: string, focusAreas: string[]): string {
  const severityPenalty = result.issues.reduce((sum, i) => {
    const penalties: Record<Severity, number> = { critical: 20, high: 10, medium: 5, low: 2, info: 0 };
    return sum + penalties[i.severity];
  }, 0);
  const score = Math.max(0, 100 - severityPenalty);

  const internalLinks = result.links.filter(l => l.isInternal);
  const externalLinks = result.links.filter(l => !l.isInternal);
  const missingAltImages = result.images.filter(i => i.alt === null);

  let output = `# SEO Analysis: ${result.url}\n\n`;
  output += `**Focus areas:** ${focusAreas.join(', ')}\n\n`;

  // Score and metadata
  output += `## Page Metadata\n`;
  output += `- **Score:** ${score}/100\n`;
  output += `- **Status:** ${result.statusCode}\n`;
  output += `- **Response Time:** ${result.responseTimeMs}ms\n`;
  output += `- **Page Size:** ${(result.pageSize / 1024).toFixed(1)} KB\n`;
  output += `- **Title:** ${result.title || 'MISSING'}\n`;
  output += `- **Meta Description:** ${result.metaDescription || 'MISSING'}\n`;
  output += `- **H1:** ${result.h1 || 'MISSING'}\n`;
  output += `- **Word Count:** ${result.wordCount}\n`;
  output += `- **Internal Links:** ${internalLinks.length}\n`;
  output += `- **External Links:** ${externalLinks.length}\n`;
  output += `- **Images:** ${result.images.length} (${missingAltImages.length} missing alt)\n`;

  if (result.structuredData.length > 0) {
    output += `- **Structured Data:** ${result.structuredData.map(s => s.type).join(', ')}\n`;
  }
  output += '\n';

  // Issues
  if (result.issues.length > 0) {
    output += `## SEO Issues (${result.issues.length})\n\n`;
    const order: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
    for (const sev of order) {
      const issues = result.issues.filter(i => i.severity === sev);
      if (issues.length === 0) continue;
      output += `### ${sev.charAt(0).toUpperCase() + sev.slice(1)} (${issues.length})\n`;
      for (const issue of issues) {
        output += `- **[${issue.category}/${issue.ruleId}]** ${issue.message}\n`;
        if (issue.details) output += `  ${issue.details}\n`;
        if (issue.expected) output += `  Expected: ${issue.expected}\n`;
        if (issue.actual) output += `  Actual: ${issue.actual}\n`;
      }
      output += '\n';
    }
  }

  // Links detail
  if (externalLinks.length > 0) {
    output += `## External Links\n`;
    for (const link of externalLinks.slice(0, 20)) {
      output += `- [${link.text || '(no text)'}](${link.href})${link.nofollow ? ' (nofollow)' : ''}\n`;
    }
    if (externalLinks.length > 20) {
      output += `- ... and ${externalLinks.length - 20} more\n`;
    }
    output += '\n';
  }

  // Headers
  const seoHeaders = ['content-type', 'cache-control', 'x-robots-tag', 'content-encoding', 'link'];
  const relevantHeaders = Object.entries(result.headers).filter(([k]) =>
    seoHeaders.includes(k.toLowerCase())
  );
  if (relevantHeaders.length > 0) {
    output += `## Relevant Headers\n`;
    for (const [key, value] of relevantHeaders) {
      output += `- **${key}:** ${value}\n`;
    }
    output += '\n';
  }

  // Truncated HTML for content analysis
  const maxHtml = 30000;
  const truncatedHtml = html.length > maxHtml
    ? html.substring(0, maxHtml) + '\n<!-- [HTML truncated] -->'
    : html;

  output += `## HTML Content (${html.length} chars)\n\n`;
  output += `\`\`\`html\n${truncatedHtml}\n\`\`\`\n\n`;
  output += `Please analyze the above data focusing on: **${focusAreas.join(', ')}**. `;
  output += `Provide keyword analysis, content quality assessment, technical insights, and prioritized action items.\n`;

  return output;
}
