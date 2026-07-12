import { cookies } from "next/headers";
import crypto from "crypto";
import { sql, ensureSchema, hasDb } from "../../../../lib/db";

export const dynamic = "force-dynamic";

export async function POST(req) {
  if (!hasDb()) return Response.json({ error: "no_db" }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "bad_email" }, { status: 400 });
  }
  await ensureSchema();
  await sql()`INSERT INTO tf_users (email) VALUES (${email}) ON CONFLICT DO NOTHING`;
  const token = crypto.randomBytes(24).toString("hex");
  await sql()`INSERT INTO tf_sessions (token, email) VALUES (${token}, ${email})`;
  cookies().set("tf_session", token, {
    httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 90,
  });
  return Response.json({ email });
}
