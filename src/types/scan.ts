export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type RuleCategory = 'meta' | 'content' | 'technical' | 'performance';

export interface SeoIssue {
  ruleId: string;
  category: RuleCategory;
  severity: Severity;
  message: string;
  details: string;
  element?: string;
  expected?: string;
  actual?: string;
}

export interface LinkInfo {
  href: string;
  text: string;
  isInternal: boolean;
  statusCode?: number;
  nofollow: boolean;
}

export interface ImageInfo {
  src: string;
  alt: string | null;
  width: string | null;
  height: string | null;
}

export interface StructuredDataInfo {
  type: string;
  data: Record<string, unknown>;
}

export interface PageScanResult {
  url: string;
  statusCode: number;
  responseTimeMs: number;
  title: string | null;
  metaDescription: string | null;
  h1: string | null;
  wordCount: number;
  issues: SeoIssue[];
  links: LinkInfo[];
  images: ImageInfo[];
  structuredData: StructuredDataInfo[];
  headers: Record<string, string>;
  pageSize: number;
  scannedAt: string;
}

export interface DuplicateContentGroup {
  hash: string;
  urls: string[];
}

export interface RobotsTxtResult {
  exists: boolean;
  url: string;
  rules: Array<{ userAgent: string; disallow: string[]; allow: string[] }>;
  sitemapUrls: string[];
}

export interface SitemapResult {
  exists: boolean;
  url: string;
  urlCount: number;
  urls: string[];
}

export interface SiteScanResult {
  domain: string;
  startUrl: string;
  pagesScanned: number;
  totalIssues: number;
  issuesBySeverity: Record<Severity, number>;
  issuesByCategory: Record<RuleCategory, number>;
  pages: PageScanResult[];
  duplicateContent: DuplicateContentGroup[];
  robotsTxt: RobotsTxtResult | null;
  sitemap: SitemapResult | null;
  scanDurationMs: number;
  scannedAt: string;
}

export interface SiteOverview {
  domain: string;
  totalPages: number;
  totalIssues: number;
  score: number;
  issuesBySeverity: Record<Severity, number>;
  issuesByCategory: Record<RuleCategory, number>;
  topIssues: Array<{
    ruleId: string;
    message: string;
    severity: Severity;
    affectedPages: number;
  }>;
  pages: Array<{
    url: string;
    issueCount: number;
    score: number;
  }>;
}
