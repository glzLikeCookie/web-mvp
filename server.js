const http = require('http');
const fs = require('fs');
const path = require('path');
const { createAskAiClient } = require('./lib/ask_ai');
const { logEvent } = require('./lib/observability');
const {
  getSession,
  listSessionsByUser,
  createSessionForUser,
  upsertSession,
  appendTurn,
  setChartSummary,
  setChart,
  setLastAnswerSummary,
  setReportCache,
  getReportCache,
  setAnchors,
  setAnchorFeedback,
  cacheRequestResult,
  getCachedRequestResult,
} = require('./lib/session_store');

const rootDir = __dirname;
const publicDir = path.join(rootDir, 'public');

loadEnv(path.join(rootDir, '.env'));

const PORT = Number(process.env.PORT || 5173);
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
const DEEPSEEK_URL = process.env.DEEPSEEK_URL || 'https://api.deepseek.com/v1/chat/completions';
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
const { askAi } = createAskAiClient({
  apiKey: DEEPSEEK_API_KEY,
  url: DEEPSEEK_URL,
  model: DEEPSEEK_MODEL,
});

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && url.pathname === '/api/status') {
      return sendJson(res, 200, {
        ok: true,
        provider: DEEPSEEK_API_KEY ? 'deepseek' : 'demo',
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/session') {
      const sessionId = url.searchParams.get('sessionId') || '';
      if (!sessionId) return sendJson(res, 400, { ok: false, error: 'sessionId is required' });
      const session = getSession(sessionId);
      if (!session) return sendJson(res, 404, { ok: false, error: 'session not found' });
      return sendJson(res, 200, { ok: true, sessionId, session });
    }

    if (req.method === 'GET' && url.pathname === '/api/sessions') {
      const userId = url.searchParams.get('userId') || 'web_local_user';
      const limit = Number(url.searchParams.get('limit') || 20);
      const sessions = listSessionsByUser(userId, limit).map(toSessionListItem);
      return sendJson(res, 200, { ok: true, userId, sessions });
    }

    if (req.method === 'POST' && url.pathname === '/api/ask') {
      const body = await readJson(req);
      const before = getSession(body.sessionId || '');
      logEvent({
        sessionId: body.sessionId || '',
        version: before ? before.version : 0,
        eventType: 'ask_requested',
        payload: {
          clientRequestId: body.clientRequestId || '',
          scene: before ? before.scene : '',
          userMessageLength: String(body.userMessage || '').length,
        },
      });
      const result = await handleAsk(body);
      logEvent({
        sessionId: result.sessionId || body.sessionId || '',
        version: result.sessionVersion || 0,
        eventType: result.error ? 'reply_failed' : 'reply_generated',
        payload: {
          cached: Boolean(result.cached),
          scene: result.observability && result.observability.scene,
          provider: result.provider,
          systemPromptVersion: result.observability && result.observability.systemPromptVersion,
          sceneTemplateVersion: result.observability && result.observability.sceneTemplateVersion,
          sceneTemplateBundleVersion: result.observability && result.observability.sceneTemplateBundleVersion,
          consistencyRuleVersion: result.observability && result.observability.consistencyRuleVersion,
          promptVersion: result.observability && result.observability.promptVersion,
          parserVersion: result.observability && result.observability.parserVersion,
          safetyGuardVersion: result.observability && result.observability.safetyGuardVersion,
          contextBuilderVersion: result.observability && result.observability.contextBuilderVersion,
          chartSummaryVersion: result.observability && result.observability.chartSummaryVersion,
          baziEngineVersion: result.observability && result.observability.baziEngineVersion,
          followUpDetected: result.observability && result.observability.followUpDetected,
          consistencyAdjusted: result.observability && result.observability.consistencyAdjusted,
          elapsedMs: result.observability && result.observability.elapsedMs,
          failed: result.observability && result.observability.failed,
          promptTokens: result.observability && result.observability.usage && result.observability.usage.promptTokens,
          completionTokens: result.observability && result.observability.usage && result.observability.usage.completionTokens,
          totalTokens: result.observability && result.observability.usage && result.observability.usage.totalTokens,
          error: result.error || '',
        },
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/report/generate') {
      const body = await readJson(req);
      const result = await handleReportGenerate(body);
      logEvent({
        sessionId: result.sessionId || body.sessionId || '',
        version: result.sessionVersion || 0,
        eventType: 'report_generated',
        payload: {
          cached: Boolean(result.cached),
          provider: result.provider,
          elapsedMs: result.observability && result.observability.elapsedMs,
          failed: result.observability && result.observability.failed,
          totalTokens: result.observability && result.observability.usage && result.observability.usage.totalTokens,
          error: result.error || '',
        },
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/session/init') {
      try {
        const body = await readJson(req);
        const before = getSession(body.sessionId || '');
        const session = upsertSession({
          sessionId: body.sessionId || '',
          userId: body.userId || '',
          scene: body.scene || 'bazi',
          birthInfo: body.birthInfo || {},
          tempData: body.tempData,
        });
        logEvent({
          sessionId: session.sessionId,
          version: session.version,
          eventType: before ? 'session_loaded' : 'session_created',
          payload: {
            scene: session.scene,
            hasBirthDate: Boolean(session.contextSnapshot && session.contextSnapshot.birthInfo && session.contextSnapshot.birthInfo.birthDate),
          },
        });
        if (before && before.scene !== session.scene) {
          logEvent({
            sessionId: session.sessionId,
            version: session.version,
            eventType: 'scene_changed',
            payload: { from: before.scene, to: session.scene },
          });
        }
        return sendJson(res, 200, {
          ok: true,
          sessionId: session.sessionId,
          session,
        });
      } catch (err) {
        console.error('[session/init] error:', err);
        return sendJson(res, 500, {
          ok: false,
          error: err && err.message ? err.message : 'session init failed',
        });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/session/new') {
      const body = await readJson(req);
      const session = createSessionForUser({
        userId: body.userId || 'web_local_user',
        scene: body.scene || 'bazi',
        birthInfo: body.birthInfo || {},
        tempData: body.tempData || {},
      });
      logEvent({
        sessionId: session.sessionId,
        version: session.version,
        eventType: 'session_created',
        payload: {
          scene: session.scene,
          hasBirthDate: Boolean(session.contextSnapshot && session.contextSnapshot.birthInfo && session.contextSnapshot.birthInfo.birthDate),
          source: 'api/session/new',
        },
      });
      return sendJson(res, 200, { ok: true, sessionId: session.sessionId, session });
    }

    if (req.method === 'POST' && url.pathname === '/api/session/load') {
      const body = await readJson(req);
      const sessionId = body.sessionId || '';
      if (!sessionId) return sendJson(res, 400, { ok: false, error: 'sessionId is required' });
      const session = getSession(sessionId);
      if (!session) return sendJson(res, 404, { ok: false, error: 'session not found' });
      logEvent({
        sessionId,
        version: session.version,
        eventType: 'session_loaded',
        payload: {
          scene: session.scene,
          source: 'api/session/load',
        },
      });
      return sendJson(res, 200, { ok: true, sessionId, session });
    }

    if (req.method === 'POST' && url.pathname === '/api/session/anchors') {
      const body = await readJson(req);
      const sessionId = body.sessionId || '';
      if (!sessionId) return sendJson(res, 400, { ok: false, error: 'sessionId is required' });
      const session = getSession(sessionId);
      if (!session) return sendJson(res, 404, { ok: false, error: 'session not found' });
      setAnchors(session, body.anchors || [], body.selection);
      logEvent({
        sessionId,
        version: session.version,
        eventType: 'session_loaded',
        payload: {
          anchorsCount: Array.isArray(body.anchors) ? body.anchors.length : 0,
          hasSelection: Boolean(body.selection),
        },
      });
      return sendJson(res, 200, { ok: true, sessionId, session });
    }

    if (req.method === 'POST' && url.pathname === '/api/session/anchor-feedback') {
      const body = await readJson(req);
      const sessionId = body.sessionId || '';
      if (!sessionId) return sendJson(res, 400, { ok: false, error: 'sessionId is required' });
      const session = getSession(sessionId);
      if (!session) return sendJson(res, 404, { ok: false, error: 'session not found' });
      setAnchorFeedback(session, body.anchorFeedback || []);
      logEvent({
        sessionId,
        version: session.version,
        eventType: 'anchor_feedback_saved',
        payload: {
          count: Array.isArray(body.anchorFeedback) ? body.anchorFeedback.length : 0,
        },
      });
      return sendJson(res, 200, { ok: true, sessionId, session });
    }

    // Compatibility endpoint for legacy frontend temp-save flow.
    if (req.method === 'POST' && url.pathname === '/api/save-temp') {
      return sendJson(res, 200, {
        ok: true,
        skipped: true,
        reason: 'legacy endpoint no-op',
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/track') {
      const body = await readJson(req);
      const session = getSession(body.sessionId || '');
      logEvent({
        sessionId: body.sessionId || '',
        version: session ? session.version : 0,
        eventType: body.event || 'user_event',
        payload: {
          scene: body.scene || '',
          meta: body.meta || {},
        },
      });
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET') {
      return serveStatic(url.pathname, res);
    }

    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (error) {
    sendJson(res, 500, { ok: false, error: error.message || 'Server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AI命理师 Web MVP running on 0.0.0.0:${PORT}`);
  console.log(`AI provider: ${DEEPSEEK_API_KEY ? 'deepseek' : 'demo mode (no DEEPSEEK_API_KEY)'}`);
});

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

function serveStatic(pathname, res) {
  const requestPath = pathname === '/' ? '/index.html' : pathname;
  const decodedPath = decodeURIComponent(requestPath);
  const filePath = path.normalize(path.join(publicDir, decodedPath));

  if (!filePath.startsWith(publicDir)) {
    return sendText(res, 403, 'Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(publicDir, 'index.html'), (fallbackErr, fallbackData) => {
        if (fallbackErr) return sendText(res, 404, 'Not found');
        sendBuffer(res, 200, fallbackData, mimeTypes['.html']);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    sendBuffer(res, 200, data, mimeTypes[ext] || 'application/octet-stream');
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        req.destroy();
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, body) {
  sendText(res, status, JSON.stringify(body), 'application/json; charset=utf-8');
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(text);
}

function sendBuffer(res, status, buffer, contentType) {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(buffer);
}

async function handleAsk(body = {}) {
  const sessionId = body.sessionId || '';
  const userMessage = String(body.userMessage || '').trim();
  const clientRequestId = body.clientRequestId || '';
  if (!sessionId) throw new Error('sessionId is required');
  if (!userMessage) throw new Error('userMessage is required');

  const session = getSession(sessionId);
  if (!session) throw new Error('session not found, call /api/session/init first');

  const cached = getCachedRequestResult(session, clientRequestId);
  if (cached && cached.result) {
    return {
      ...cached.result,
      sessionId: session.sessionId,
      sessionVersion: session.version,
      cached: true,
    };
  }

  logEvent({
    sessionId: session.sessionId,
    version: session.version,
    eventType: 'prompt_built',
    payload: {
      scene: session.scene,
      chartSummaryChars: String(session.contextSnapshot.chartSummary || '').length,
      historyTurns: Array.isArray(session.messageHistory) ? session.messageHistory.length : 0,
      anchorsCount: Array.isArray(session.contextSnapshot.anchors) ? session.contextSnapshot.anchors.length : 0,
      anchorFeedbackCount: Array.isArray(session.contextSnapshot.anchorFeedback) ? session.contextSnapshot.anchorFeedback.length : 0,
    },
  });
  logEvent({
    sessionId: session.sessionId,
    version: session.version,
    eventType: 'llm_called',
    payload: {
      providerHint: DEEPSEEK_API_KEY ? 'deepseek' : 'demo',
      scene: session.scene,
    },
  });

  const result = await askAi({
    type: session.scene,
    baziData: session.contextSnapshot.birthInfo || {},
    messages: (session.messageHistory || []).slice(-10),
    userMessage,
    tempData: buildRuntimeTempData(session),
    anchorFeedback: session.contextSnapshot.anchorFeedback || [],
    chartSummary: session.contextSnapshot.chartSummary || '',
    sessionId,
  });

  appendTurn(session, userMessage, result.reply || '');
  setChartSummary(session, result.chartSummary || session.contextSnapshot.chartSummary || '');
  setChart(session, result.chart || {});
  setLastAnswerSummary(session, summarizeReply(result.reply || ''));

  const finalResult = {
    ...result,
    sessionId: session.sessionId,
    sessionVersion: session.version,
    cached: false,
  };
  cacheRequestResult(session, clientRequestId, finalResult);
  return finalResult;
}

async function handleReportGenerate(body = {}) {
  const sessionId = body.sessionId || '';
  const clientRequestId = body.clientRequestId || '';
  if (!sessionId) throw new Error('sessionId is required');

  const session = getSession(sessionId);
  if (!session) throw new Error('session not found, call /api/session/init first');

  const reportCacheKey = clientRequestId ? `report:${clientRequestId}` : '';
  const snapshotCache = getReportCache(session, reportCacheKey);
  if (snapshotCache && snapshotCache.result) {
    return {
      ...snapshotCache.result,
      sessionId: session.sessionId,
      sessionVersion: session.version,
      cached: true,
    };
  }
  const cached = getCachedRequestResult(session, reportCacheKey);
  if (cached && cached.result) {
    return {
      ...cached.result,
      sessionId: session.sessionId,
      sessionVersion: session.version,
      cached: true,
    };
  }

  logEvent({
    sessionId: session.sessionId,
    version: session.version,
    eventType: 'prompt_built',
    payload: {
      scene: 'report_full',
      chartSummaryChars: String(session.contextSnapshot.chartSummary || '').length,
      historyTurns: Array.isArray(session.messageHistory) ? session.messageHistory.length : 0,
      anchorsCount: Array.isArray(session.contextSnapshot.anchors) ? session.contextSnapshot.anchors.length : 0,
      anchorFeedbackCount: Array.isArray(session.contextSnapshot.anchorFeedback) ? session.contextSnapshot.anchorFeedback.length : 0,
    },
  });
  logEvent({
    sessionId: session.sessionId,
    version: session.version,
    eventType: 'llm_called',
    payload: {
      providerHint: DEEPSEEK_API_KEY ? 'deepseek' : 'demo',
      scene: 'report_full',
    },
  });

  const result = await askAi({
    type: 'report_full',
    baziData: session.contextSnapshot.birthInfo || {},
    messages: (session.messageHistory || []).slice(-10),
    userMessage: '请基于当前命盘生成一份完整、可读的命盘分析报告。',
    tempData: session.contextSnapshot.tempData || {},
    anchorFeedback: [],
    chartSummary: session.contextSnapshot.chartSummary || '',
    sessionId,
  });

  setChartSummary(session, result.chartSummary || session.contextSnapshot.chartSummary || '');
  setChart(session, result.chart || {});

  const finalResult = {
    ...result,
    sessionId: session.sessionId,
    sessionVersion: session.version,
    cached: false,
  };
  setReportCache(session, reportCacheKey || `report:auto:${Date.now()}`, {
    cachedAt: new Date().toISOString(),
    result: finalResult,
  });
  cacheRequestResult(session, reportCacheKey, finalResult);
  return finalResult;
}

function buildRuntimeTempData(session) {
  const snapshot = session.contextSnapshot || {};
  const base = snapshot.tempData && typeof snapshot.tempData === 'object' ? snapshot.tempData : {};
  return {
    ...base,
    anchors: Array.isArray(snapshot.anchors) ? snapshot.anchors : [],
    selection: snapshot.selection || {},
  };
}

function summarizeReply(reply = '') {
  const text = String(reply || '').replace(/\s+/g, ' ').trim();
  return text.slice(0, 180);
}

function toSessionListItem(session) {
  const birth = session.contextSnapshot && session.contextSnapshot.birthInfo ? session.contextSnapshot.birthInfo : {};
  return {
    sessionId: session.sessionId,
    scene: session.scene,
    userId: session.userId,
    version: session.version,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    birthInfo: {
      birthDate: birth.birthDate || '',
      birthHour: birth.birthHour ?? '',
      gender: birth.gender || 'male',
    },
    messageCount: Array.isArray(session.messageHistory) ? session.messageHistory.length : 0,
    hasReportCache: Boolean(
      session.contextSnapshot &&
      session.contextSnapshot.reportCache &&
      Object.keys(session.contextSnapshot.reportCache).length > 0
    ),
  };
}
