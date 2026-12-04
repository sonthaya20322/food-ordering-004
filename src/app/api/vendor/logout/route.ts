import { crossSite, json } from "@/server/http";
import { clearSessionCookie } from "@/server/session";

export async function POST(req: Request) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  await clearSessionCookie();
  return json({ ok: true });
}
