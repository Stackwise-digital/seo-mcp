import type { CheerioAPI } from 'cheerio';
import type { SeoIssue, RuleCategory, Severity, LinkInfo, ImageInfo } from './scan.js';

export interface RuleContext {
  url: string;
  statusCode: number;
  headers: Record<string, string>;
  html: string;
  $: CheerioAPI;
  responseTimeMs: number;
  pageSize: number;
  links: LinkInfo[];
  images: ImageInfo[];
}

export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  category: RuleCategory;
  severity: Severity;
  check: (context: RuleContext) => SeoIssue[];
}
