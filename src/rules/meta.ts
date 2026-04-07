import type { RuleDefinition } from '../types/index.js';

export const metaRules: RuleDefinition[] = [
  {
    id: 'meta-title-exists',
    name: 'Title tag exists',
    description: 'Pages should have a <title> tag',
    category: 'meta',
    severity: 'critical',
    check: (ctx) => {
      const title = ctx.$('title').first().text().trim();
      if (!title) {
        return [{
          ruleId: 'meta-title-exists',
          category: 'meta',
          severity: 'critical',
          message: 'Missing <title> tag',
          details: 'The page has no <title> element. This is critical for search engine rankings and click-through rates.',
          expected: 'A descriptive title between 30-60 characters',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-title-length',
    name: 'Title tag length',
    description: 'Title should be 30-60 characters',
    category: 'meta',
    severity: 'medium',
    check: (ctx) => {
      const title = ctx.$('title').first().text().trim();
      if (!title) return [];
      if (title.length < 30 || title.length > 60) {
        return [{
          ruleId: 'meta-title-length',
          category: 'meta',
          severity: 'medium',
          message: `Title length is ${title.length} characters (recommended: 30-60)`,
          details: `Current title: "${title}"`,
          expected: '30-60 characters',
          actual: `${title.length} characters`,
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-description-exists',
    name: 'Meta description exists',
    description: 'Pages should have a meta description',
    category: 'meta',
    severity: 'high',
    check: (ctx) => {
      const desc = ctx.$('meta[name="description"]').attr('content')?.trim();
      if (!desc) {
        return [{
          ruleId: 'meta-description-exists',
          category: 'meta',
          severity: 'high',
          message: 'Missing meta description',
          details: 'No <meta name="description"> tag found. Search engines use this for snippets in results.',
          expected: 'A descriptive meta description between 120-160 characters',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-description-length',
    name: 'Meta description length',
    description: 'Meta description should be 120-160 characters',
    category: 'meta',
    severity: 'medium',
    check: (ctx) => {
      const desc = ctx.$('meta[name="description"]').attr('content')?.trim();
      if (!desc) return [];
      if (desc.length < 120 || desc.length > 160) {
        return [{
          ruleId: 'meta-description-length',
          category: 'meta',
          severity: 'medium',
          message: `Meta description is ${desc.length} characters (recommended: 120-160)`,
          details: `Current description: "${desc.substring(0, 100)}${desc.length > 100 ? '...' : ''}"`,
          expected: '120-160 characters',
          actual: `${desc.length} characters`,
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-canonical',
    name: 'Canonical URL',
    description: 'Pages should have a canonical URL',
    category: 'meta',
    severity: 'medium',
    check: (ctx) => {
      const canonical = ctx.$('link[rel="canonical"]').attr('href');
      if (!canonical) {
        return [{
          ruleId: 'meta-canonical',
          category: 'meta',
          severity: 'medium',
          message: 'Missing canonical URL',
          details: 'No <link rel="canonical"> tag found. This helps prevent duplicate content issues.',
          expected: 'A canonical URL pointing to the preferred version of this page',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-og-tags',
    name: 'Open Graph tags',
    description: 'Pages should have Open Graph meta tags',
    category: 'meta',
    severity: 'medium',
    check: (ctx) => {
      const issues = [];
      const ogTitle = ctx.$('meta[property="og:title"]').attr('content');
      const ogDesc = ctx.$('meta[property="og:description"]').attr('content');
      const ogImage = ctx.$('meta[property="og:image"]').attr('content');
      const missing: string[] = [];
      if (!ogTitle) missing.push('og:title');
      if (!ogDesc) missing.push('og:description');
      if (!ogImage) missing.push('og:image');
      if (missing.length > 0) {
        issues.push({
          ruleId: 'meta-og-tags',
          category: 'meta' as const,
          severity: 'medium' as const,
          message: `Missing Open Graph tags: ${missing.join(', ')}`,
          details: 'Open Graph tags control how the page appears when shared on social media.',
          expected: 'og:title, og:description, og:image',
          actual: `Missing: ${missing.join(', ')}`,
        });
      }
      return issues;
    },
  },
  {
    id: 'meta-twitter-card',
    name: 'Twitter card tags',
    description: 'Pages should have Twitter card meta tags',
    category: 'meta',
    severity: 'low',
    check: (ctx) => {
      const card = ctx.$('meta[name="twitter:card"]').attr('content');
      if (!card) {
        return [{
          ruleId: 'meta-twitter-card',
          category: 'meta',
          severity: 'low',
          message: 'Missing Twitter card meta tag',
          details: 'No <meta name="twitter:card"> tag found. This controls how the page appears when shared on X/Twitter.',
          expected: 'twitter:card meta tag (e.g., summary_large_image)',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-viewport',
    name: 'Viewport meta tag',
    description: 'Pages should have a viewport meta tag for mobile',
    category: 'meta',
    severity: 'high',
    check: (ctx) => {
      const viewport = ctx.$('meta[name="viewport"]').attr('content');
      if (!viewport) {
        return [{
          ruleId: 'meta-viewport',
          category: 'meta',
          severity: 'high',
          message: 'Missing viewport meta tag',
          details: 'No <meta name="viewport"> tag found. This is essential for mobile-friendliness.',
          expected: '<meta name="viewport" content="width=device-width, initial-scale=1">',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-hreflang',
    name: 'Hreflang tags',
    description: 'Multi-language pages should have hreflang tags',
    category: 'meta',
    severity: 'info',
    check: (ctx) => {
      const lang = ctx.$('html').attr('lang');
      const hreflangs = ctx.$('link[rel="alternate"][hreflang]');
      if (!lang && hreflangs.length === 0) {
        return [{
          ruleId: 'meta-hreflang',
          category: 'meta',
          severity: 'info',
          message: 'No language attribute or hreflang tags found',
          details: 'Consider adding a lang attribute to <html> and hreflang tags if the site targets multiple languages.',
          expected: 'lang attribute on <html> and/or hreflang link tags',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'meta-favicon',
    name: 'Favicon',
    description: 'Pages should have a favicon',
    category: 'meta',
    severity: 'low',
    check: (ctx) => {
      const favicon = ctx.$('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
      if (favicon.length === 0) {
        return [{
          ruleId: 'meta-favicon',
          category: 'meta',
          severity: 'low',
          message: 'No favicon link tag found',
          details: 'Consider adding a favicon for better browser tab appearance and bookmarking.',
          expected: '<link rel="icon" href="...">',
          actual: 'None',
        }];
      }
      return [];
    },
  },
];
