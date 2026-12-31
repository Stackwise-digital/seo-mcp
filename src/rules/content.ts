import type { RuleDefinition } from '../types/index.js';

export const contentRules: RuleDefinition[] = [
  {
    id: 'content-h1-exists',
    name: 'H1 tag exists',
    description: 'Pages should have an H1 heading',
    category: 'content',
    severity: 'high',
    check: (ctx) => {
      const h1s = ctx.$('h1');
      if (h1s.length === 0) {
        return [{
          ruleId: 'content-h1-exists',
          category: 'content',
          severity: 'high',
          message: 'Missing H1 heading',
          details: 'No <h1> tag found. Every page should have exactly one H1 that describes the page content.',
          expected: 'One H1 heading',
          actual: 'None',
        }];
      }
      return [];
    },
  },
  {
    id: 'content-h1-count',
    name: 'Single H1 tag',
    description: 'Pages should have exactly one H1 heading',
    category: 'content',
    severity: 'medium',
    check: (ctx) => {
      const h1s = ctx.$('h1');
      if (h1s.length > 1) {
        return [{
          ruleId: 'content-h1-count',
          category: 'content',
          severity: 'medium',
          message: `Found ${h1s.length} H1 tags (should be exactly 1)`,
          details: 'Multiple H1 tags can confuse search engines about the page\'s primary topic.',
          expected: '1 H1 tag',
          actual: `${h1s.length} H1 tags`,
        }];
      }
      return [];
    },
  },
  {
    id: 'content-heading-hierarchy',
    name: 'Heading hierarchy',
    description: 'Headings should follow proper nesting order',
    category: 'content',
    severity: 'medium',
    check: (ctx) => {
      const issues = [];
      const headings: number[] = [];
      ctx.$('h1, h2, h3, h4, h5, h6').each((_, el) => {
        const tag = ctx.$(el).prop('tagName');
        if (tag) {
          headings.push(parseInt(tag.charAt(1), 10));
        }
      });

      for (let i = 1; i < headings.length; i++) {
        if (headings[i] > headings[i - 1] + 1) {
          issues.push({
            ruleId: 'content-heading-hierarchy',
            category: 'content' as const,
            severity: 'medium' as const,
            message: `Heading hierarchy skips from H${headings[i - 1]} to H${headings[i]}`,
            details: 'Headings should follow a logical order (H1 > H2 > H3) without skipping levels.',
            expected: `H${headings[i - 1] + 1} after H${headings[i - 1]}`,
            actual: `H${headings[i]}`,
          });
          break; // Report only the first skip
        }
      }
      return issues;
    },
  },
  {
    id: 'content-img-alt',
    name: 'Image alt text',
    description: 'All images should have alt text',
    category: 'content',
    severity: 'high',
    check: (ctx) => {
      // An empty alt="" is the correct way to mark a decorative image
      const missingAlt = ctx.images.filter(img => img.alt === null);
      if (missingAlt.length > 0) {
        return [{
          ruleId: 'content-img-alt',
          category: 'content',
          severity: 'high',
          message: `${missingAlt.length} image${missingAlt.length > 1 ? 's' : ''} missing alt text`,
          details: `Images without alt text: ${missingAlt.slice(0, 5).map(i => i.src.split('/').pop()).join(', ')}${missingAlt.length > 5 ? ` and ${missingAlt.length - 5} more` : ''}`,
          expected: 'An alt attribute on every image (empty for decorative ones)',
          actual: `${missingAlt.length} of ${ctx.images.length} images missing alt text`,
        }];
      }
      return [];
    },
  },
  {
    id: 'content-word-count',
    name: 'Word count',
    description: 'Pages should have sufficient content',
    category: 'content',
    severity: 'medium',
    check: (ctx) => {
      const bodyText = ctx.$('body').text().replace(/\s+/g, ' ').trim();
      const wordCount = bodyText ? bodyText.split(/\s+/).length : 0;
      if (wordCount < 300) {
        return [{
          ruleId: 'content-word-count',
          category: 'content',
          severity: 'medium',
          message: `Page has ${wordCount} words (recommended minimum: 300)`,
          details: 'Thin content pages tend to rank poorly. Consider adding more valuable content.',
          expected: 'At least 300 words',
          actual: `${wordCount} words`,
        }];
      }
      return [];
    },
  },
  {
    id: 'content-internal-links',
    name: 'Internal links',
    description: 'Pages should have internal links',
    category: 'content',
    severity: 'medium',
    check: (ctx) => {
      const internalLinks = ctx.links.filter(l => l.isInternal);
      if (internalLinks.length === 0) {
        return [{
          ruleId: 'content-internal-links',
          category: 'content',
          severity: 'medium',
          message: 'No internal links found',
          details: 'Internal linking helps search engines discover and understand the site structure.',
          expected: 'At least one internal link',
          actual: '0 internal links',
        }];
      }
      return [];
    },
  },
  {
    id: 'content-broken-links',
    name: 'Broken links',
    description: 'Check for obviously broken link patterns',
    category: 'content',
    severity: 'high',
    check: (ctx) => {
      const issues = [];
      const brokenPatterns = ctx.links.filter(l =>
        l.href === '#' ||
        l.href.startsWith('javascript:') ||
        l.href === '' ||
        l.href === ctx.url + '#'
      );
      if (brokenPatterns.length > 0) {
        issues.push({
          ruleId: 'content-broken-links',
          category: 'content' as const,
          severity: 'high' as const,
          message: `${brokenPatterns.length} potentially broken or empty link${brokenPatterns.length > 1 ? 's' : ''} found`,
          details: `Links with href="#", "javascript:", or empty href: ${brokenPatterns.slice(0, 3).map(l => `"${l.text || l.href}"`).join(', ')}`,
          expected: 'All links should point to valid destinations',
          actual: `${brokenPatterns.length} broken/empty links`,
        });
      }
      return issues;
    },
  },
];
