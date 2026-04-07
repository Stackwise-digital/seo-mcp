import type { PageScanResult, SiteScanResult } from '../types/index.js';

export class ResultStore {
  private sites = new Map<string, SiteScanResult>();
  private pages = new Map<string, PageScanResult>();

  storePage(result: PageScanResult): void {
    this.pages.set(result.url, result);
  }

  getPage(url: string): PageScanResult | undefined {
    return this.pages.get(url);
  }

  storeSite(result: SiteScanResult): void {
    this.sites.set(result.domain, result);
  }

  getSite(domain: string): SiteScanResult | undefined {
    return this.sites.get(domain);
  }

  getAllSites(): SiteScanResult[] {
    return Array.from(this.sites.values());
  }

  clear(): void {
    this.sites.clear();
    this.pages.clear();
  }
}
