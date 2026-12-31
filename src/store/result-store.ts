import type { SiteScanResult } from '../types/index.js';

export class ResultStore {
  private sites = new Map<string, SiteScanResult>();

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
  }
}
