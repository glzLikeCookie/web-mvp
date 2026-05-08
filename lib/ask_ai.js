const { calcBaZi } = require('./ai_core/bazi');
const { buildChartContext, buildTempProfile, safeJsonParse } = require('./ai_core/context_builder');
const { buildChartSummary, CHART_SUMMARY_VERSION } = require('./ai_core/chart_summary');
const {
  buildPromptBundle,
  PROMPT_VERSION,
  SYSTEM_PROMPT_VERSION,
  CONSISTENCY_RULE_VERSION,
  SCENE_TEMPLATE_VERSIONS,
} = require('./ai_core/prompt');
const { normalizeReply, PARSER_VERSION } = require('./ai_core/response_parser');
const { applySafetyGuard, SAFETY_GUARD_VERSION } = require('./ai_core/safety_guard');
const { AI_VERSIONS } = require('./ai_core/versions');
const CONTEXT_BUILDER_VERSION = AI_VERSIONS.contextBuilderVersion;
const BAZI_ENGINE_VERSION = AI_VERSIONS.baziEngineVersion;

function normalizeType(type = 'bazi') {
  const supported = ['bazi', 'bazi_career', 'compatibility', 'fortune', 'report_full', 'anchor_verify'];
  return supported.includes(type) ? type : 'bazi';
}

function buildChartFromInput(baziData = {}) {
  if (!baziData || !baziData.birthDate) return {};
  try {
    return calcBaZi(baziData);
  } catch (e) {
    return { error: e.message };
  }
}

function buildDemoReply(scene) {
  if (scene === 'report_full') {
    return `【判断】当前命盘更适合先稳定自身节奏，再逐步放大优势。
【依据】系统已读取出生信息与四柱基础数据；当前为网页端 MVP，未配置 API Key 时使用演示回复。
【事业】事业方向宜先看长期能力沉淀，再判断是否需要转岗或加速推进。
【感情】感情上更适合关注互动质量、边界感和现实沟通节奏。
【财运】财务规划建议以稳定现金流和可持续能力兑现为主。
【健康】注意作息、压力管理和长期节律。
【趋势】未来一年更适合稳中求进，条件是现实行动和优势方向保持一致。
【建议】配置 DeepSeek API Key 后，可生成更贴合个人问题的完整报告。`;
  }

  return `【判断】当前最适合先确认命盘主线，再结合现实问题落地判断。
【依据】系统已读取命盘基础信息；网页端 MVP 已接入统一 prompt 和上下文结构；未配置 API Key 时会使用演示回复。
【趋势】配置 DeepSeek API Key 后，回答会根据你的具体问题、历史对话和命盘摘要继续深化。
【建议】先聚焦一个主题提问，比如事业、感情、近期选择或完整报告。`;
}

