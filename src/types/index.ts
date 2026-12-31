export type {
  Severity,
  RuleCategory,
  SeoIssue,
  LinkInfo,
  ImageInfo,
  StructuredDataInfo,
  PageScanResult,
  FailedPage,
  DuplicateContentGroup,
  RobotsTxtResult,
  SitemapResult,
  SiteScanResult,
  SiteOverview,
} from './scan.js';

export type {
  RuleContext,
  RuleDefinition,
} from './rules.js';

export type {
  FirehoseTap,
  FirehoseRule,
  FirehoseCreateRuleOptions,
  FirehoseDiffChunk,
  FirehoseDiff,
  FirehoseDocument,
  FirehoseUpdateEvent,
  FirehoseStreamOptions,
  FirehoseStreamResult,
  FirehoseMonitorResult,
} from './firehose.js';
