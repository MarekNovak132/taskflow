import { neon } from "@neondatabase/serverless";

let _sql = null;
let _ready = false;

export function hasDb() {
  return !!process.env.DATABASE_URL;
}

export function sql() {
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  return _sql;
}

export async function ensureSchema() {
  if (_ready) return;
  const s = sql();
  await s`CREATE TABLE IF NOT EXISTS tf_users (
    email text PRIMARY KEY,
    created_at timestamptz DEFAULT now()
  )`;
  await s`CREATE TABLE IF NOT EXISTS tf_sessions (
    token text PRIMARY KEY,
    email text NOT NULL,
    created_at timestamptz DEFAULT now()
  )`;
  await s`CREATE TABLE IF NOT EXISTS tf_kv (
    key text PRIMARY KEY,
    value text,
    updated_at timestamptz DEFAULT now()
  )`;
  _ready = true;
}
