/**
 * context_builder.js
 * 将命盘、temp.txt 结构化快照、锚点反馈、多轮对话组装成统一上下文。
 */

function safeJsonParse(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value);
  } catch (e) {
    return fallback;
  }
}

function normalizePillars(pillars = []) {
  if (!Array.isArray(pillars)) return [];
  return pillars
    .map((item, index) => {
      if (!item) return null;
      if (typeof item === 'string') {
        return { label: `柱${index + 1}`, value: item };
      }
      return {
        label: item.label || `柱${index + 1}`,
        value: item.value || item.pillar || '',
      };
    })
    .filter((item) => item && item.value);
}

function summarizeEvidences(evidence) {
  if (!Array.isArray(evidence) || evidence.length === 0) return '';
  return evidence.map((item) => String(item).trim()).filter(Boolean).join('、');
}

function normalizeSelection(temp = {}) {
  const selection = safeJsonParse(temp.selection, {});
  const label = selection.label || temp.windowLabel || temp.windowValue || '';
  const pillar = selection.pillar || '';
  const mode = selection.mode || temp.windowType || '';

  return {
    mode,
    label,
    pillar,
    text: [mode ? `模式:${mode}` : '', label ? `窗口:${label}` : '', pillar ? `落点:${pillar}` : '']
      .filter(Boolean)
      .join('；'),
  };
}

function normalizeLuck(temp = {}) {
  const luck = safeJsonParse(temp.chart && temp.chart.luck, {});
  const selection = normalizeSelection(temp);
  const cycles = Array.isArray(luck.cycles) ? luck.cycles : [];

  const currentLuck = temp.currentLuck
    || (selection.mode === 'luck' && selection.pillar)
    || findLuckBySelection(selection, cycles)
    || '';
  const currentYear = temp.currentYear || (selection.mode === 'year' ? selection.label : '');
  const currentMonth = temp.currentMonth || resolveMonthFromFlow(temp.chart && temp.chart.month_flow, selection);

  return {
    currentLuck,
    currentYear,
    currentMonth,
    startText: luck.startText || '',
    startDate: luck.startDate || '',
    direction: luck.direction || '',
    cycles,
  };
}

function findLuckBySelection(selection, cycles) {
  if (!selection.label || !Array.isArray(cycles)) return '';
  const year = Number(selection.label);
  if (!year) return '';
  const match = cycles.find((item) => year >= Number(item.startYear) && year <= Number(item.startYear) + 9);
  return match ? match.pillar || '' : '';
}

function resolveMonthFromFlow(monthFlow, selection) {
  if (!Array.isArray(monthFlow) || monthFlow.length === 0) return '';
  if (selection.mode === 'year') {
    return monthFlow
      .slice(0, 4)
      .map((item) => `${item.label}:${item.pillar}`)
      .join('、');
  }
  return '';
}

function normalizeEvents(temp = {}) {
  const raw = []
    .concat(temp.events || [])
    .concat(temp.future || [])
    .concat(temp.futureSignals || []);

  return raw
    .map((item, index) => {
      if (!item) return null;
      return {
        key: item.key || item.id || `event_${index}`,
        title: item.title || item.label || `事件${index + 1}`,
        summary: item.summary || item.content || '',
        score: item.score || '',
        confidence: item.confidence || '',
        evidence: summarizeEvidences(item.evidence),
        window: item.window || item.timeWindow || item.period || '',
        category: item.category || '',
      };
    })
    .filter(Boolean);
}

