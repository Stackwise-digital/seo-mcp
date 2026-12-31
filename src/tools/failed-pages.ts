import type { FailedPage } from '../types/index.js';

/** The warning that opens a report when pages could not be read. Empty when all of them were. */
export function formatFailedPages(failedPages: FailedPage[], pagesRead: number): string {
  if (failedPages.length === 0) {
    return pagesRead > 0
      ? ''
      : '**WARNING: No page was read, so this report says nothing about the site.** ' +
        'The start URL is closed by robots.txt or is not a web page.\n\n';
  }

  let output = pagesRead > 0
    ? `**WARNING: ${failedPages.length} page${failedPages.length > 1 ? 's' : ''} could not be read.** ` +
      'The results below leave them out:\n'
    : '**WARNING: No page could be read, so this report says nothing about the site.** It may be down:\n';
  for (const page of failedPages.slice(0, 20)) {
    output += `- ${page.url}: ${page.error}\n`;
  }
  if (failedPages.length > 20) {
    output += `- ... and ${failedPages.length - 20} more\n`;
  }
  return output + '\n';
}
