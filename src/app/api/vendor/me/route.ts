import { json, requireVendor } from "@/server/http";

export async function GET() {
  const auth = await requireVendor();
  if (!auth.ok) return auth.res;
  return json({ username: auth.session.username });
}
