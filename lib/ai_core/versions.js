/**
 * versions.js
 * AI 关键参数与规则的统一版本注册中心。
 */

const AI_VERSIONS = {
  systemPromptVersion: 'sys.v2.2.0',
  sceneTemplateBundleVersion: 'scene.v2.2.0',
  consistencyRuleVersion: 'consistency.v1.2.0',
  parserVersion: 'parser.v1.1.0',
  chartSummaryVersion: 'chartsum.v2.0.0',
  safetyGuardVersion: 'safety.v1.1.0',
  contextBuilderVersion: 'context.v3.0.0',
  baziEngineVersion: 'mystilight.v1.0.1',
};

const SCENE_TEMPLATE_VERSIONS = {
  bazi: 'bazi.v2.2.0',
  bazi_career: 'career.v2.2.0',
  compatibility: 'compatibility.v2.2.0',
  fortune: 'fortune.v2.2.0',
  report_full: 'report.v2.2.0',
  anchor_verify: 'anchor.v2.2.0',
};

module.exports = {
  AI_VERSIONS,
  SCENE_TEMPLATE_VERSIONS,
};
