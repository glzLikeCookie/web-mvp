/**
 * context_builder.js
 * 将命盘（mystilight 富数据）、temp.txt 结构化快照、锚点反馈、多轮对话组装成统一上下文。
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

// ---------------------------------------------------------------------------
// mystilight 富数据格式化
// ---------------------------------------------------------------------------

/**
 * 格式化单柱详情
 */
function formatPillarDetail(name, p) {
  if (!p || !p.gan) return `${name}：待计算`;
  const parts = [`${name}：${p.gan}${p.zhi}`];
  parts.push(`天干${p.gan}(${p.wuXing || ''})`);
  parts.push(`地支${p.zhi}(${p.wuXing || ''})`);
  if (p.shiShenGan) parts.push(`十神:${p.shiShenGan}(干)/${p.shiShenZhi || ''}(支)`);
  if (p.naYin) parts.push(`纳音:${p.naYin}`);
  if (p.diShi) parts.push(`地势:${p.diShi}`);
  if (p.hideGan) parts.push(`藏干:${p.hideGan}`);
  if (p.xunKong) parts.push(`旬空:${p.xunKong}`);
  return parts.join(' | ');
}

/**
 * 格式化五行力量
 */
function formatWuXingPower(power) {
  if (!power) return '';
  const order = ['木', '火', '土', '金', '水'];
  return order.map((k) => `${k}:${power[k] != null ? power[k].toFixed(1) : '-'}`).join(' ');
}

/**
 * 格式化身强/身弱
 */
function formatShenQiang(sq) {
  if (!sq) return '';
  return `${sq.judge || ''}（得分:${sq.score != null ? sq.score : '-'}，阈值:${sq.threshold != null ? sq.threshold : '-'}）`;
}

/**
 * 格式化神煞摘要
 */
function formatShenshaBrief(shenshaSummary) {
  if (!shenshaSummary) return '';
  return shenshaSummary;
}

/**
 * 格式化大运/流年信息（来自 mystilight chart）
 */
function formatChartYun(chart = {}) {
  const lines = [];
  if (chart.currentDaYun) {
    lines.push(`当前大运：${chart.currentDaYun}`);
    if (chart.yun) {
      const y = chart.yun;
      if (y.startYear) {
        lines.push(`起运：${y.startYear}年${y.startMonth}月${y.startDay}日（${y.forward ? '顺排' : '逆排'}）`);
      }
    }
  }
  if (chart.currentLiuNian) lines.push(`当前流年：${chart.currentLiuNian}`);
  if (chart.currentLiuYue) lines.push(`当前流月：${chart.currentLiuYue}`);
  if (chart.currentXiaoYun) lines.push(`小运：${chart.currentXiaoYun}`);
  return lines.join('；');
}

/**
 * 格式化月令分析
 */
function formatYueLing(yueLing) {
  if (!yueLing) return '';
  // yueLing may be an object with various fields, serialize conservatively
  try {
    return typeof yueLing === 'string' ? yueLing : JSON.stringify(yueLing);
  } catch (e) {
    return '';
  }
}

