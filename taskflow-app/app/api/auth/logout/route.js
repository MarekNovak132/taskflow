import { cookies } from "next/headers";
import { sql, ensureSchema, hasDb } from "../../../../lib/db";

export const dynamic = "force-dynamic";

export async function POST() {
  const token = cookies().get("tf_session")?.value;
  if (token && hasDb()) {
    await ensureSchema();
    await sql()`DELETE FROM tf_sessions WHERE token = ${token}`;
  }
  cookies().delete("tf_session");
  return Response.json({ ok: true });
}
