import type { RuleDefinition, RuleContext, SeoIssue } from '../types/index.js';
import { metaRules } from './meta.js';
import { contentRules } from './content.js';
import { technicalRules } from './technical.js';
import { performanceRules } from './performance.js';
import { logger } from '../utils/logger.js';

export class RuleEngine {
  private rules: RuleDefinition[];

  constructor() {
    this.rules = [
      ...metaRules,
      ...contentRules,
      ...technicalRules,
      ...performanceRules,
    ];
  }

  run(context: RuleContext): SeoIssue[] {
    const issues: SeoIssue[] = [];
    for (const rule of this.rules) {
      try {
        const ruleIssues = rule.check(context);
        issues.push(...ruleIssues);
      } catch (err) {
        logger.error(`Rule "${rule.id}" failed:`, err);
        issues.push({
          ruleId: rule.id,
          category: rule.category,
          severity: 'info',
          message: `Rule "${rule.name}" failed to execute`,
          details: 'Internal rule error — this issue may be a false negative.',
        });
      }
    }
    return issues;
  }

  getRules(): RuleDefinition[] {
    return [...this.rules];
  }

  getRuleCount(): number {
    return this.rules.length;
  }
}
