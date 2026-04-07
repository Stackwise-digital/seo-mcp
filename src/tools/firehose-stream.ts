import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import type { FirehoseStreamResult, FirehoseUpdateEvent } from '../types/index.js';

export function registerFirehoseStreamTool(server: McpServer, scanner: ScannerEngine): void {
  server.tool(
    'firehose_stream',
    'Consume real-time web change events from a Firehose tap. Returns a bounded set of events matching the tap\'s rules. ' +
    'Events include URL, title, content diffs (inserted/deleted text), page categories, and full markdown content. ' +
    'Supports replay via "since" parameter (24h buffer). Use after creating a tap with rules.',
    {
      tap_id: z.string().describe('The tap ID to stream events from'),
      limit: z.number().int().min(1).max(500).optional().describe('Maximum events to return (default: 50, max: 500)'),
      since: z.string().optional().describe('Replay buffered events from this duration ago. Examples: "30m", "1h", "12h", "24h"'),
      timeout: z.number().int().min(5).max(120).optional().describe('Max seconds to wait for events (default: 30, max: 120)'),
    },
    async ({ tap_id, limit, since, timeout }) => {
      try {
        const result = await scanner.firehoseStream(tap_id, {
          limit: limit ?? 50,
          since,
          timeout: timeout ?? 30,
        });
        return {
          content: [{ type: 'text' as const, text: formatStreamResult(result) }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Firehose stream error: ${String(err)}` }],
          isError: true,
        };
      }
    }
  );
}

function formatStreamResult(result: FirehoseStreamResult): string {
  let output = `# Firehose Stream: ${result.tapName}\n\n`;
  output += `**Events collected:** ${result.eventCount}\n`;
  output += `**Collected at:** ${result.collectedAt}\n\n`;

  if (result.events.length === 0) {
    output += 'No events matched during the stream window. The tap may need more time to collect matches, or try using `since` to replay buffered events (up to 24h).\n';
    return output;
  }

  for (const event of result.events) {
    output += formatEvent(event);
  }

  return output;
}

function formatEvent(event: FirehoseUpdateEvent): string {
  const doc = event.document;
  let output = `---\n`;
  output += `### ${doc.title ?? doc.url}\n`;
  output += `**URL:** ${doc.url}\n`;
  output += `**Matched at:** ${event.matched_at}\n`;

  if (doc.language) output += `**Language:** ${doc.language}\n`;
  if (doc.publish_time) output += `**Published:** ${doc.publish_time}\n`;
  if (doc.page_category.length > 0) output += `**Categories:** ${doc.page_category.join(', ')}\n`;
  if (doc.page_types.length > 0) output += `**Types:** ${doc.page_types.join(', ')}\n`;

  if (doc.diff && doc.diff.chunks.length > 0) {
    output += '\n**Changes:**\n';
    for (const chunk of doc.diff.chunks) {
      const prefix = chunk.typ === 'ins' ? '+' : '-';
      const truncated = chunk.text.length > 200
        ? chunk.text.substring(0, 200) + '...'
        : chunk.text;
      output += `${prefix} ${truncated}\n`;
    }
  }

  output += '\n';
  return output;
}
