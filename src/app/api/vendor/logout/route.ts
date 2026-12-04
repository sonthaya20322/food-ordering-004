import { crossSite, json, serverError } from "@/server/http";
import { endSession } from "@/server/session";

export async function POST(req: Request) {
  const blocked = crossSite(req);
  if (blocked) return blocked;
  try {
    await endSession();
    return json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