async function callDeepSeek(promptBundle, deepseek) {
  const response = await fetch(deepseek.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${deepseek.apiKey}`,
    },
    body: JSON.stringify({
      model: deepseek.model || 'deepseek-chat',
      messages: [
        { role: 'system', content: promptBundle.system },
        { role: 'user', content: promptBundle.user },
      ],
      temperature: deepseek.temperature ?? 0.35,
      max_tokens: deepseek.maxTokens ?? 1200,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`DeepSeek request failed: ${response.status} ${detail.slice(0, 200)}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('DeepSeek response empty');
  return text;
}

function createAskAiClient(config = {}) {
  const deepseek = {
    apiKey: config.apiKey || '',
    url: config.url || 'https://api.deepseek.com/v1/chat/completions',
    model: config.model || 'deepseek-chat',
    temperature: config.temperature ?? 0.35,
    maxTokens: config.maxTokens ?? 1200,
  };

  async function askAi(event = {}) {
    const startedAt = Date.now();
    const {
      type = 'bazi',
      baziData = {},
      messages = [],
      userMessage = '',
      tempData = {},
      anchorFeedback = [],
      chartSummary: previousSummary = '',
      debug = false,
    } = event;

    const scene = normalizeType(type);
    const chart = buildChartFromInput(baziData);
    const parsedTemp = safeJsonParse(tempData, tempData || {});
    const tempProfile = buildTempProfile(parsedTemp);
    const contextText = buildChartContext({
      baziData,
      chart,
      tempData: tempProfile.raw,
      anchorFeedback,
      messages,
      userMessage,
    });
    const chartSummary = buildChartSummary({
      baziData,
      chart,
      tempData: tempProfile.raw,
      anchorFeedback,
      messages,
      previousSummary,
    });
    const promptBundle = buildPromptBundle({
      type: scene,
      contextText,
      chartSummary,
      userMessage,
      messages,
    });

    let provider = 'demo';
    let rawReply = '';
    let error = '';

    try {
      if (deepseek.apiKey) {
        provider = 'deepseek';
        rawReply = await callDeepSeek(promptBundle, deepseek);
      } else {
        rawReply = buildDemoReply(scene);
      }
    } catch (e) {
      provider = 'demo';
      error = e.message;
      rawReply = buildDemoReply(scene);
    }

    const structured = applySafetyGuard(normalizeReply(rawReply, scene), scene, {
      userMessage,
    });
    const elapsedMs = Date.now() - startedAt;
    const usage = estimateUsage({
      promptText: promptBundle.system + promptBundle.user,
      replyText: structured.text,
    });
    const consistencyAdjusted = detectConsistencyAdjustment({
      userMessage,
      promptMeta: promptBundle.meta || {},
      basis: structured.basis || '',
    });
    const result = {
      ok: true,
      provider,
      type: scene,
      reply: structured.text,
      sections: structured.sections || [],
      structured,
      chart,
      chartSummary,
      observability: {
        scene,
        systemPromptVersion: SYSTEM_PROMPT_VERSION,
        sceneTemplateVersion: SCENE_TEMPLATE_VERSIONS[scene] || 'unknown',
        sceneTemplateBundleVersion: PROMPT_VERSION,
        consistencyRuleVersion: CONSISTENCY_RULE_VERSION,
        promptVersion: PROMPT_VERSION,
        parserVersion: PARSER_VERSION,
        safetyGuardVersion: SAFETY_GUARD_VERSION,
        contextBuilderVersion: CONTEXT_BUILDER_VERSION,
        chartSummaryVersion: CHART_SUMMARY_VERSION,
        baziEngineVersion: BAZI_ENGINE_VERSION,
        followUpDetected: Boolean(promptBundle.meta && promptBundle.meta.followUp),
        consistencyAdjusted,
        usage,
        elapsedMs,
        failed: Boolean(error),
      },
      timestamp: Date.now(),
      ...(error ? { error } : {}),
    };

    if (debug) {
      result.debug = {
        contextText,
        promptMeta: promptBundle.meta || {},
        promptPreview: promptBundle.user,
        tempProfile,
      };
    }

    return result;
  }

  return { askAi, normalizeType };
}

function estimateUsage({ promptText = '', replyText = '' }) {
  const p = String(promptText || '');
  const r = String(replyText || '');
  const promptTokens = Math.ceil(p.length / 4);
  const completionTokens = Math.ceil(r.length / 4);
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

function detectConsistencyAdjustment({ userMessage = '', promptMeta = {}, basis = '' }) {
  const followUp = Boolean(promptMeta.followUp);
  if (!followUp) return false;
  const user = String(userMessage || '');
  const basisText = String(basis || '');
  const conflictSignal = /(冲突|不一致|推翻|改口|为什么调整|和上次不一样|前后矛盾)/.test(user);
  const adjustedSignal = /(调整|修正|基于新信息|结合锚点|与上一轮相比)/.test(basisText);
  return conflictSignal || adjustedSignal;
}

module.exports = {
  createAskAiClient,
  normalizeType,
};
