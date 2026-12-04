import { connection } from "next/server";
import { shopDate } from "@/domain/queue";
import { json, serverError } from "@/server/http";
import { boardView } from "@/server/repositories/order";

// Public pickup screen: queue numbers only, never customer names.
export async function GET() {
  await connection();
  try {
    return json(await boardView(shopDate()));
  } catch (e) {
    return serverError(e);
  }
}
