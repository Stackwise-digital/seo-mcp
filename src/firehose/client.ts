import type {
  FirehoseTap,
  FirehoseRule,
  FirehoseCreateRuleOptions,
  FirehoseUpdateEvent,
  FirehoseStreamOptions,
} from '../types/index.js';
import { logger } from '../utils/logger.js';

export class FirehoseApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly responseBody: string,
    public readonly path: string,
  ) {
    super(`Firehose API error ${statusCode} on ${path}: ${responseBody}`);
    this.name = 'FirehoseApiError';
  }
}

export class FirehoseClient {
  private managementKey: string | null;
  private readonly baseUrl = 'https://api.firehose.com';

  constructor(managementKey?: string) {
    this.managementKey = managementKey ?? null;
  }

  private requireManagementKey(): string {
    if (!this.managementKey) {
      throw new Error(
        'FIREHOSE_MANAGEMENT_KEY environment variable is required for Firehose monitoring. ' +
        'Set it in your MCP server config or .env file.'
      );
    }
    return this.managementKey;
  }

  private async request<T>(
    token: string,
    method: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${token}`,
    };
    if (body) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new FirehoseApiError(response.status, text, path);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  // --- Tap management (management key) ---

  async listTaps(): Promise<FirehoseTap[]> {
    const key = this.requireManagementKey();
    const result = await this.request<{ data: FirehoseTap[] }>(key, 'GET', '/v1/taps');
    return result.data;
  }

  async createTap(name: string): Promise<FirehoseTap> {
    const key = this.requireManagementKey();
    const result = await this.request<{ data: FirehoseTap }>(key, 'POST', '/v1/taps', { name });
    return result.data;
  }

  async getTap(id: string): Promise<FirehoseTap> {
    const key = this.requireManagementKey();
    const result = await this.request<{ data: FirehoseTap }>(key, 'GET', `/v1/taps/${id}`);
    return result.data;
  }

  async updateTap(id: string, name: string): Promise<FirehoseTap> {
    const key = this.requireManagementKey();
    const result = await this.request<{ data: FirehoseTap }>(key, 'PUT', `/v1/taps/${id}`, { name });
    return result.data;
  }

  async deleteTap(id: string): Promise<void> {
    const key = this.requireManagementKey();
    await this.request<void>(key, 'DELETE', `/v1/taps/${id}`);
  }

  // --- Rule management (tap token) ---

  async listRules(tapToken: string): Promise<FirehoseRule[]> {
    const result = await this.request<{ data: FirehoseRule[] }>(tapToken, 'GET', '/v1/rules');
    return result.data;
  }

  async createRule(tapToken: string, options: FirehoseCreateRuleOptions): Promise<FirehoseRule> {
    const body: Record<string, unknown> = { value: options.value };
    if (options.tag !== undefined) body.tag = options.tag;
    if (options.nsfw !== undefined) body.nsfw = options.nsfw;
    if (options.quality !== undefined) body.quality = options.quality;

    const result = await this.request<{ data: FirehoseRule }>(tapToken, 'POST', '/v1/rules', body);
    return result.data;
  }

  async getRule(tapToken: string, ruleId: string): Promise<FirehoseRule> {
    const result = await this.request<{ data: FirehoseRule }>(tapToken, 'GET', `/v1/rules/${ruleId}`);
    return result.data;
  }

  async updateRule(tapToken: string, ruleId: string, value: string): Promise<FirehoseRule> {
    const result = await this.request<{ data: FirehoseRule }>(tapToken, 'PUT', `/v1/rules/${ruleId}`, { value });
    return result.data;
  }

  async deleteRule(tapToken: string, ruleId: string): Promise<void> {
    await this.request<void>(tapToken, 'DELETE', `/v1/rules/${ruleId}`);
  }

  // --- Stream consumption (tap token) ---

  async consumeStream(tapToken: string, options: FirehoseStreamOptions): Promise<FirehoseUpdateEvent[]> {
    const params = new URLSearchParams();
    const timeout = options.timeout ?? 30;
    params.set('timeout', String(timeout));
    if (options.since) params.set('since', options.since);
    if (options.offset !== undefined) params.set('offset', String(options.offset));
    if (options.limit !== undefined) params.set('limit', String(options.limit));

    const url = `${this.baseUrl}/v1/stream?${params.toString()}`;

    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${tapToken}` },
      signal: AbortSignal.timeout((timeout + 10) * 1000),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new FirehoseApiError(response.status, text, '/v1/stream');
    }

    if (!response.body) {
      return [];
    }

    return this.parseSSEStream(response.body, options.limit);
  }

  private async parseSSEStream(
    body: ReadableStream<Uint8Array>,
    limit?: number,
  ): Promise<FirehoseUpdateEvent[]> {
    const events: FirehoseUpdateEvent[] = [];
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = '';
    let currentData = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            currentEvent = line.slice(7).trim();
          } else if (line.startsWith('data: ')) {
            currentData = line.slice(6);
          } else if (line === '') {
            // Empty line = end of SSE frame
            if (currentEvent === 'update' && currentData) {
              try {
                const parsed = JSON.parse(currentData) as FirehoseUpdateEvent;
                events.push(parsed);
                if (limit !== undefined && events.length >= limit) {
                  reader.cancel();
                  return events;
                }
              } catch (err) {
                logger.debug('Failed to parse SSE event data:', err);
              }
            } else if (currentEvent === 'end' || currentEvent === 'error') {
              reader.cancel();
              return events;
            }
            currentEvent = '';
            currentData = '';
          }
        }
      }
    } catch (err) {
      // AbortSignal.timeout() raises a TimeoutError, which is expected here
      const error = err as Error;
      if (error.name !== 'AbortError' && error.name !== 'TimeoutError') {
        throw err;
      }
    }

    return events;
  }
}
