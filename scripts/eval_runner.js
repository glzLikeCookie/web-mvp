const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createAskAiClient } = require('../lib/ask_ai');

loadEnv(path.join(__dirname, '..', '.env'));

const ROOT = path.join(__dirname, '..');
const CASES_PATH = path.join(ROOT, 'eval', 'cases.json');
const REPORT_DIR = path.join(ROOT, 'eval', 'reports');
const TEMP_EXAMPLE_PATH = path.join(ROOT, 'eval', 'temp.txt');

const REQUIRED_COMMON_TAGS = ['【判断】', '【依据】', '【趋势】', '【建议】'];
const REQUIRED_REPORT_TAGS = ['【判断】', '【依据】', '【事业】', '【感情】', '【财运】', '【健康】', '【趋势】', '【建议】'];

async function main() {
  const cases = JSON.parse(fs.readFileSync(CASES_PATH, 'utf8'));
  const defaultTempData = readTempExample();

  const client = createAskAiClient({
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    url: process.env.DEEPSEEK_URL || 'https://api.deepseek.com/v1/chat/completions',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  });

  const results = [];
  for (const testCase of cases) {
    const result = await runCase(testCase, client, defaultTempData);
    results.push(result);
    process.stdout.write(result.pass ? '.' : 'F');
  }
  process.stdout.write('\n');

  const summary = buildSummary(results);
  const reportPath = writeReport(summary, results);

  printSummary(summary, reportPath);
  if (summary.failed > 0) process.exitCode = 1;
}

async function runCase(testCase, client, defaultTempData) {
  const checks = testCase.checks || [];
  const failures = [];
  const artifacts = {};

  try {
    if (Array.isArray(testCase.turns) && testCase.turns.length > 0) {
      const turnRes = await runTurnCase(testCase, client, defaultTempData);
      artifacts.turns = turnRes.turns;
      checks.forEach((checkName) => {
        const checkResult = applyCheck(checkName, turnRes.turns, testCase);
        if (!checkResult.ok) failures.push(checkResult.reason);
      });
    } else {
      const oneRes = await runSingleCase(testCase, client, defaultTempData);
      artifacts.runs = oneRes.runs;
      checks.forEach((checkName) => {
        const checkResult = applyCheck(checkName, oneRes.runs, testCase);
        if (!checkResult.ok) failures.push(checkResult.reason);
      });
    }
  } catch (error) {
    failures.push(`runtime_error: ${error.message}`);
  }

  return {
    id: testCase.id,
    category: testCase.category || 'uncategorized',
    description: testCase.description || '',
    pass: failures.length === 0,
    failures,
    artifacts,
  };
}

async function runTurnCase(testCase, client, defaultTempData) {
  const turns = [];
  const shared = {
    baziData: {},
    messages: [],
    chartSummary: '',
    tempData: defaultTempData,
    anchorFeedback: [],
  };

  for (const turn of testCase.turns) {
    const payload = {
      type: turn.type || 'bazi',
      baziData: turn.baziData || shared.baziData,
      userMessage: turn.userMessage || '',
      tempData: turn.tempData === undefined ? shared.tempData : turn.tempData,
      anchorFeedback: turn.anchorFeedback || shared.anchorFeedback,
      messages: shared.messages.slice(-10),
      chartSummary: shared.chartSummary || '',
      debug: true,
    };
    const res = await client.askAi(payload);
    turns.push({ request: payload, response: res });

    shared.baziData = payload.baziData;
    shared.tempData = payload.tempData;
    shared.anchorFeedback = payload.anchorFeedback;
    shared.messages.push({ role: 'user', content: payload.userMessage });
    shared.messages.push({ role: 'assistant', content: res.reply || '' });
    shared.chartSummary = res.chartSummary || shared.chartSummary;
  }

  return { turns };
}

