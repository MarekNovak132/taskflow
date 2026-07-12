import { cookies } from "next/headers";
import { sql, ensureSchema, hasDb } from "./db";

export async function getUserEmail() {
  if (!hasDb()) return null;
  const token = cookies().get("tf_session")?.value;
  if (!token) return null;
  await ensureSchema();
  const rows = await sql()`SELECT email FROM tf_sessions WHERE token = ${token}`;
  return rows[0]?.email || null;
}
