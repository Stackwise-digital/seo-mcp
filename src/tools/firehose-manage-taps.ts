import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { FirehoseTap } from '../types/index.js';

export function registerFirehoseManageTapsTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'firehose_manage_taps',
    'Manage Firehose real-time web monitoring taps. Taps are containers for monitoring rules. Create a tap first, then add rules to define what web changes to track. Powered by Ahrefs crawler (8B+ pages/day).',
    {
      action: z.enum(['list', 'create', 'delete']).describe('Action to perform: list all taps, create a new tap, or delete an existing tap'),
      name: z.string().optional().describe('Name for the new tap (required for create). Example: "competitor-monitor"'),
      tap_id: z.string().optional().describe('Tap ID to delete (required for delete)'),
    },
    async ({ action, name, tap_id }) => {
      try {
        switch (action) {
          case 'list': {
            const taps = await scanner.firehoseListTaps();
            return {
              content: [{ type: 'text' as const, text: formatTapList(taps) }],
            };
          }
          case 'create': {
            if (!name) {
              return {
                content: [{ type: 'text' as const, text: 'Error: "name" is required when action is "create".' }],
                isError: true,
              };
            }
            const tap = await scanner.firehoseCreateTap(name);
            return {
              content: [{ type: 'text' as const, text: formatTapCreated(tap) }],
            };
          }
          case 'delete': {
            if (!tap_id) {
              return {
                content: [{ type: 'text' as const, text: 'Error: "tap_id" is required when action is "delete".' }],
                isError: true,
              };
            }
            await scanner.firehoseDeleteTap(tap_id);
            return {
              content: [{ type: 'text' as const, text: `Tap "${tap_id}" deleted successfully.` }],
            };
          }
        }
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Firehose tap error: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatTapList(taps: FirehoseTap[]): string {
  if (taps.length === 0) {
    return '# Firehose Taps\n\nNo taps found. Create one with action="create".';
  }

  let output = `# Firehose Taps (${taps.length})\n\n`;
  for (const tap of taps) {
    output += `- **${tap.name}** (ID: ${tap.id})\n`;
    output += `  Rules: ${tap.rules_count} | Token: ${tap.token_prefix}... | Created: ${tap.created_at}\n`;
  }
  return output;
}

function formatTapCreated(tap: FirehoseTap): string {
  let output = `# Tap Created\n\n`;
  output += `**Name:** ${tap.name}\n`;
  output += `**ID:** ${tap.id}\n`;
  output += `**Token:** ${tap.token_prefix}... (hidden, because this chat may be saved)\n\n`;
  output += `Next: Use firehose_manage_rules with tap_id="${tap.id}" to add monitoring rules, `;
  output += `or use firehose_monitor for quick setup.`;
  return output;
}
