export interface FetcherOptions {
  userAgent: string;
  requestTimeoutMs: number;
}

export interface FetchResult {
  /** The address the page finally loaded from, after any redirects. */
  url: string;
  statusCode: number;
  headers: Record<string, string>;
  html: string;
  responseTimeMs: number;
  pageSize: number;
  /** Every address visited, from the requested one to the final one. */
  redirectChain: string[];
}

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];
const MAX_REDIRECTS = 20;

export class Fetcher {
  constructor(private readonly options: FetcherOptions) {}

  async fetch(url: string): Promise<FetchResult> {
    const start = performance.now();

    try {
      const { response, redirectChain } = await this.followRedirects(url);
      const responseTimeMs = Math.round(performance.now() - start);
      const html = await response.text();

      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });

      return {
        url: redirectChain[redirectChain.length - 1],
        statusCode: response.status,
        headers,
        html,
        responseTimeMs,
        pageSize: new TextEncoder().encode(html).length,
        redirectChain,
      };
    } catch (err) {
      throw new Error(describeFetchError(err), { cause: err });
    }
  }

  // fetch() can follow redirects itself, but it doesn't say how many there were.
  private async followRedirects(url: string): Promise<{ response: Response; redirectChain: string[] }> {
    const signal = AbortSignal.timeout(this.options.requestTimeoutMs);
    const redirectChain: string[] = [];
    let current = withoutHash(url);

    while (redirectChain.length <= MAX_REDIRECTS) {
      redirectChain.push(current);
      const response = await fetch(current, {
        headers: {
          'User-Agent': this.options.userAgent,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
        },
        redirect: 'manual',
        signal,
      });

      const location = response.headers.get('location');
      if (!location || !REDIRECT_STATUSES.includes(response.status)) {
        return { response, redirectChain };
      }
      await response.body?.cancel();
      current = withoutHash(new URL(location, current).toString());
    }

    throw new Error(`more than ${MAX_REDIRECTS} redirects`);
  }
}

function withoutHash(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  return parsed.toString();
}

// Node reports most network failures as "fetch failed" and keeps the reason in `cause`.
function describeFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause as { code?: string; message?: string } | undefined;
  const reason = cause?.code || cause?.message;
  return reason ? `${err.message} (${reason})` : err.message;
}
