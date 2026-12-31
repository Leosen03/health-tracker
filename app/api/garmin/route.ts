import { createHash, timingSafeEqual } from "node:crypto";
import { fail, reply, unauthorized } from "../../../empfang/zugang";
import { logGarmin, runGarmin } from "../../../garmin/lauf";
import { garminReady } from "../../../garmin/schloss";

const hash = (text: string) => createHash("sha256").update(text).digest();

/** Vercel ruft das einmal täglich auf (vercel.json) und weist sich mit CRON_SECRET aus. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) return unauthorized();
  if (!garminReady()) return fail(503, "NOT_CONFIGURED", "GARMIN_SCHLUESSEL fehlt.");
  try {
    return reply(200, await runGarmin());
  } catch (error) {
    logGarmin(error);
    return fail(500, "INTERNAL_ERROR", "Serverfehler.");
  }
}
