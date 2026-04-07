import type { RuleDefinition } from '../types/index.js';

export const performanceRules: RuleDefinition[] = [
  {
    id: 'perf-page-size',
    name: 'Page size',
    description: 'Page HTML should not be excessively large',
    category: 'performance',
    severity: 'medium',
    check: (ctx) => {
      const sizeKb = ctx.pageSize / 1024;
      if (sizeKb > 500) {
        return [{
          ruleId: 'perf-page-size',
          category: 'performance',
          severity: 'medium',
          message: `Page size is ${sizeKb.toFixed(1)} KB (recommended: under 500 KB)`,
          details: 'Large HTML pages take longer to download and parse, especially on mobile connections.',
          expected: 'Under 500 KB',
          actual: `${sizeKb.toFixed(1)} KB`,
        }];
      }
      return [];
    },
  },
  {
    id: 'perf-response-time',
    name: 'Response time',
    description: 'Server should respond quickly',
    category: 'performance',
    severity: 'high',
    check: (ctx) => {
      if (ctx.responseTimeMs > 3000) {
        return [{
          ruleId: 'perf-response-time',
          category: 'performance',
          severity: 'high',
          message: `Server response time is ${ctx.responseTimeMs}ms (recommended: under 3000ms)`,
          details: 'Slow server response times hurt user experience and SEO rankings.',
          expected: 'Under 3000ms',
          actual: `${ctx.responseTimeMs}ms`,
        }];
      }
      return [];
    },
  },
  {
    id: 'perf-compression',
    name: 'Compression',
    description: 'Responses should use gzip or brotli compression',
    category: 'performance',
    severity: 'medium',
    check: (ctx) => {
      const encoding = ctx.headers['content-encoding'] || '';
      if (!encoding.includes('gzip') && !encoding.includes('br') && !encoding.includes('deflate')) {
        return [{
          ruleId: 'perf-compression',
          category: 'performance',
          severity: 'medium',
          message: 'No compression detected (gzip/brotli)',
          details: 'Enabling compression can significantly reduce transfer size and improve load times.',
          expected: 'Content-Encoding: gzip or br',
          actual: encoding || 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'perf-cache-headers',
    name: 'Cache headers',
    description: 'Responses should include cache-control headers',
    category: 'performance',
    severity: 'low',
    check: (ctx) => {
      const cacheControl = ctx.headers['cache-control'];
      if (!cacheControl) {
        return [{
          ruleId: 'perf-cache-headers',
          category: 'performance',
          severity: 'low',
          message: 'No Cache-Control header set',
          details: 'Setting appropriate cache headers can improve repeat visit performance.',
          expected: 'Cache-Control header with appropriate directives',
          actual: 'None',
        }];
      }
      return [];
    },
  },
];
