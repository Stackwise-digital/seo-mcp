import { describe, expect, it } from 'vitest';
import { isPathAllowed, parseRobotsTxt, rulesForAgent } from '../src/utils/robots.js';

const AGENT = 'SeoMCP/1.0 (+https://example.com)';

function allowed(robotsTxt: string, path: string): boolean {
  return isPathAllowed(path, rulesForAgent(parseRobotsTxt(robotsTxt).rules, AGENT));
}

describe('robots.txt groups', () => {
  it('applies one set of rules to every name listed above it', () => {
    const shared = 'User-agent: *\nUser-agent: OtherBot\nDisallow: /private/\n';
    expect(allowed(shared, '/private/a')).toBe(false);
    expect(allowed('User-agent: OtherBot\nUser-agent: *\nDisallow: /private/\n', '/private/a')).toBe(false);
    expect(allowed(shared, '/public')).toBe(true);
  });

  it('keeps separate groups separate', () => {
    const text = 'User-agent: OtherBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\n';
    expect(allowed(text, '/')).toBe(true);
    expect(allowed(text, '/private/a')).toBe(false);
  });

  it('joins groups that repeat the same name', () => {
    const text = 'User-agent: *\nDisallow: /a\n\nUser-agent: *\nDisallow: /b\n';
    expect(allowed(text, '/a')).toBe(false);
    expect(allowed(text, '/b')).toBe(false);
  });

  it('prefers the rules for its own name over those for *', () => {
    const text = 'User-agent: *\nDisallow: /all\n\nUser-agent: seomcp\nDisallow: /own\n';
    expect(allowed(text, '/own')).toBe(false);
    expect(allowed(text, '/all')).toBe(true);
  });

  it('allows everything when there are no rules', () => {
    expect(allowed('', '/any')).toBe(true);
    expect(allowed('User-agent: *\nDisallow:\n', '/any')).toBe(true);
  });
});

describe('robots.txt paths', () => {
  const closes = (rule: string, path: string) => !allowed(`User-agent: *\n${rule}\n`, path);

  it('lets the longest rule win, and Allow on a tie', () => {
    expect(closes('Disallow: /docs/\nAllow: /docs/open', '/docs/open')).toBe(false);
    expect(closes('Disallow: /docs/\nAllow: /docs/open', '/docs/shut')).toBe(true);
    expect(closes('Allow: /page\nDisallow: /page', '/page')).toBe(false);
  });

  it('understands * and $', () => {
    expect(closes('Disallow: /*/secret', '/a/secret')).toBe(true);
    expect(closes('Disallow: /*.php$', '/x.php')).toBe(true);
    expect(closes('Disallow: /*.php$', '/x.php?a=1')).toBe(false);
    expect(closes('Disallow: /exact$', '/exact')).toBe(true);
    expect(closes('Disallow: /exact$', '/exact/more')).toBe(false);
    expect(closes('Disallow: /ab*b$', '/ab')).toBe(false);
  });

  it('matches query strings', () => {
    expect(closes('Disallow: /search?q=', '/search?q=seo')).toBe(true);
    expect(closes('Disallow: /search?q=', '/search')).toBe(false);
  });

  it('ignores comments and Windows line endings', () => {
    expect(closes('Disallow: /private/ # keep out\r', '/private/a')).toBe(true);
  });
});

it('collects sitemaps without ending a group', () => {
  const parsed = parseRobotsTxt('Sitemap: https://example.com/a.xml\nUser-agent: *\nSitemap: https://example.com/b.xml\nDisallow: /x\n');
  expect(parsed.sitemapUrls).toEqual(['https://example.com/a.xml', 'https://example.com/b.xml']);
  expect(parsed.rules).toEqual([{ userAgent: '*', disallow: ['/x'], allow: [] }]);
});
