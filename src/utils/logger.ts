export const logger = {
  info: (msg: string, ...args: unknown[]) => {
    console.error(`[seo-mcp] ${msg}`, ...args);
  },
  error: (msg: string, ...args: unknown[]) => {
    console.error(`[seo-mcp:error] ${msg}`, ...args);
  },
  debug: (msg: string, ...args: unknown[]) => {
    if (process.env.DEBUG) {
      console.error(`[seo-mcp:debug] ${msg}`, ...args);
    }
  },
};
