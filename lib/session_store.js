const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

let createDb;
let dbDriver = 'better-sqlite3';
try {
  const BetterSqlite = require('better-sqlite3');
  // Test that the native binding actually works
  const testDb = new BetterSqlite(':memory:');
  testDb.close();
  dbDriver = 'better-sqlite3';
  createDb = (filePath) => new BetterSqlite(filePath);
} catch (_) {
  const { DatabaseSync } = require('node:sqlite');
  dbDriver = 'node:sqlite';
  createDb = (filePath) => new DatabaseSync(filePath);
}

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'sessions.db');

fs.mkdirSync(dataDir, { recursive: true });
const db = createDb(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    scene TEXT NOT NULL,
    type TEXT NOT NULL,
    version INTEGER NOT NULL,
    context_snapshot TEXT NOT NULL,
    message_history TEXT NOT NULL,
    request_cache TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

const stmtGet = db.prepare('SELECT * FROM sessions WHERE session_id = ?');
const stmtListByUser = db.prepare(`
  SELECT * FROM sessions
  WHERE user_id = ?
  ORDER BY updated_at DESC
  LIMIT ?
`);
const stmtUpsert = db.prepare(`
  INSERT INTO sessions (
    session_id, user_id, scene, type, version,
    context_snapshot, message_history, request_cache, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(session_id) DO UPDATE SET
    user_id=excluded.user_id,
    scene=excluded.scene,
    type=excluded.type,
    version=excluded.version,
    context_snapshot=excluded.context_snapshot,
    message_history=excluded.message_history,
    request_cache=excluded.request_cache,
    created_at=excluded.created_at,
    updated_at=excluded.updated_at
`);

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function jsonParse(text, fallback) {
  try {
    return JSON.parse(text);
  } catch (_) {
    return fallback;
  }
}

function normalizeBirthInfo(info = {}) {
  const location = info.location && typeof info.location === 'object' ? info.location : {};
  return {
    birthDate: info.birthDate || '',
    birthHour: info.birthHour === '' ? '' : (info.birthHour ?? ''),
    gender: info.gender || 'male',
    location: {
      province: location.province || '',
      city: location.city || '',
      district: location.district || '',
      longitude: Number(location.longitude || 0),
      latitude: Number(location.latitude || 0),
    },
  };
}

function hasBirthInfoChanged(a = {}, b = {}) {
  const x = normalizeBirthInfo(a);
  const y = normalizeBirthInfo(b);
  return x.birthDate !== y.birthDate || String(x.birthHour) !== String(y.birthHour) || x.gender !== y.gender || JSON.stringify(x.location) !== JSON.stringify(y.location);
}

function rowToSession(row) {
  if (!row) return null;
  const snapshot = ensureContextSnapshotShape(jsonParse(row.context_snapshot, {}));
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    scene: row.scene,
    type: row.type,
    version: Number(row.version || 1),
    contextSnapshot: snapshot,
    messageHistory: jsonParse(row.message_history, []),
    requestCache: jsonParse(row.request_cache, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function saveSession(session) {
  stmtUpsert.run(
    session.sessionId,
    session.userId,
    session.scene,
    session.type,
    session.version,
    JSON.stringify(session.contextSnapshot || {}),
    JSON.stringify(session.messageHistory || []),
    JSON.stringify(session.requestCache || {}),
    session.createdAt,
    session.updatedAt
  );
}

function createSession({
  sessionId = '',
  userId = '',
  scene = 'bazi',
  birthInfo = {},
  tempData = {},
}) {
  const id = sessionId || makeId('sess');
  const ts = nowIso();
  const session = {
    sessionId: id,
    userId: userId || 'web_anonymous',
    scene,
    type: scene,
    version: 1,
    contextSnapshot: ensureContextSnapshotShape({
      birthInfo: normalizeBirthInfo(birthInfo),
      chart: {},
      chartSummary: '',
      sceneTag: scene,
      tempData: tempData || {},
      anchors: Array.isArray(tempData && tempData.anchors) ? tempData.anchors : [],
      anchorFeedback: [],
      selection: (tempData && tempData.selection) || {},
      lastAnswerSummary: '',
      reportCache: {},
    }),
    messageHistory: [],
    requestCache: {},
    createdAt: ts,
    updatedAt: ts,
  };
  saveSession(session);
  return session;
}

function createSessionForUser({
  userId = 'web_local_user',
  scene = 'bazi',
  birthInfo = {},
  tempData = {},
}) {
  return createSession({
    sessionId: makeId('sess'),
    userId,
    scene,
    birthInfo,
    tempData,
  });
}

function getSession(sessionId) {
  if (!sessionId) return null;
  const row = stmtGet.get(sessionId);
  return rowToSession(row);
}

function listSessionsByUser(userId = 'web_local_user', limit = 20) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit || 20)));
  const rows = stmtListByUser.all(userId, safeLimit);
  return rows.map(rowToSession);
}

