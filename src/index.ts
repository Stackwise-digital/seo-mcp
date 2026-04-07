#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ScannerEngine } from './scanner/index.js';
import { registerTools } from './tools/index.js';
import { config } from './config/config.js';
import { logger } from './utils/logger.js';

async function main() {
  const server = new McpServer({
    name: 'seo-mcp',
    version: '1.0.0',
  });

  const scanner = new ScannerEngine(config);
  await scanner.initialize();

  registerTools(server, scanner);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('seo-mcp server running on stdio');

  process.on('SIGINT', async () => {
    await scanner.shutdown();
    process.exit(0);
  });
}

main().catch((error) => {
  logger.error('Fatal error:', error);
  process.exit(1);
});
