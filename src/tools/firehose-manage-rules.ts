import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { FirehoseRule } from '../types/index.js';

export function registerFirehoseManageRulesTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'firehose_manage_rules',
    'Manage monitoring rules within a Firehose tap. Rules use Lucene query syntax to filter real-time web changes. ' +
    'Available fields: added (new content, default), removed (deleted content), title, url, domain, ' +
    'page_category (e.g., "/News"), page_type (e.g., "/Article/How_to"), language (ISO 639-1), ' +
    'publish_time (ISO-8601), recent (e.g., "24h", "7d"). ' +
    'Supports: AND, OR, NOT, phrases ("..."), wildcards (*, ?), ranges ([... TO ...]). Max 25 rules per org.',
    {
      action: z.enum(['list', 'create', 'update', 'delete']).describe('Action to perform on rules'),
      tap_id: z.string().describe('The tap ID that owns the rules'),
      value: z.string().optional().describe('Lucene query for the rule (required for create/update). Example: domain:example.com AND added:"pricing"'),
      tag: z.string().optional().describe('Optional label for the rule (max 255 chars)'),
      rule_id: z.string().optional().describe('Rule ID (required for update/delete)'),
    },
    async ({ action, tap_id, value, tag, rule_id }) => {
      try {
        switch (action) {
          case 'list': {
            const rules = await scanner.firehoseListRules(tap_id);
            return {
              content: [{ type: 'text' as const, text: formatRuleList(rules, tap_id) }],
            };
          }
          case 'create': {
            if (!value) {
              return {
                content: [{ type: 'text' as const, text: 'Error: "value" (Lucene query) is required when action is "create".' }],
                isError: true,
              };
            }
            const rule = await scanner.firehoseCreateRule(tap_id, { value, tag });
            return {
              content: [{ type: 'text' as const, text: formatRuleCreated(rule, tap_id) }],
            };
          }
          case 'update': {
            if (!rule_id) {
              return {
                content: [{ type: 'text' as const, text: 'Error: "rule_id" is required when action is "update".' }],
                isError: true,
              };
            }
            if (!value) {
              return {
                content: [{ type: 'text' as const, text: 'Error: "value" (Lucene query) is required when action is "update".' }],
                isError: true,
              };
            }
            const updated = await scanner.firehoseUpdateRule(tap_id, rule_id, value);
            return {
              content: [{ type: 'text' as const, text: `Rule "${updated.id}" updated.\n\n**Query:** \`${updated.value}\`` }],
            };
          }
          case 'delete': {
            if (!rule_id) {
              return {
                content: [{ type: 'text' as const, text: 'Error: "rule_id" is required when action is "delete".' }],
                isError: true,
              };
            }
            await scanner.firehoseDeleteRule(tap_id, rule_id);
            return {
              content: [{ type: 'text' as const, text: `Rule "${rule_id}" deleted from tap "${tap_id}".` }],
            };
          }
        }
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Firehose rule error: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatRuleList(rules: FirehoseRule[], tapId: string): string {
  if (rules.length === 0) {
    return `# Rules for Tap ${tapId}\n\nNo rules found. Create one with action="create".`;
  }

  let output = `# Rules for Tap ${tapId} (${rules.length})\n\n`;
  for (const rule of rules) {
    output += `- **${rule.id}**: \`${rule.value}\``;
    if (rule.tag) output += ` [${rule.tag}]`;
    output += '\n';
  }
  return output;
}

function formatRuleCreated(rule: FirehoseRule, tapId: string): string {
  let output = `# Rule Created\n\n`;
  output += `**ID:** ${rule.id}\n`;
  output += `**Query:** \`${rule.value}\`\n`;
  if (rule.tag) output += `**Tag:** ${rule.tag}\n`;
  output += `**Tap:** ${tapId}\n\n`;
  output += `Use firehose_stream with tap_id="${tapId}" to start receiving matching events.`;
  return output;
}
