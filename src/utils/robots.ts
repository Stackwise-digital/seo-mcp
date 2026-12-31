import type { RobotsTxtResult } from '../types/index.js';

type RobotsRule = RobotsTxtResult['rules'][number];

export interface RobotsRules {
  disallow: string[];
  allow: string[];
}

export function parseRobotsTxt(text: string): Pick<RobotsTxtResult, 'rules' | 'sitemapUrls'> {
  const rules: RobotsRule[] = [];
  const sitemapUrls: string[] = [];
  let group: RobotsRule[] = [];
  let readingNames = false;

  for (const line of text.split('\n')) {
    const trimmed = line.split('#')[0].trim();
    if (!trimmed) continue;

    const [key, ...valueParts] = trimmed.split(':');
    const value = valueParts.join(':').trim();

    switch (key.toLowerCase().trim()) {
      case 'user-agent': {
        // Names listed one after another share the rules that follow them.
        if (!readingNames) group = [];
        readingNames = true;
        const rule: RobotsRule = { userAgent: value, disallow: [], allow: [] };
        group.push(rule);
        rules.push(rule);
        break;
      }
      case 'disallow':
        readingNames = false;
        if (value) group.forEach(r => r.disallow.push(value));
        break;
      case 'allow':
        readingNames = false;
        if (value) group.forEach(r => r.allow.push(value));
        break;
      case 'sitemap':
        sitemapUrls.push(value);
        break;
    }
  }

  return { rules, sitemapUrls };
}

/** The rules that apply to this scanner: those for its own name if there are any, otherwise those for "*". */
export function rulesForAgent(rules: RobotsRule[], userAgent: string): RobotsRules {
  const nameOf = (agent: string) => agent.split('/')[0].trim().toLowerCase();
  const own = rules.filter(r => nameOf(r.userAgent) === nameOf(userAgent));
  const matching = own.length > 0 ? own : rules.filter(r => r.userAgent === '*');
  return {
    disallow: matching.flatMap(r => r.disallow),
    allow: matching.flatMap(r => r.allow),
  };
}

/** `path` is the path with its query string. The longest matching rule wins, and allow wins a tie. */
export function isPathAllowed(path: string, rules: RobotsRules): boolean {
  const longestMatch = (patterns: string[]) =>
    Math.max(-1, ...patterns.filter(p => matchesPattern(path, p)).map(p => p.length));
  return longestMatch(rules.allow) >= longestMatch(rules.disallow);
}

// "*" stands for any characters, and "$" at the end pins the rule to the end of the path.
function matchesPattern(path: string, pattern: string): boolean {
  const anchored = pattern.endsWith('$');
  const [start, ...rest] = (anchored ? pattern.slice(0, -1) : pattern).split('*');
  if (!path.startsWith(start)) return false;

  let position = start.length;
  for (let i = 0; i < rest.length; i++) {
    if (anchored && i === rest.length - 1) {
      return path.endsWith(rest[i]) && path.length - rest[i].length >= position;
    }
    const found = path.indexOf(rest[i], position);
    if (found === -1) return false;
    position = found + rest[i].length;
  }
  return !anchored || position === path.length;
}
