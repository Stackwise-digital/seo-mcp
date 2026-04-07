import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type { LinkInfo, ImageInfo, StructuredDataInfo } from '../types/index.js';
import { resolveUrl, isSameDomain, getDomain } from '../utils/url.js';

export interface ParseResult {
  $: CheerioAPI;
  title: string | null;
  metaDescription: string | null;
  h1: string | null;
  wordCount: number;
  links: LinkInfo[];
  images: ImageInfo[];
  structuredData: StructuredDataInfo[];
}

export class Parser {
  parse(html: string, baseUrl: string): ParseResult {
    const $ = cheerio.load(html);
    const domain = getDomain(baseUrl);

    const title = $('title').first().text().trim() || null;
    const metaDescription = $('meta[name="description"]').attr('content')?.trim() || null;
    const h1 = $('h1').first().text().trim() || null;

    // Word count: strip tags, get visible text
    const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
    const wordCount = bodyText ? bodyText.split(/\s+/).length : 0;

    // Links
    const links: LinkInfo[] = [];
    $('a[href]').each((_, el) => {
      const href = $(el).attr('href');
      if (!href) return;
      const resolved = resolveUrl(baseUrl, href);
      if (!resolved) return;
      links.push({
        href: resolved,
        text: $(el).text().trim(),
        isInternal: isSameDomain(resolved, domain),
        nofollow: ($(el).attr('rel') || '').includes('nofollow'),
      });
    });

    // Images
    const images: ImageInfo[] = [];
    $('img').each((_, el) => {
      const src = $(el).attr('src');
      if (!src) return;
      images.push({
        src: resolveUrl(baseUrl, src) || src,
        alt: $(el).attr('alt') ?? null,
        width: $(el).attr('width') ?? null,
        height: $(el).attr('height') ?? null,
      });
    });

    // Structured data (JSON-LD)
    const structuredData: StructuredDataInfo[] = [];
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const data = JSON.parse($(el).html() || '');
        const type = data['@type'] || 'Unknown';
        structuredData.push({ type, data });
      } catch {
        // Invalid JSON-LD, skip
      }
    });

    return { $, title, metaDescription, h1, wordCount, links, images, structuredData };
  }
}
