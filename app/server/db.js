// Design Ref: §5 데이터 모델 — node:sqlite 커넥션과 스키마 DDL
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.HECTO_DB || resolve(here, '..', 'db', 'incident.db');

let db = null;

const DDL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS user (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,                     -- OPS | LEAD | DEV
  can_read_payment_log INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS merchant (
  merchant_code TEXT PRIMARY KEY,
  merchant_name TEXT NOT NULL,
  contract_service TEXT,
  manager_name TEXT,
  manager_contact TEXT                    -- 개인정보: 접수 화면 컨텍스트에서만 반환
);

CREATE TABLE IF NOT EXISTS payment_log (
  transaction_id TEXT PRIMARY KEY,
  merchant_code TEXT,
  response_code TEXT,
  response_message TEXT,
  processed_at TEXT,
  pay_method TEXT,
  amount INTEGER
);

CREATE TABLE IF NOT EXISTS incident (
  incident_no TEXT PRIMARY KEY,           -- 문자 14, 자동 채번
  response_code TEXT,
  occurred_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'RECEIVED',
  ai_cause TEXT,
  ai_confidence REAL,
  confirmed_cause TEXT,
  cause_detail TEXT,
  action_detail TEXT,
  first_reply_at TEXT,
  reply_text TEXT,
  is_critical INTEGER NOT NULL DEFAULT 0,
  owner_id TEXT,
  impact_scope TEXT,
  affected_count INTEGER NOT NULL DEFAULT 0,
  dev_request TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT,
  retention_until TEXT NOT NULL           -- 보존 5년
);

CREATE TABLE IF NOT EXISTS report (
  report_no TEXT PRIMARY KEY,             -- 문자 14
  incident_no TEXT NOT NULL REFERENCES incident(incident_no),
  merchant_code TEXT NOT NULL,
  channel TEXT NOT NULL,
  transaction_id TEXT,
  response_code TEXT,
  symptom_code TEXT NOT NULL,
  symptom_note TEXT,
  impact_scope TEXT NOT NULL,
  contact TEXT,                           -- 개인정보: 목록/통계 응답에서 제외
  occurred_at TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  reporter_id TEXT,
  detached_reason TEXT
);

CREATE TABLE IF NOT EXISTS past_incident (
  incident_no TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  response_code TEXT,
  symptom_code TEXT,
  symptom_text TEXT,
  impact_scope TEXT,
  confirmed_cause TEXT,
  cause_detail TEXT,
  action_detail TEXT,
  reply_text TEXT
);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  created_at TEXT NOT NULL,
  retention_until TEXT NOT NULL           -- 보존 5년
);

CREATE TABLE IF NOT EXISTS notice (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_no TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investigation (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_no TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  UNIQUE(incident_no, actor_id)
);

CREATE TABLE IF NOT EXISTS follow_up (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_no TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dev_note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_no TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_role TEXT NOT NULL,
  incident_no TEXT,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alarm (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  metric TEXT NOT NULL,
  threshold TEXT,
  value TEXT,
  occurred_at TEXT NOT NULL,
  message TEXT
);

CREATE TABLE IF NOT EXISTS seq (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incident_status_time ON incident(status, occurred_at);
CREATE INDEX IF NOT EXISTS idx_incident_code_time ON incident(response_code, occurred_at);
CREATE INDEX IF NOT EXISTS idx_report_incident ON report(incident_no);
CREATE INDEX IF NOT EXISTS idx_report_merchant ON report(merchant_code);
CREATE INDEX IF NOT EXISTS idx_paylog_tx ON payment_log(transaction_id);
CREATE INDEX IF NOT EXISTS idx_past_code ON past_incident(response_code);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit(created_at);
`;

export function getDb() {
  if (db) return db;
  mkdirSync(dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(DDL);
  return db;
}

export function closeDb() {
  if (db) { db.close(); db = null; }
}

/** 자동 채번 — 문자 14 고정 (예: INC-260823-004 / RPT-260823-016). dateStr 은 YYMMDD */
export function nextNo(prefix, dateStr) {
  const d = getDb();
  const key = `${prefix}-${dateStr}`;
  d.prepare('INSERT INTO seq(name, value) VALUES(?, 0) ON CONFLICT(name) DO NOTHING').run(key);
  d.prepare('UPDATE seq SET value = value + 1 WHERE name = ?').run(key);
  const { value } = d.prepare('SELECT value FROM seq WHERE name = ?').get(key);
  const no = `${prefix}-${dateStr}-${String(value).padStart(3, '0')}`;
  if (no.length !== 14) throw new Error(`채번 형식 오류(문자 14 아님): ${no}`);
  return no;
}