function normalizeAnchors(tempData = {}, anchorFeedback = []) {
  const temp = safeJsonParse(tempData, {});
  const explicit = Array.isArray(anchorFeedback) ? anchorFeedback : [];
  const eventBackfill = normalizeEvents(temp);
  const rawAnchors = []
    .concat(temp.anchors || [])
    .concat(temp.pastAnchors || [])
    .concat(temp.anchorEvents || []);

  const byKey = new Map();
  rawAnchors.forEach((item, index) => {
    if (!item) return;
    const key = item.id || item.key || item.title || `anchor_${index}`;
    byKey.set(key, {
      id: key,
      title: item.title || item.label || `锚点${index + 1}`,
      status: item.status || item.feedback || '未标注',
      timeWindow: item.timeWindow || item.window || item.period || '',
      category: item.category || '',
      confidence: item.confidence || '',
      reason: item.reason || item.basis || item.evidence || item.summary || '',
      summary: item.summary || '',
      evidence: summarizeEvidences(item.evidence),
    });
  });

  explicit.forEach((item, index) => {
    if (!item) return;
    const key = item.id || item.key || item.title || `anchor_${index}`;
    const prev = byKey.get(key) || {
      id: key,
      title: item.title || item.label || `锚点${index + 1}`,
      status: '未标注',
      timeWindow: item.timeWindow || item.window || '',
      category: item.category || '',
      confidence: item.confidence || '',
      reason: item.reason || item.basis || '',
      summary: '',
      evidence: '',
    };
    byKey.set(key, {
      ...prev,
      ...item,
      title: item.title || prev.title,
      status: item.status || item.feedback || prev.status || '未标注',
      timeWindow: item.timeWindow || item.window || prev.timeWindow,
      reason: item.reason || item.basis || prev.reason,
      evidence: summarizeEvidences(item.evidence) || prev.evidence,
    });
  });

  eventBackfill.forEach((item) => {
    if (!item || byKey.has(item.key)) return;
    byKey.set(item.key, {
      id: item.key,
      title: item.title,
      status: '未标注',
      timeWindow: item.window,
      category: item.category,
      confidence: item.confidence,
      reason: item.summary,
      summary: item.summary,
      evidence: item.evidence,
    });
  });

  return Array.from(byKey.values());
}

function buildConversationSnippet(messages = [], limit = 6) {
  if (!Array.isArray(messages) || messages.length === 0) return '无历史对话';
  return messages.slice(-limit).map((msg) => {
    const role = msg.role === 'assistant' ? '命理师' : '用户';
    return `${role}：${String(msg.content || '').trim()}`;
  }).join('\n');
}

function isFollowUpQuestion(userMessage = '', messages = []) {
  const text = String(userMessage || '').trim();
  if (!text) return false;
  if (!Array.isArray(messages) || messages.length === 0) return false;

  const shortFollowUp = text.length <= 18;
  const keywords = [
    '那',
    '那我',
    '那如果',
    '所以',
    '然后',
    '继续',
    '展开',
    '细说',
    '详细',
    '具体',
    '为什么',
    '怎么做',
    '怎么办',
    '什么意思',
    '再说',
    '接着',
    '补充',
    '追问',
  ];

  return shortFollowUp || keywords.some((keyword) => text.includes(keyword));
}

function buildTempProfile(tempData = {}) {
  const temp = safeJsonParse(tempData, {});
  const selection = normalizeSelection(temp);
  const luck = normalizeLuck(temp);
  const pillars = normalizePillars(temp.chart && temp.chart.pillars);
  const events = normalizeEvents(temp);
  const anchors = normalizeAnchors(temp, []);
  const input = safeJsonParse(temp.input, {});

  return {
    raw: temp,
    input,
    selection,
    luck,
    pillars,
    events,
    anchors,
    currentLuck: luck.currentLuck,
    currentYear: luck.currentYear,
    currentMonth: luck.currentMonth,
    windowType: selection.mode || temp.windowType || '',
    windowLabel: selection.label || temp.windowLabel || '',
    windowValue: selection.label || temp.windowValue || '',
    notes: temp.notes || '',
    stage: temp.stage || '',
  };
}

function buildTempSnapshot(tempData = {}) {
  const temp = buildTempProfile(tempData);
  const lines = [];
  if (temp.stage) lines.push(`阶段：${temp.stage}`);
  if (temp.selection.text) lines.push(`选择窗口：${temp.selection.text}`);
  if (temp.currentLuck) lines.push(`当前大运：${temp.currentLuck}`);
  if (temp.currentYear) lines.push(`当前流年：${temp.currentYear}`);
  if (temp.currentMonth) lines.push(`参考流月：${temp.currentMonth}`);
  if (temp.input.calendarType) lines.push(`历法：${temp.input.calendarType === 'lunar' ? '农历' : '公历'}`);
  if (temp.input.birthTime) lines.push(`原始出生时刻：${temp.input.birthTime}`);
  if (temp.notes) lines.push(`备注：${temp.notes}`);
  return lines.length ? lines.join('；') : '无 temp 快照';
}

function buildEventSnippet(events = [], limit = 5) {
  if (!Array.isArray(events) || events.length === 0) return '无事件映射';
  return events.slice(0, limit).map((item) => {
    const parts = [
      item.title,
      item.window ? `窗口:${item.window}` : '',
      item.category ? `分类:${item.category}` : '',
      item.summary ? `摘要:${item.summary}` : '',
      item.evidence ? `证据:${item.evidence}` : '',
    ].filter(Boolean);
    return parts.join('；');
  }).join('\n');
}