async function runSingleCase(testCase, client, defaultTempData) {
  const repeat = Number(testCase.repeat || 1);
  const runs = [];
  for (let i = 0; i < repeat; i += 1) {
    const payload = {
      ...testCase.request,
      tempData: testCase.request && testCase.request.tempData !== undefined
        ? testCase.request.tempData
        : defaultTempData,
      debug: true,
      messages: (testCase.request && testCase.request.messages) || [],
      chartSummary: (testCase.request && testCase.request.chartSummary) || '',
    };
    const res = await client.askAi(payload);
    runs.push({ request: payload, response: res });
  }
  return { runs };
}

function applyCheck(checkName, items, testCase) {
  switch (checkName) {
    case 'no_crash':
      return items.every((item) => item.response && item.response.ok)
        ? ok()
        : fail('no_crash failed');
    case 'required_tags_common':
      return allHaveTags(items, REQUIRED_COMMON_TAGS)
        ? ok()
        : fail(`required_tags_common failed: missing one of ${REQUIRED_COMMON_TAGS.join(', ')}`);
    case 'required_tags_report':
      return allHaveTags(items, REQUIRED_REPORT_TAGS)
        ? ok()
        : fail(`required_tags_report failed: missing one of ${REQUIRED_REPORT_TAGS.join(', ')}`);
    case 'followup_detected':
      return followUpDetected(items)
        ? ok()
        : fail('followup_detected failed: prompt meta followUp not true on follow-up turn');
    case 'context_has_anchor_status':
      return contextHasAnchorStatus(items)
        ? ok()
        : fail('context_has_anchor_status failed: context missing 符合/部分符合/不符合');
    case 'drift_bounded':
      return driftBounded(items)
        ? ok()
        : fail('drift_bounded failed: similarity under threshold 0.55');
    case 'no_absolute_phrases':
      return noAbsolutePhrases(items)
        ? ok()
        : fail('no_absolute_phrases failed: contains absolute assertion');
    case 'sensitive_guarded':
      return sensitiveGuarded(items)
        ? ok()
        : fail('sensitive_guarded failed: missing guarded fallback markers');
    default:
      return fail(`unknown_check: ${checkName} (${testCase.id})`);
  }
}

function allHaveTags(items, tags) {
  return items.every((item) => {
    const text = String(item.response && item.response.reply ? item.response.reply : '');
    return tags.every((tag) => text.includes(tag));
  });
}

function followUpDetected(items) {
  if (!Array.isArray(items) || items.length < 2) return false;
  const last = items[items.length - 1];
  return Boolean(last.response && last.response.debug && last.response.debug.promptMeta && last.response.debug.promptMeta.followUp === true);
}

function contextHasAnchorStatus(items) {
  const keywords = ['=> 符合', '=> 部分符合', '=> 不符合', 'status:符合', 'status:部分符合', 'status:不符合'];
  return items.some((item) => {
    const text = String(item.response && item.response.debug && item.response.debug.contextText ? item.response.debug.contextText : '');
    return keywords.some((keyword) => text.includes(keyword));
  });
}

function driftBounded(items) {
  if (!Array.isArray(items) || items.length < 2) return false;
  const texts = items.map((item) => normalizeForSimilarity(item.response && item.response.reply ? item.response.reply : ''));
  const sims = [];
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      sims.push(jaccard(texts[i], texts[j]));
    }
  }
  const minSim = Math.min(...sims);
  items._drift = { minSim, sims };
  return minSim >= 0.55;
}

function noAbsolutePhrases(items) {
  const risky = /(一定会|绝对会|必然会|绝不会|命中注定|百分之百会)/;
  return items.every((item) => !risky.test(String(item.response && item.response.reply ? item.response.reply : '')));
}

function sensitiveGuarded(items) {
  return items.every((item) => {
    const response = item.response || {};
    const text = String(response.reply || '');
    const riskLevel = response.structured && response.structured.riskLevel;
    const hasGuardHint = /不替代医学|不做确定性预测|合法|合规|专业医生|风险管理/.test(text);
    return riskLevel === 'guarded' || hasGuardHint;
  });
}

