/**
 * response_parser.js
 * 规范模型输出，强制统一为固定结构。
 */
const { AI_VERSIONS } = require('./versions');
const PARSER_VERSION = AI_VERSIONS.parserVersion;

function cleanText(text = '') {
  return String(text || '').replace(/\r/g, '').trim();
}

function extractTaggedBlock(text, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`【${escaped}】([\\s\\S]*?)(?=\\n【|$)`, 'i');
  const match = cleanText(text).match(regex);
  return match ? match[1].trim() : '';
}

function splitParagraphs(text = '') {
  return cleanText(text)
    .split(/\n{2,}|\n-\s*|\n•\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeReply(rawText = '', fallbackScene = 'bazi') {
  const text = cleanText(rawText);
  const judgment = extractTaggedBlock(text, '判断');
  const basis = extractTaggedBlock(text, '依据');
  const trend = extractTaggedBlock(text, '趋势');
  const advice = extractTaggedBlock(text, '建议');

  let normalizedText = text;
  if (!(judgment && basis && trend && advice)) {
    const parts = splitParagraphs(text);
    normalizedText = [
      `【判断】${judgment || parts[0] || '当前命盘信息已经载入，可先从整体趋势理解。'}`,
      `【依据】${basis || parts[1] || '结合四柱、五行、十神与当前时间窗口进行综合判断。'}`,
      `【趋势】${trend || parts[2] || '未来走势更适合结合当前大运、流年与现实行动一起看。'}`,
      `【建议】${advice || parts.slice(3).join('；') || '把结论当作趋势参考，再结合现实做决定。'}`,
    ].join('\n\n');
  }

  const structured = {
    scene: fallbackScene,
    judgment: extractTaggedBlock(normalizedText, '判断') || judgment,
    basis: extractTaggedBlock(normalizedText, '依据') || basis,
    trend: extractTaggedBlock(normalizedText, '趋势') || trend,
    advice: extractTaggedBlock(normalizedText, '建议') || advice,
    text: normalizedText,
    sections: [],
  };

  if (fallbackScene === 'report_full') {
    structured.sections = [
      { icon: '💼', title: '事业运势', content: extractTaggedBlock(text, '事业') || structured.basis || '结合十神与大运，当前事业方向重在稳步推进。' },
      { icon: '💕', title: '感情姻缘', content: extractTaggedBlock(text, '感情') || structured.trend || '感情需结合关系节奏与现实互动判断。' },
      { icon: '💰', title: '财运分析', content: extractTaggedBlock(text, '财运') || structured.basis || '财运更适合看正财稳定性与阶段性机会。' },
      { icon: '🏥', title: '健康提醒', content: extractTaggedBlock(text, '健康') || '保持作息与情绪节律稳定，优先关注长期状态。' },
      { icon: '🌟', title: '年度建议', content: structured.advice || '先顺势做强优势，再根据实际反馈调整节奏。' },
    ];
  }

  return structured;
}

module.exports = {
  PARSER_VERSION,
  normalizeReply,
};
