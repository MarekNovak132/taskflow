import { hasDb } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ok: true, db: hasDb() });
}
