const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'logs');
const FALLBACK_LOG_DIR = process.env.LOG_FALLBACK_DIR || path.join('/tmp', 'web-mvp-logs');
let resolvedLogDir = null;
let loggingDisabled = false;
let warnedOnce = false;

const EVENT_SCHEMA_VERSION = 'event.v1';

function ensureWritableDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  fs.accessSync(dirPath, fs.constants.W_OK);
}

function resolveLogDir() {
  if (resolvedLogDir || loggingDisabled) return resolvedLogDir;
  try {
    ensureWritableDir(DEFAULT_LOG_DIR);
    resolvedLogDir = DEFAULT_LOG_DIR;
    return resolvedLogDir;
  } catch (_) {
    try {
      ensureWritableDir(FALLBACK_LOG_DIR);
      resolvedLogDir = FALLBACK_LOG_DIR;
      return resolvedLogDir;
    } catch (err) {
      loggingDisabled = true;
      if (!warnedOnce) {
        warnedOnce = true;
        console.error('[observability] logging disabled:', err && err.message ? err.message : err);
      }
      return null;
    }
  }
}

function appendJsonLine(fileName, payload) {
  const dir = resolveLogDir();
  if (!dir) return;
  const filePath = path.join(dir, fileName);
  fs.appendFileSync(filePath, `${JSON.stringify(payload)}\n`, 'utf8');
}

function nowIso() {
  return new Date().toISOString();
}

function makeEventId() {
  return `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function logEvent({
  sessionId = '',
  version = 0,
  eventType = 'unknown',
  payload = {},
} = {}) {
  try {
    appendJsonLine('events.ndjson', {
      eventId: makeEventId(),
      sessionId,
      version,
      eventType,
      timestamp: nowIso(),
      payload,
      schemaVersion: EVENT_SCHEMA_VERSION,
    });
  } catch (err) {
    if (!warnedOnce) {
      warnedOnce = true;
      console.error('[observability] logEvent failed:', err && err.message ? err.message : err);
    }
  }
}

module.exports = {
  logEvent,
  LOG_DIR: DEFAULT_LOG_DIR,
  EVENT_LOG: path.join(DEFAULT_LOG_DIR, 'events.ndjson'),
  EVENT_SCHEMA_VERSION,
};