function upsertSession(payload = {}) {
  const {
    sessionId = '',
    userId = '',
    scene = 'bazi',
    birthInfo = {},
    tempData,
  } = payload;

  let session = getSession(sessionId);
  if (!session) {
    return createSession({ sessionId, userId, scene, birthInfo, tempData: tempData || {} });
  }

  const changedScene = scene && session.scene !== scene;
  const changedBirth = hasBirthInfoChanged(session.contextSnapshot.birthInfo, birthInfo);

  if (userId) session.userId = userId;
  if (changedScene) {
    session.scene = scene;
    session.type = scene;
    session.contextSnapshot.sceneTag = scene;
  }

  if (birthInfo && Object.keys(birthInfo).length > 0) {
    session.contextSnapshot.birthInfo = normalizeBirthInfo(birthInfo);
  }

  if (tempData !== undefined) {
    session.contextSnapshot.tempData = tempData || {};
    if (Array.isArray(tempData && tempData.anchors)) {
      session.contextSnapshot.anchors = tempData.anchors;
    }
    if (tempData && tempData.selection) {
      session.contextSnapshot.selection = tempData.selection;
    }
  }

  if (changedBirth) {
    session.messageHistory = [];
    session.contextSnapshot.chartSummary = '';
    session.requestCache = {};
    session.contextSnapshot.anchors = [];
    session.contextSnapshot.anchorFeedback = [];
    session.contextSnapshot.selection = {};
  }

  touch(session);
  saveSession(session);
  return session;
}

function appendTurn(session, userMessage, assistantReply) {
  session.messageHistory.push({ role: 'user', content: String(userMessage || '') });
  session.messageHistory.push({ role: 'assistant', content: String(assistantReply || '') });
  if (session.messageHistory.length > 40) {
    session.messageHistory = session.messageHistory.slice(-40);
  }
  touch(session);
  saveSession(session);
}

function setChartSummary(session, chartSummary = '') {
  session.contextSnapshot.chartSummary = String(chartSummary || '');
  touch(session);
  saveSession(session);
}

function setChart(session, chart = {}) {
  session.contextSnapshot.chart = chart || {};
  touch(session);
  saveSession(session);
}

function setLastAnswerSummary(session, lastAnswerSummary = '') {
  session.contextSnapshot.lastAnswerSummary = String(lastAnswerSummary || '');
  touch(session);
  saveSession(session);
}

function setReportCache(session, key, value) {
  if (!session.contextSnapshot.reportCache || typeof session.contextSnapshot.reportCache !== 'object') {
    session.contextSnapshot.reportCache = {};
  }
  if (!key) return;
  session.contextSnapshot.reportCache[key] = value;
  const keys = Object.keys(session.contextSnapshot.reportCache);
  if (keys.length > 20) {
    keys.slice(0, keys.length - 20).forEach((k) => delete session.contextSnapshot.reportCache[k]);
  }
  touch(session);
  saveSession(session);
}

function getReportCache(session, key) {
  if (!key) return null;
  const cache = session.contextSnapshot.reportCache || {};
  return cache[key] || null;
}

function setAnchors(session, anchors = [], selection = undefined) {
  session.contextSnapshot.anchors = Array.isArray(anchors) ? anchors : [];
  if (selection !== undefined) {
    session.contextSnapshot.selection = selection || {};
  }
  touch(session);
  saveSession(session);
}

function setAnchorFeedback(session, anchorFeedback = []) {
  session.contextSnapshot.anchorFeedback = Array.isArray(anchorFeedback) ? anchorFeedback : [];
  touch(session);
  saveSession(session);
}

function cacheRequestResult(session, clientRequestId, result) {
  if (!clientRequestId) return;
  session.requestCache[clientRequestId] = {
    cachedAt: nowIso(),
    result,
  };
  const keys = Object.keys(session.requestCache);
  if (keys.length > 50) {
    keys.slice(0, keys.length - 50).forEach((k) => delete session.requestCache[k]);
  }
  touch(session);
  saveSession(session);
}

function getCachedRequestResult(session, clientRequestId) {
  if (!clientRequestId) return null;
  return session.requestCache[clientRequestId] || null;
}

function touch(session) {
  session.updatedAt = nowIso();
  session.version += 1;
}

function ensureContextSnapshotShape(snapshot = {}) {
  const safe = (snapshot && typeof snapshot === 'object') ? snapshot : {};
  return {
    birthInfo: normalizeBirthInfo(safe.birthInfo || {}),
    chart: safe.chart || {},
    chartSummary: String(safe.chartSummary || ''),
    sceneTag: safe.sceneTag || '',
    tempData: safe.tempData || {},
    selection: safe.selection || {},
    anchors: Array.isArray(safe.anchors) ? safe.anchors : [],
    anchorFeedback: Array.isArray(safe.anchorFeedback) ? safe.anchorFeedback : [],
    lastAnswerSummary: String(safe.lastAnswerSummary || ''),
    reportCache: (safe.reportCache && typeof safe.reportCache === 'object') ? safe.reportCache : {},
  };
}

module.exports = {
  createSession,
  createSessionForUser,
  getSession,
  listSessionsByUser,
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
  dbPath,
  dbDriver,
};
