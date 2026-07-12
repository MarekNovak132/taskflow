import { getUserEmail } from "../../../../lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const email = await getUserEmail();
  return Response.json({ email });
}