// ---------------------------------------------------------------------------
// 主上下文组装
// ---------------------------------------------------------------------------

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

  // 从 mystilight 富数据中提取关键信号
  const dominantSignals = [];
  if (chart.dayMaster) dominantSignals.push(`日主：${chart.dayMaster}(${chart.wuxing || ''})`);
  if (chart.shengxiao) dominantSignals.push(`生肖：${chart.shengxiao}`);

  // 身强/身弱
  const shenQiangText = formatShenQiang(chart.shenQiang);
  if (shenQiangText) dominantSignals.push(shenQiangText);

  // 大运流年优先使用 mystilight chart 的数据
  const chartYunText = formatChartYun(chart);
  if (chartYunText) dominantSignals.push(chartYunText);

  // temp 中的窗口信息作为补充
  if (temp.currentLuck && !chart.currentDaYun) dominantSignals.push(`当前大运(temp)：${temp.currentLuck}`);
  if (temp.currentYear && !chart.currentLiuNian) dominantSignals.push(`当前流年(temp)：${temp.currentYear}`);
  if (temp.selection.pillar) dominantSignals.push(`当前落点：${temp.selection.pillar}`);

  // 喜用神
  if (chart.xiYongShen && chart.xiYongShen.length > 0) {
    dominantSignals.push(`喜用神参考：${chart.xiYongShen.slice(0, 3).join('、')}`);
  }

  const confirmedAnchors = anchors
    .filter((item) => item.status && item.status !== '未标注')
    .map((item) => `${item.title}（${item.timeWindow || '时间未标注'}）=> ${item.status}${item.evidence ? `；证据:${item.evidence}` : ''}`);

  const pendingAnchors = anchors
    .filter((item) => !item.status || item.status === '未标注')
    .map((item) => `${item.title}（${item.timeWindow || '时间未标注'}）${item.summary ? `；${item.summary}` : ''}`);

  const sections = [
    '【命主基础信息】',
    `出生日期：${baziData.birthDate || temp.input.birthDate || '未提供'}`,
    `出生时辰：${baziData.birthHour !== undefined && baziData.birthHour !== null && baziData.birthHour !== '' ? `${baziData.birthHour}时` : (temp.input.birthTime || '未提供')}`,
    `性别：${baziData.gender === 'female' ? '女' : (baziData.gender === 'male' ? '男' : (temp.input.gender === 'female' ? '女' : '男'))}`,
    '',
    '【四柱命盘】',
    `四柱：${pillarsText}`,
  ];

  // 详细四柱（来自 mystilight）
  const pillarsDetail = chart.pillars;
  if (pillarsDetail) {
    sections.push(formatPillarDetail('年柱', pillarsDetail.year));
    sections.push(formatPillarDetail('月柱', pillarsDetail.month));
    sections.push(formatPillarDetail('日柱', pillarsDetail.day));
    sections.push(formatPillarDetail('时柱', pillarsDetail.hour));
  } else {
    sections.push(`年柱：${yearPillar || '待计算'}`);
    sections.push(`月柱：${monthPillar || '待计算'}`);
    sections.push(`日柱：${dayPillar || '待计算'}`);
    sections.push(`时柱：${hourPillar || '待计算'}`);
  }
  sections.push(`日主：${chart.dayMaster || (dayPillar ? dayPillar.charAt(0) : (temp.raw.chart && temp.raw.chart.day_master) || '待计算')}`);

  // 命宫/身宫/胎元
  if (chart.mingGong || chart.shenGong || chart.taiYuan) {
    const palaces = [];
    if (chart.mingGong) palaces.push(`命宫:${chart.mingGong}`);
    if (chart.shenGong) palaces.push(`身宫:${chart.shenGong}`);
    if (chart.taiYuan) palaces.push(`胎元:${chart.taiYuan}`);
    sections.push(`命宫身宫：${palaces.join(' ')}`);
  }

  sections.push('');

  // 五行力量
  if (chart.wuXingPower) {
    sections.push('【五行力量】');
    sections.push(formatWuXingPower(chart.wuXingPower));
    sections.push('');
  }

  // 神煞
  if (chart.shenshaSummary) {
    sections.push('【神煞】');
    sections.push(formatShenshaBrief(chart.shenshaSummary));
    sections.push('');
  }

  // 月令
  if (chart.yueLing) {
    const yl = formatYueLing(chart.yueLing);
    if (yl) {
      sections.push('【月令分析】');
      sections.push(yl);
      sections.push('');
    }
  }

  // 日时关系分析
  if (chart.rishi && chart.rishi.length > 0) {
    sections.push('【日时关系】');
    sections.push(chart.rishi.join('；'));
    sections.push('');
  }

  sections.push('【命盘摘要】');
  sections.push(dominantSignals.length ? dominantSignals.join('；') : '待补充');
  sections.push('');

  sections.push('【temp.txt 快照】');
  sections.push(buildTempSnapshot(temp.raw));
  sections.push('');

  sections.push('【事件映射】');
  sections.push(buildEventSnippet(temp.events));
  sections.push('');

  sections.push('【锚点反馈】');
  sections.push(confirmedAnchors.length ? confirmedAnchors.join('\n') : '暂无已确认锚点');
  sections.push(pendingAnchors.length ? `待验证锚点：\n${pendingAnchors.join('\n')}` : '无待验证锚点');
  sections.push('');

  sections.push('【历史对话】');
  sections.push(buildConversationSnippet(messages));
  sections.push('');

  sections.push('【当前问题】');
  sections.push(userMessage || '请先进行综合分析');
  sections.push(`问题类型：${followUp ? '追问 / 延展' : '首问 / 新主题'}`);

  return sections.join('\n');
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
