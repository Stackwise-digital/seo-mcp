import { z } from 'zod';

const ConfigSchema = z.object({
  workerPoolSize: z.number().int().min(1).max(16).default(4),
  defaultMaxPages: z.number().int().min(1).default(50),
  defaultMaxDepth: z.number().int().min(1).default(3),
  requestTimeoutMs: z.number().int().min(1000).default(15000),
  requestsPerSecond: z.number().min(0.1).default(5),
  userAgent: z.string().default('SeoMCP/1.0 (+https://github.com/Stackwise-digital/seo-mcp)'),
  firehoseManagementKey: z.string().optional(),
});

export type Config = z.infer<typeof ConfigSchema>;

function intEnv(key: string, defaultVal: number): number {
  const v = process.env[key];
  return v ? parseInt(v, 10) : defaultVal;
}

function floatEnv(key: string, defaultVal: number): number {
  const v = process.env[key];
  return v ? parseFloat(v) : defaultVal;
}

function loadConfig(): Config {
  return ConfigSchema.parse({
    workerPoolSize: intEnv('WORKER_POOL_SIZE', 4),
    defaultMaxPages: intEnv('DEFAULT_MAX_PAGES', 50),
    defaultMaxDepth: intEnv('DEFAULT_MAX_DEPTH', 3),
    requestTimeoutMs: intEnv('REQUEST_TIMEOUT_MS', 15000),
    requestsPerSecond: floatEnv('REQUESTS_PER_SECOND', 5),
    userAgent: process.env.USER_AGENT || undefined,
    firehoseManagementKey: process.env.FIREHOSE_MANAGEMENT_KEY || undefined,
  });
}

export const config = loadConfig();
