import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ScannerEngine } from '../scanner/index.js';
import { registerScanUrlTool } from './scan-url.js';
import { registerScanSiteTool } from './scan-site.js';
import { registerGetSiteOverviewTool } from './get-site-overview.js';
import { registerAnalyzePageTool } from './analyze-page.js';
import { registerFirehoseManageTapsTool } from './firehose-manage-taps.js';
import { registerFirehoseManageRulesTool } from './firehose-manage-rules.js';
import { registerFirehoseStreamTool } from './firehose-stream.js';
import { registerFirehoseMonitorTool } from './firehose-monitor.js';

export function registerTools(server: McpServer, scanner: ScannerEngine): void {
  registerScanUrlTool(server, scanner);
  registerScanSiteTool(server, scanner);
  registerGetSiteOverviewTool(server, scanner);
  registerAnalyzePageTool(server, scanner);
  registerFirehoseManageTapsTool(server, scanner);
  registerFirehoseManageRulesTool(server, scanner);
  registerFirehoseStreamTool(server, scanner);
  registerFirehoseMonitorTool(server, scanner);
}
