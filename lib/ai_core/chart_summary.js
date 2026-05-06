/**
 * chart_summary.js
 * 构建多轮问答的一致性摘要，供后续问题持续复用。
 */

const { buildTempProfile, normalizeAnchors, safeJsonParse } = require('./context_builder');
const { AI_VERSIONS } = require('./versions');
const CHART_SUMMARY_VERSION = AI_VERSIONS.chartSummaryVersion;

function summarizeRecentTopics(messages = []) {
  if (!Array.isArray(messages) || messages.length === 0) return '暂无历史主题';
  const userTopics = messages
    .filter((item) => item.role === 'user' && item.content)
    .slice(-3)
    .map((item) => String(item.content).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return userTopics.length ? userTopics.join(' | ') : '暂无历史主题';
}

function buildAnchorSummary(tempData = {}, anchorFeedback = []) {
  const anchors = normalizeAnchors(tempData, anchorFeedback);
  const confirmed = anchors.filter((item) => item.status === '符合');
  const partial = anchors.filter((item) => item.status === '部分符合');
  const rejected = anchors.filter((item) => item.status === '不符合');

  const lines = [];
  lines.push(`符合：${confirmed.length}条`);
  lines.push(`部分符合：${partial.length}条`);
  lines.push(`不符合：${rejected.length}条`);

  const details = [];
  confirmed.slice(0, 3).forEach((item) => details.push(`确认:${item.title}`));
  partial.slice(0, 3).forEach((item) => details.push(`部分:${item.title}`));
  rejected.slice(0, 3).forEach((item) => details.push(`修正:${item.title}`));

  return `${lines.join('；')}${details.length ? `；${details.join('；')}` : ''}`;
}

function buildChartSummary({
  baziData = {},
  chart = {},
  tempData = {},
  anchorFeedback = [],
  messages = [],
  previousSummary = '',
}) {
  const temp = safeJsonParse(tempData, {});
  const tempProfile = buildTempProfile(temp);
  const parts = [];
  const dayMaster = chart.day ? chart.day.charAt(0) : '待计算';

  parts.push('命盘摘要（后续回答必须尽量保持一致）');
  parts.push(`出生：${baziData.birthDate || tempProfile.input.birthDate || '未提供'} ${baziData.birthHour !== undefined && baziData.birthHour !== null && baziData.birthHour !== '' ? `${baziData.birthHour}时` : (tempProfile.input.birthTime || '')}`.trim());
  parts.push(`四柱：${[chart.year, chart.month, chart.day, chart.hour].filter(Boolean).join(' / ') || '待计算'}`);
  parts.push(`日主：${dayMaster}`);
  parts.push(`五行落点：${chart.wuxing || '待补充'}`);
  parts.push(`十神倾向：${chart.shishen || '待补充'}`);
  if (tempProfile.currentLuck) parts.push(`当前大运：${tempProfile.currentLuck}`);
  if (tempProfile.currentYear) parts.push(`当前流年：${tempProfile.currentYear}`);
  if (tempProfile.currentMonth) parts.push(`参考流月：${tempProfile.currentMonth}`);
  if (tempProfile.windowLabel || tempProfile.windowValue) parts.push(`校验窗口：${tempProfile.windowLabel || tempProfile.windowValue}`);
  if (tempProfile.selection.pillar) parts.push(`当前落点：${tempProfile.selection.pillar}`);
  parts.push(`锚点反馈：${buildAnchorSummary(temp, anchorFeedback)}`);
  parts.push(`最近主题：${summarizeRecentTopics(messages)}`);
  if (previousSummary) parts.push(`上一轮摘要：${previousSummary}`);

  return parts.join('\n- ').replace('命盘摘要（后续回答必须尽量保持一致）\n- ', '命盘摘要（后续回答必须尽量保持一致）\n- ');
}

module.exports = {
  CHART_SUMMARY_VERSION,
  buildChartSummary,
};
