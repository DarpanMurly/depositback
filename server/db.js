import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { syncEventToCloud } from './persist.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'depositback.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS deposit_checks (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    title TEXT NOT NULL,
    regime TEXT NOT NULL,
    estimated_cash_text TEXT NOT NULL,
    strength_score INTEGER NOT NULL,
    grade TEXT NOT NULL,
    analysis_json TEXT NOT NULL,
    engine_used TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deposit_packs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    jurisdiction TEXT NOT NULL,
    tier TEXT NOT NULL,
    target_name TEXT NOT NULL,
    ref_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT',
    unlocked INTEGER NOT NULL DEFAULT 0,
    unlock_price INTEGER NOT NULL DEFAULT 199,
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_ref TEXT,
    input_json TEXT NOT NULL,
    pack_json TEXT NOT NULL,
    engine_used TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    pack_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL,
    order_ref TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_profiles (
    session_id TEXT PRIMARY KEY,
    profile_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    path TEXT NOT NULL DEFAULT '/',
    source TEXT NOT NULL DEFAULT 'direct',
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );
`);

export function getUserProfile(sessionId) {
  const row = db.prepare('SELECT profile_json FROM user_profiles WHERE session_id = ?').get(sessionId);
  if (!row) return {};
  try { return JSON.parse(row.profile_json); } catch { return {}; }
}

export function saveUserProfile(sessionId, patch) {
  const merged = { ...getUserProfile(sessionId), ...patch };
  db.prepare(`
    INSERT INTO user_profiles (session_id, profile_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = excluded.updated_at
  `).run(sessionId, JSON.stringify(merged), new Date().toISOString());
  return merged;
}

export function trackEvent(sessionId, eventType, { path: p = '/', source = 'direct', meta = {} } = {}) {
  const createdAt = new Date().toISOString();
  db.prepare('INSERT INTO analytics_events (session_id, event_type, path, source, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(sessionId || 'anon', eventType, String(p || '/').slice(0, 120), String(source || 'direct').slice(0, 80), JSON.stringify(meta || {}), createdAt);
  syncEventToCloud('depositback', { sessionId, eventType, path: p, source, meta, createdAt });
}
