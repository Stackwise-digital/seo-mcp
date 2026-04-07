export interface FirehoseTap {
  id: string;
  name: string;
  token: string | null;
  token_prefix: string;
  rules_count: number;
  last_used_at: string | null;
  created_at: string;
}

export interface FirehoseRule {
  id: string;
  value: string;
  tag: string | null;
}

export interface FirehoseCreateRuleOptions {
  value: string;
  tag?: string;
  nsfw?: boolean;
  quality?: boolean;
}

export interface FirehoseDiffChunk {
  typ: 'ins' | 'del';
  text: string;
}

export interface FirehoseDiff {
  chunks: FirehoseDiffChunk[];
}

export interface FirehoseDocument {
  url: string;
  title: string | null;
  publish_time: string | null;
  diff: FirehoseDiff | null;
  page_category: string[];
  page_types: string[];
  language: string | null;
  markdown: string;
}

export interface FirehoseUpdateEvent {
  query_id: string;
  matched_at: string;
  tap_id: string;
  document: FirehoseDocument;
}

export interface FirehoseStreamOptions {
  timeout?: number;
  since?: string;
  offset?: number;
  limit?: number;
}

export interface FirehoseStreamResult {
  events: FirehoseUpdateEvent[];
  eventCount: number;
  tapName: string;
  collectedAt: string;
}

export interface FirehoseMonitorResult {
  tap: FirehoseTap;
  rule: FirehoseRule;
  message: string;
}
