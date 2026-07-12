import { sql, ensureSchema, hasDb } from "../../../../lib/db";
import { getUserEmail } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

async function guard() {
  if (!hasDb()) return { err: Response.json({ error: "no_db" }, { status: 503 }) };
  const email = await getUserEmail();
  if (!email) return { err: Response.json({ error: "unauthorized" }, { status: 401 }) };
  return { email };
}

export async function GET(req, { params }) {
  const g = await guard();
  if (g.err) return g.err;
  await ensureSchema();
  const rows = await sql()`SELECT key, value FROM tf_kv WHERE key = ${params.key}`;
  if (!rows[0]) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(rows[0]);
}

export async function PUT(req, { params }) {
  const g = await guard();
  if (g.err) return g.err;
  const body = await req.json().catch(() => ({}));
  const value = typeof body.value === "string" ? body.value : JSON.stringify(body.value ?? "");
  if (value.length > 8 * 1024 * 1024) {
    return Response.json({ error: "too_large" }, { status: 413 });
  }
  await ensureSchema();
  await sql()`INSERT INTO tf_kv (key, value, updated_at) VALUES (${params.key}, ${value}, now())
    ON CONFLICT (key) DO UPDATE SET value = ${value}, updated_at = now()`;
  return Response.json({ key: params.key, ok: true });
}

export async function DELETE(req, { params }) {
  const g = await guard();
  if (g.err) return g.err;
  await ensureSchema();
  await sql()`DELETE FROM tf_kv WHERE key = ${params.key}`;
  return Response.json({ key: params.key, deleted: true });
}
