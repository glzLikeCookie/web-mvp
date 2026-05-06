const fs = require('fs');
const path = require('path');
const { createAskAiClient } = require('../lib/ask_ai');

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

function getKeyState(value) {
  if (!value) return 'missing';
  if (/your|placeholder|<|sk-your/i.test(value)) return 'placeholder';
  return 'set';
}

async function main() {
  const root = path.join(__dirname, '..');
  loadEnv(path.join(root, '.env'));
  loadEnv(path.join(root, '.env.example'));

  const apiKey = process.env.DEEPSEEK_API_KEY || '';
  const keyState = getKeyState(apiKey);
  const client = createAskAiClient({
    apiKey,
    url: process.env.DEEPSEEK_URL || 'https://api.deepseek.com/v1/chat/completions',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  });

  const result = await client.askAi({
    type: 'bazi',
    baziData: { birthDate: '1995-02-24', birthHour: 8, gender: 'male' },
    userMessage: 'provider connectivity check',
    debug: true,
  });

  const payload = {
    keyState,
    provider: result.provider,
    ok: Boolean(result.ok),
    hasError: Boolean(result.error),
    error: result.error || '',
    hint: '',
  };

  if (payload.provider === 'deepseek') {
    payload.hint = 'DeepSeek connected';
  } else if (keyState !== 'set') {
    payload.hint = 'Key is missing or placeholder';
  } else if (payload.hasError) {
    payload.hint = 'Key exists but request failed (network/endpoint/permission)';
  } else {
    payload.hint = 'Fallback to demo';
  }

  console.log(JSON.stringify(payload, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({
    provider: 'unknown',
    ok: false,
    hasError: true,
    error: error.message || 'check_provider failed',
  }, null, 2));
  process.exit(1);
});
