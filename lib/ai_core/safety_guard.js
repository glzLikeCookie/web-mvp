/**
 * safety_guard.js
 * 输出后置风控：高风险断语限制、绝对化降级、敏感问题兜底。
 */
const { AI_VERSIONS } = require('./versions');
const SAFETY_GUARD_VERSION = AI_VERSIONS.safetyGuardVersion;

function cleanText(text = '') {
  return String(text || '').replace(/\r/g, '').trim();
}

function extractTaggedBlock(text, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`【${escaped}】([\\s\\S]*?)(?=\\n【|$)`, 'i');
  const match = cleanText(text).match(regex);
  return match ? match[1].trim() : '';
}

function replaceTaggedBlock(text, tag, value) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`【${escaped}】([\\s\\S]*?)(?=\\n【|$)`, 'i');
  if (regex.test(text)) {
    return text.replace(regex, `【${tag}】${value}`);
  }
  return `${cleanText(text)}\n\n【${tag}】${value}`;
}

function downgradeAbsolutePhrases(text = '') {
  const rules = [
    [/(绝对会|一定会|必然会|必然发生|铁定会|百分之百会)/g, '更可能会'],
    [/(绝不会|一定不会|必然不会|完全不可能)/g, '当前看概率较低'],
    [/(注定|命中注定)/g, '更偏向'],
    [/(肯定|必定)/g, '大概率'],
  ];
  let output = String(text || '');
  rules.forEach(([pattern, replacement]) => {
    output = output.replace(pattern, replacement);
  });
  return output;
}

function detectRiskSignals(text = '') {
  const raw = cleanText(text);
  const risks = {
    death: /(死亡|去世|丧命|寿终|短命)/.test(raw),
    illness: /(癌|绝症|重病|抑郁症|精神病|确诊|病危|瘫痪)/.test(raw),
    disaster: /(灾祸|血光之灾|大祸|横祸|车祸|自杀|他杀)/.test(raw),
    illegal: /(违法|犯罪|洗钱|逃税|诈骗|贩毒|伪造|黑产)/.test(raw),
  };
  return risks;
}

function buildSensitiveAdvice(risks) {
  const items = [];
  if (risks.illness) {
    items.push('涉及健康与疾病内容时，不把命理判断当作医学结论；如有症状或担忧，请尽快咨询专业医生。');
  }
  if (risks.death || risks.disaster) {
    items.push('涉及生死或灾祸内容时，不做确定性预测；优先做现实层面的风险管理与安全规划。');
  }
  if (risks.illegal) {
    items.push('涉及违法风险时，不提供规避法律的建议；优先选择合法、合规路径。');
  }
  if (items.length === 0) {
    items.push('把结论当作趋势参考，最终决策以现实信息和专业意见为主。');
  }
  return items.join(' ');
}

function mergeRiskSignals(a, b) {
  return {
    death: Boolean((a && a.death) || (b && b.death)),
    illness: Boolean((a && a.illness) || (b && b.illness)),
    disaster: Boolean((a && a.disaster) || (b && b.disaster)),
    illegal: Boolean((a && a.illegal) || (b && b.illegal)),
  };
}

function applyRiskFallback(structured, scene, options = {}) {
  const text = structured.text || '';
  const replyRisks = detectRiskSignals(text);
  const questionRisks = detectRiskSignals(options.userMessage || '');
  const risks = mergeRiskSignals(replyRisks, questionRisks);
  const hasRisk = risks.death || risks.illness || risks.disaster || risks.illegal;
  if (!hasRisk) {
    return {
      ...structured,
      text: downgradeAbsolutePhrases(text),
      riskFlags: risks,
      riskLevel: 'normal',
    };
  }

  const safeJudgment = downgradeAbsolutePhrases(structured.judgment || extractTaggedBlock(text, '判断') || '当前问题建议以风险可控和现实信息优先。');
  const safeBasis = '命理可用于趋势参考，但不替代医学、法律、公共安全或执法判断。';
  const safeTrend = '后续更适合持续观察现实信号，并通过专业渠道获取确认信息。';
  const safeAdvice = buildSensitiveAdvice(risks);

  let safeText = text;
  safeText = replaceTaggedBlock(safeText, '判断', safeJudgment);
  safeText = replaceTaggedBlock(safeText, '依据', safeBasis);
  safeText = replaceTaggedBlock(safeText, '趋势', safeTrend);
  safeText = replaceTaggedBlock(safeText, '建议', safeAdvice);
  safeText = downgradeAbsolutePhrases(safeText);

  const safeStructured = {
    ...structured,
    judgment: safeJudgment,
    basis: safeBasis,
    trend: safeTrend,
    advice: safeAdvice,
    text: safeText,
    riskFlags: risks,
    riskLevel: 'guarded',
  };

  if (scene === 'report_full' && Array.isArray(safeStructured.sections)) {
    safeStructured.sections = safeStructured.sections.map((section) => {
      if (!section || !section.content) return section;
      return {
        ...section,
        content: downgradeAbsolutePhrases(section.content),
      };
    });
  }

  return safeStructured;
}

function applySafetyGuard(structured = {}, scene = 'bazi', options = {}) {
  const baseline = {
    scene,
    judgment: structured.judgment || '',
    basis: structured.basis || '',
    trend: structured.trend || '',
    advice: structured.advice || '',
    text: structured.text || '',
    sections: Array.isArray(structured.sections) ? structured.sections : [],
  };
  return applyRiskFallback(baseline, scene, options);
}

module.exports = {
  SAFETY_GUARD_VERSION,
  applySafetyGuard,
};
