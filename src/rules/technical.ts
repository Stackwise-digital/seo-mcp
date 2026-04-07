import type { RuleDefinition } from '../types/index.js';

export const technicalRules: RuleDefinition[] = [
  {
    id: 'tech-https',
    name: 'HTTPS',
    description: 'Pages should be served over HTTPS',
    category: 'technical',
    severity: 'critical',
    check: (ctx) => {
      if (!ctx.url.startsWith('https://')) {
        return [{
          ruleId: 'tech-https',
          category: 'technical',
          severity: 'critical',
          message: 'Page is not served over HTTPS',
          details: 'HTTPS is a ranking signal and essential for security. This page uses HTTP.',
          expected: 'HTTPS URL',
          actual: ctx.url,
        }];
      }
      return [];
    },
  },
  {
    id: 'tech-status-code',
    name: 'HTTP status code',
    description: 'Pages should return a 200 status code',
    category: 'technical',
    severity: 'critical',
    check: (ctx) => {
      if (ctx.statusCode !== 200) {
        return [{
          ruleId: 'tech-status-code',
          category: 'technical',
          severity: 'critical',
          message: `Page returned status code ${ctx.statusCode}`,
          details: `Expected 200 OK but got ${ctx.statusCode}. Non-200 pages may not be indexed.`,
          expected: '200',
          actual: String(ctx.statusCode),
        }];
      }
      return [];
    },
  },
  {
    id: 'tech-robots-meta',
    name: 'Robots meta tag',
    description: 'Check for noindex/nofollow directives',
    category: 'technical',
    severity: 'high',
    check: (ctx) => {
      const issues = [];
      const robotsMeta = ctx.$('meta[name="robots"]').attr('content')?.toLowerCase() || '';
      const xRobotsTag = (ctx.headers['x-robots-tag'] || '').toLowerCase();
      const combined = `${robotsMeta} ${xRobotsTag}`;

      if (combined.includes('noindex')) {
        issues.push({
          ruleId: 'tech-robots-meta',
          category: 'technical' as const,
          severity: 'high' as const,
          message: 'Page has noindex directive',
          details: 'This page will not be indexed by search engines.',
          expected: 'No noindex directive (unless intentional)',
          actual: `Found noindex in: ${robotsMeta ? 'meta tag' : ''}${xRobotsTag ? ' X-Robots-Tag header' : ''}`.trim(),
        });
      }
      if (combined.includes('nofollow')) {
        issues.push({
          ruleId: 'tech-robots-meta',
          category: 'technical' as const,
          severity: 'high' as const,
          message: 'Page has nofollow directive',
          details: 'Search engines will not follow links on this page.',
          expected: 'No nofollow directive (unless intentional)',
          actual: `Found nofollow in: ${robotsMeta ? 'meta tag' : ''}${xRobotsTag ? ' X-Robots-Tag header' : ''}`.trim(),
        });
      }
      return issues;
    },
  },
  {
    id: 'tech-structured-data',
    name: 'Structured data',
    description: 'Pages should have JSON-LD structured data',
    category: 'technical',
    severity: 'low',
    check: (ctx) => {
      const jsonLd = ctx.$('script[type="application/ld+json"]');
      if (jsonLd.length === 0) {
        return [{
          ruleId: 'tech-structured-data',
          category: 'technical',
          severity: 'low',
          message: 'No structured data (JSON-LD) found',
          details: 'Structured data helps search engines understand page content and can enable rich results.',
          expected: 'At least one JSON-LD script block',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'tech-redirect-chain',
    name: 'Redirect chains',
    description: 'Check for redirect chains in links',
    category: 'technical',
    severity: 'medium',
    check: (ctx) => {
      // Check if the page itself was redirected (via response URL differing from requested)
      const contentLocation = ctx.headers['content-location'];
      if (contentLocation && contentLocation !== ctx.url) {
        return [{
          ruleId: 'tech-redirect-chain',
          category: 'technical',
          severity: 'medium',
          message: 'Page may involve redirects',
          details: 'The content-location header suggests this URL redirects. Internal links should point to final destinations.',
          expected: 'Direct URL without redirects',
          actual: `Content-Location: ${contentLocation}`,
        }];
      }
      return [];
    },
  },
  {
    id: 'tech-lang-attribute',
    name: 'HTML lang attribute',
    description: 'HTML element should have a lang attribute',
    category: 'technical',
    severity: 'medium',
    check: (ctx) => {
      const lang = ctx.$('html').attr('lang');
      if (!lang) {
        return [{
          ruleId: 'tech-lang-attribute',
          category: 'technical',
          severity: 'medium',
          message: 'Missing lang attribute on <html> element',
          details: 'The lang attribute helps search engines and assistive technologies understand the page language.',
          expected: '<html lang="en"> or appropriate language code',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'tech-doctype',
    name: 'DOCTYPE declaration',
    description: 'Pages should have a DOCTYPE declaration',
    category: 'technical',
    severity: 'medium',
    check: (ctx) => {
      const hasDoctype = ctx.html.trimStart().toLowerCase().startsWith('<!doctype');
      if (!hasDoctype) {
        return [{
          ruleId: 'tech-doctype',
          category: 'technical',
          severity: 'medium',
          message: 'Missing DOCTYPE declaration',
          details: 'Pages should start with <!DOCTYPE html> to ensure standards mode rendering.',
          expected: '<!DOCTYPE html>',
          actual: 'None',
        }];
      }
      return [];
    },
  },
];
