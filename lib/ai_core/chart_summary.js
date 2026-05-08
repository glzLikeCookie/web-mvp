/**
 * chart_summary.js
 * 构建多轮问答的一致性摘要，供后续问题持续复用。
 * 集成 mystilight-8char 的富数据信号（身强、喜用神、大运等）。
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

/**
 * 从 mystilight chart 提取关键一致性信号
 */
function extractChartSignals(chart = {}) {
  const signals = [];

  // 身强/身弱
  if (chart.shenQiang && chart.shenQiang.judge) {
    signals.push(`身强/身弱：${chart.shenQiang.judge}（得分${chart.shenQiang.score}）`);
  }

  // 喜用神
  if (chart.xiYongShen && chart.xiYongShen.length > 0) {
    signals.push(`喜用神：${chart.xiYongShen.slice(0, 4).join('、')}`);
  }

  // 日时关系关键句
  if (chart.rishi && chart.rishi.length > 0) {
    signals.push(`日时：${chart.rishi.slice(0, 2).join('；')}`);
  }

  return signals;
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
  const dayMaster = chart.dayMaster || (chart.day ? chart.day.charAt(0) : '待计算');

  parts.push('命盘摘要（后续回答必须尽量保持一致）');
  parts.push(`出生：${baziData.birthDate || tempProfile.input.birthDate || '未提供'} ${baziData.birthHour !== undefined && baziData.birthHour !== null && baziData.birthHour !== '' ? `${baziData.birthHour}时` : (tempProfile.input.birthTime || '')}`.trim());
  parts.push(`四柱：${[chart.year, chart.month, chart.day, chart.hour].filter(Boolean).join(' / ') || '待计算'}`);
  parts.push(`日主：${dayMaster}（${chart.wuxing || '待补充'}）`);

  // mystilight 富数据信号
  const chartSignals = extractChartSignals(chart);
  chartSignals.forEach((s) => parts.push(s));

  // 大运/流年：优先使用 mystilight chart 数据
  const chartDaYun = chart.currentDaYun || '';
  const chartLiuNian = chart.currentLiuNian || '';
  const chartLiuYue = chart.currentLiuYue || '';

  if (chartDaYun) {
    parts.push(`当前大运：${chartDaYun}`);
  } else if (tempProfile.currentLuck) {
    parts.push(`当前大运(temp)：${tempProfile.currentLuck}`);
  }
  if (chartLiuNian) {
    parts.push(`当前流年：${chartLiuNian}`);
  } else if (tempProfile.currentYear) {
    parts.push(`当前流年(temp)：${tempProfile.currentYear}`);
  }
  if (chartLiuYue) {
    parts.push(`当前流月：${chartLiuYue}`);
  } else if (tempProfile.currentMonth) {
    parts.push(`参考流月：${tempProfile.currentMonth}`);
  }

  if (tempProfile.windowLabel || tempProfile.windowValue) {
    parts.push(`校验窗口：${tempProfile.windowLabel || tempProfile.windowValue}`);
  }
  if (tempProfile.selection.pillar) {
    parts.push(`当前落点：${tempProfile.selection.pillar}`);
  }

  // 神煞关键信号（取日柱）
  if (chart.shensha && chart.shensha.ri && typeof chart.shensha.ri === 'object') {
    const riShensha = Object.values(chart.shensha.ri).filter(Boolean);
    if (riShensha.length > 0) {
      parts.push(`日柱神煞：${riShensha.slice(0, 6).join('、')}`);
    }
  }

  parts.push(`锚点反馈：${buildAnchorSummary(temp, anchorFeedback)}`);
  parts.push(`最近主题：${summarizeRecentTopics(messages)}`);
  if (previousSummary) parts.push(`上一轮摘要：${previousSummary}`);

  return parts.join('\n- ').replace('命盘摘要（后续回答必须尽量保持一致）\n- ', '命盘摘要（后续回答必须尽量保持一致）\n- ');
}

module.exports = {
  CHART_SUMMARY_VERSION,
  buildChartSummary,
};
