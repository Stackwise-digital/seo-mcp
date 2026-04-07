import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { FirehoseMonitorResult } from '../types/index.js';

export function registerFirehoseMonitorTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'firehose_monitor',
    'Quick setup: create a Firehose tap and monitoring rule in one step. Ideal for starting real-time monitoring of a domain after an SEO audit. ' +
    'Provide a domain for simple domain monitoring, or a custom Lucene query for advanced filtering. ' +
    'Returns the tap ID for use with firehose_stream.',
    {
      name: z.string().describe('Descriptive name for the monitor. Example: "example.com SEO monitor"'),
      domain: z.string().optional().describe('Domain to monitor. Creates a "domain:<domain>" rule. Example: "example.com"'),
      query: z.string().optional().describe('Custom Lucene query. Overrides domain if both provided. Example: domain:example.com AND added:"pricing" AND language:"en"'),
    },
    async ({ name, domain, query }) => {
      try {
        if (!domain && !query) {
          return {
            content: [{ type: 'text' as const, text: 'Error: Either "domain" or "query" must be provided.' }],
            isError: true,
          };
        }

        const result = await scanner.firehoseMonitor(name, domain, query);
        return {
          content: [{ type: 'text' as const, text: formatMonitorResult(result) }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Firehose monitor error: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatMonitorResult(result: FirehoseMonitorResult): string {
  let output = `# Monitor Created\n\n`;
  output += `**Name:** ${result.tap.name}\n`;
  output += `**Tap ID:** ${result.tap.id}\n`;
  output += `**Rule:** \`${result.rule.value}\`\n`;
  output += `**Rule ID:** ${result.rule.id}\n\n`;
  output += `## Next Steps\n\n`;
  output += `- Stream events: use **firehose_stream** with tap_id="${result.tap.id}"\n`;
  output += `- Replay last 24h: use firehose_stream with since="24h"\n`;
  output += `- Add more rules: use **firehose_manage_rules** with tap_id="${result.tap.id}"\n`;
  return output;
}
