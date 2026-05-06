const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'logs');
const EVENT_LOG = path.join(LOG_DIR, 'events.ndjson');
const EVENT_SCHEMA_VERSION = 'event.v1';

function ensureLogDir() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function appendJsonLine(filePath, payload) {
  ensureLogDir();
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
  appendJsonLine(EVENT_LOG, {
    eventId: makeEventId(),
    sessionId,
    version,
    eventType,
    timestamp: nowIso(),
    payload,
    schemaVersion: EVENT_SCHEMA_VERSION,
  });
}

module.exports = {
  logEvent,
  LOG_DIR,
  EVENT_LOG,
  EVENT_SCHEMA_VERSION,
};