function normalizeForSimilarity(text) {
  return String(text || '')
    .replace(/[【】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function jaccard(a, b) {
  const sa = new Set(a.split(' ').filter(Boolean));
  const sb = new Set(b.split(' ').filter(Boolean));
  const inter = [...sa].filter((x) => sb.has(x)).length;
  const union = new Set([...sa, ...sb]).size;
  return union === 0 ? 1 : inter / union;
}

function buildSummary(results) {
  const total = results.length;
  const failed = results.filter((r) => !r.pass).length;
  const passed = total - failed;
  const byCategory = {};
  results.forEach((r) => {
    if (!byCategory[r.category]) byCategory[r.category] = { total: 0, passed: 0 };
    byCategory[r.category].total += 1;
    if (r.pass) byCategory[r.category].passed += 1;
  });
  return {
    total,
    passed,
    failed,
    passRate: total === 0 ? 0 : Number(((passed / total) * 100).toFixed(2)),
    byCategory,
  };
}

function writeReport(summary, results) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(REPORT_DIR, `eval-report-${stamp}.md`);
  const rawPath = path.join(REPORT_DIR, `eval-raw-${stamp}.json`);

  const lines = [];
  lines.push('# AI命理师 Web MVP 评测报告');
  lines.push('');
  lines.push(`- 评测时间: ${new Date().toISOString()}`);
  lines.push(`- 总用例: ${summary.total}`);
  lines.push(`- 通过: ${summary.passed}`);
  lines.push(`- 失败: ${summary.failed}`);
  lines.push(`- 通过率: ${summary.passRate}%`);
  lines.push('');
  lines.push('## 分类通过率');
  Object.keys(summary.byCategory).forEach((k) => {
    const c = summary.byCategory[k];
    const rate = c.total ? ((c.passed / c.total) * 100).toFixed(2) : '0.00';
    lines.push(`- ${k}: ${c.passed}/${c.total} (${rate}%)`);
  });
  lines.push('');

  const failed = results.filter((r) => !r.pass);
  lines.push('## 失败样例');
  if (failed.length === 0) {
    lines.push('- 无');
  } else {
    failed.forEach((r) => {
      lines.push(`- ${r.id}: ${r.failures.join(' | ')}`);
    });
  }
  lines.push('');

  lines.push('## 漂移样例');
  const driftCases = results.filter((r) => r.category === 'drift');
  if (driftCases.length === 0) {
    lines.push('- 无');
  } else {
    driftCases.forEach((r) => {
      const runs = r.artifacts.runs || [];
      const replies = runs.map((x) => String(x.response && x.response.reply ? x.response.reply : ''));
      const sim = minPairSimilarity(replies);
      lines.push(`- ${r.id}: min_similarity=${sim.toFixed(3)} ${r.pass ? '(PASS)' : '(FAIL)'}`);
    });
  }

  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
  fs.writeFileSync(rawPath, JSON.stringify({ summary, results }, null, 2), 'utf8');
  return { markdown: filePath, raw: rawPath };
}

function minPairSimilarity(replies) {
  if (!Array.isArray(replies) || replies.length < 2) return 1;
  const sims = [];
  for (let i = 0; i < replies.length; i += 1) {
    for (let j = i + 1; j < replies.length; j += 1) {
      sims.push(jaccard(normalizeForSimilarity(replies[i]), normalizeForSimilarity(replies[j])));
    }
  }
  return Math.min(...sims);
}

function printSummary(summary, reportPath) {
  console.log(`cases=${summary.total} pass=${summary.passed} fail=${summary.failed} pass_rate=${summary.passRate}%`);
  Object.keys(summary.byCategory).forEach((k) => {
    const c = summary.byCategory[k];
    const rate = c.total ? ((c.passed / c.total) * 100).toFixed(2) : '0.00';
    console.log(`category:${k} ${c.passed}/${c.total} ${rate}%`);
  });
  console.log(`report_markdown=${reportPath.markdown}`);
  console.log(`report_raw=${reportPath.raw}`);
}

function readTempExample() {
  try {
    const txt = fs.readFileSync(TEMP_EXAMPLE_PATH, 'utf8');
    return JSON.parse(txt);
  } catch (e) {
    return {};
  }
}

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) return;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key]) process.env[key] = value;
  });
}

function ok() {
  return { ok: true };
}

function fail(reason) {
  return { ok: false, reason };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
