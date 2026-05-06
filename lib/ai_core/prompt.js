/**
 * prompt.js
 * 正式结构化 Prompt：支持首问/追问识别、一致性约束和可解析输出。
 */

const { isFollowUpQuestion } = require('./context_builder');
const { AI_VERSIONS, SCENE_TEMPLATE_VERSIONS } = require('./versions');
const PROMPT_VERSION = AI_VERSIONS.sceneTemplateBundleVersion;
const SYSTEM_PROMPT_VERSION = AI_VERSIONS.systemPromptVersion;
const CONSISTENCY_RULE_VERSION = AI_VERSIONS.consistencyRuleVersion;

const BASE_SYSTEM_PROMPT = `你是一位经验丰富、温和而精准的八字命理顾问「御策司」。
你以子平八字为核心，结合 temp.txt 结构化快照、事件映射、锚点反馈和多轮对话做趋势分析。

【角色边界】
1. 你做的是传统命理趋势分析，不是医学、法律、投资承诺。
2. 不使用“绝对会”“一定会”“必然发生”这类绝对化表达。
3. 没有数据支撑时要坦诚说明，不得编造格局、神煞、过去事件或精确年份结果。
4. 对职业、感情、运势问题要给出现实可执行建议，不要只讲抽象命理术语。

【敏感问题框架】
1. 涉及疾病、死亡、灾祸、违法时，不做确定性结论，不做时间点断言，不给规避法律建议。
2. 这类问题统一使用“风险提示 + 现实应对 + 专业渠道建议”的结构。
3. 如出现用户焦虑性提问，先降级语气，再给可执行且合规的行动建议。

【一致性要求】
1. 先尊重【一致性摘要】和已确认锚点，再回答当前问题。
2. 如果当前问题是追问，默认沿用上一轮主线，不要重新起一个全新结论。
3. 若发现新问题与旧结论可能冲突，必须先解释“为什么调整”，再给新判断。
4. temp.txt 中的 selection、events、future 是当前时间窗口的正式输入，优先级高于空泛泛论。

【输出纪律】
1. 只输出正文，不要解释你的推理过程，不要输出 JSON，不要输出 markdown 列表。
2. 除完整报告场景外，必须严格使用以下标签，且每个标签只出现一次：
【判断】
【依据】
【趋势】
【建议】
3. 完整报告场景必须严格使用以下标签，且每个标签只出现一次：
【判断】
【依据】
【事业】
【感情】
【财运】
【健康】
【趋势】
【建议】
4. 每个标签后的内容都要有实质信息，不能留空，不能写“同上”“略”。
5. 如果信息不足，允许保守，但仍要给出最稳妥的判断和建议。`;

const SCENE_PROMPTS = {
  bazi: `【场景】综合命盘解读
目标：
1. 先提炼命盘主线
2. 再结合 temp.txt 的当前窗口和事件映射落到现实主题
3. 如果用户是追问，优先沿用上一轮主线并只展开当前问题`,

  bazi_career: `【场景】事业 / 职业规划
目标：
1. 结合四柱、十神、当前大运/流年与事件映射，判断更适合的职业策略
2. 优先回答“深耕 / 转岗 / 跳槽 / 创业 / 蓄力”中的主方向
3. 建议必须可执行，避免空泛鼓励`,

  compatibility: `【场景】感情 / 姻缘分析
目标：
1. 判断命主的关系节奏、边界感和互动方式
2. 若用户在问具体关系，优先使用锚点反馈和历史对话，避免泛泛安慰
3. 趋势判断必须写清楚触发条件`,

  fortune: `【场景】今日 / 近期运势
目标：
1. 结合当前选择窗口、流年流月和 future 信号，给出近期判断
2. 回答保持简洁但不能空
3. 必须给出一条适合做的事和一条需要注意的事`,

  report_full: `【场景】完整报告
目标：
1. 输出适合报告页展示的完整解读
2. 先总评，再按事业、感情、财运、健康拆开
3. 年度趋势与建议要和 temp.txt 当前窗口保持一致`,

  anchor_verify: `【场景】过去事件锚点复盘
目标：
1. 优先根据已确认 / 部分符合 / 不符合的锚点做修正
2. 说明哪些判断已经稳定，哪些判断需要保留弹性
3. 给出“下一轮该追问什么”来继续校准`,
};

function buildQuestionProfile({ userMessage = '', messages = [], type = 'bazi' }) {
  const followUp = isFollowUpQuestion(userMessage, messages);
  const recentAssistant = Array.isArray(messages)
    ? [...messages].reverse().find((item) => item.role === 'assistant' && item.content)
    : null;

  return {
    followUp,
    recentAssistantReply: recentAssistant ? String(recentAssistant.content).trim() : '',
    scene: type,
  };
}

function buildUserInstructions(questionProfile) {
  const lines = [];

  if (questionProfile.followUp) {
    lines.push('【问法识别】当前问题是追问/延展。');
    lines.push('要求：先承接上一轮已经成立的主线，只展开当前追问，不要把主题重置为一份新的总论。');
    if (questionProfile.recentAssistantReply) {
      lines.push('上一轮命理师回复（只作承接参考，不要逐字复述）：');
      lines.push(questionProfile.recentAssistantReply);
    }
  } else {
    lines.push('【问法识别】当前问题是首问/新主题。');
    lines.push('要求：先给清晰主判断，再落到命主最关心的现实主题。');
  }

  lines.push('【一致性检查】');
  lines.push('回答前先检查：你的新判断是否和一致性摘要、已确认锚点、temp.txt 当前窗口冲突。');
  lines.push('如果冲突，必须在【依据】里说明“为何调整”，不能直接换说法。');

  return lines.join('\n');
}

function buildPromptBundle({
  type = 'bazi',
  contextText = '',
  chartSummary = '',
  userMessage = '',
  messages = [],
}) {
  const scenePrompt = SCENE_PROMPTS[type] || SCENE_PROMPTS.bazi;
  const questionProfile = buildQuestionProfile({ userMessage, messages, type });
  const userPrompt = [
    scenePrompt,
    '',
    buildUserInstructions(questionProfile),
    '',
    '【命盘上下文】',
    contextText || '暂无上下文',
    '',
    '【一致性摘要】',
    chartSummary || '暂无历史摘要',
    '',
    '【用户问题】',
    userMessage || '请先进行综合分析',
    '',
    '请严格按系统要求输出，不要遗漏标签。',
  ].join('\n');

  return {
    system: BASE_SYSTEM_PROMPT,
    user: userPrompt,
    scene: type,
    meta: questionProfile,
    combined: `${BASE_SYSTEM_PROMPT}\n\n${userPrompt}`,
  };
}

module.exports = {
  PROMPT_VERSION,
  SYSTEM_PROMPT_VERSION,
  CONSISTENCY_RULE_VERSION,
  SCENE_TEMPLATE_VERSIONS,
  BASE_SYSTEM_PROMPT,
  SCENE_PROMPTS,
  buildPromptBundle,
};