function pickTempPillar(pillars, label) {
  const match = Array.isArray(pillars) ? pillars.find((item) => item.label === label) : null;
  return match ? match.value : '';
}

function buildChartContext({
  baziData = {},
  chart = {},
  tempData = {},
  anchorFeedback = [],
  messages = [],
  userMessage = '',
}) {
  const temp = buildTempProfile(tempData);
  const anchors = normalizeAnchors(temp.raw, anchorFeedback);
  const followUp = isFollowUpQuestion(userMessage, messages);

  const yearPillar = chart.year || pickTempPillar(temp.pillars, '年柱');
  const monthPillar = chart.month || pickTempPillar(temp.pillars, '月柱');
  const dayPillar = chart.day || pickTempPillar(temp.pillars, '日柱');
  const hourPillar = chart.hour || pickTempPillar(temp.pillars, '时柱');
  const pillarsText = yearPillar && monthPillar && dayPillar && hourPillar
    ? `${yearPillar}年 ${monthPillar}月 ${dayPillar}日 ${hourPillar}时`
    : '待计算';

  const dominantSignals = [];
  if (chart.wuxing) dominantSignals.push(`日主五行：${chart.wuxing}`);
  if (chart.shishen) dominantSignals.push(`日主十神倾向：${chart.shishen}`);
  if (chart.shengxiao) dominantSignals.push(`生肖：${chart.shengxiao}`);
  if (temp.currentLuck) dominantSignals.push(`当前大运：${temp.currentLuck}`);
  if (temp.currentYear) dominantSignals.push(`当前流年：${temp.currentYear}`);
  if (temp.selection.pillar) dominantSignals.push(`当前落点：${temp.selection.pillar}`);

  const confirmedAnchors = anchors
    .filter((item) => item.status && item.status !== '未标注')
    .map((item) => `${item.title}（${item.timeWindow || '时间未标注'}）=> ${item.status}${item.evidence ? `；证据:${item.evidence}` : ''}`);

  const pendingAnchors = anchors
    .filter((item) => !item.status || item.status === '未标注')
    .map((item) => `${item.title}（${item.timeWindow || '时间未标注'}）${item.summary ? `；${item.summary}` : ''}`);

  return [
    '【命主基础信息】',
    `出生日期：${baziData.birthDate || temp.input.birthDate || '未提供'}`,
    `出生时辰：${baziData.birthHour !== undefined && baziData.birthHour !== null && baziData.birthHour !== '' ? `${baziData.birthHour}时` : (temp.input.birthTime || '未提供')}`,
    `性别：${baziData.gender === 'female' ? '女' : (baziData.gender === 'male' ? '男' : (temp.input.gender === 'female' ? '女' : '男'))}`,
    '',
    '【四柱命盘】',
    `四柱：${pillarsText}`,
    `年柱：${yearPillar || '待计算'}`,
    `月柱：${monthPillar || '待计算'}`,
    `日柱：${dayPillar || '待计算'}`,
    `时柱：${hourPillar || '待计算'}`,
    `日主：${dayPillar ? dayPillar.charAt(0) : (temp.raw.chart && temp.raw.chart.day_master) || '待计算'}`,
    `命盘摘要：${dominantSignals.length ? dominantSignals.join('；') : '待补充'}`,
    '',
    '【temp.txt 快照】',
    buildTempSnapshot(temp.raw),
    '',
    '【事件映射】',
    buildEventSnippet(temp.events),
    '',
    '【锚点反馈】',
    confirmedAnchors.length ? confirmedAnchors.join('\n') : '暂无已确认锚点',
    pendingAnchors.length ? `待验证锚点：\n${pendingAnchors.join('\n')}` : '无待验证锚点',
    '',
    '【历史对话】',
    buildConversationSnippet(messages),
    '',
    '【当前问题】',
    userMessage || '请先进行综合分析',
    `问题类型：${followUp ? '追问 / 延展' : '首问 / 新主题'}`,
  ].join('\n');
}

module.exports = {
  buildChartContext,
  buildTempProfile,
  buildTempSnapshot,
  isFollowUpQuestion,
  normalizeAnchors,
  normalizeEvents,
  safeJsonParse,
};
