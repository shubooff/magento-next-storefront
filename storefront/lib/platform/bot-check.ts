import "server-only";

import { checkBotId } from "botid/server";

import { env } from "@/lib/config/env";

/**
 * The bot check inside a Server Action (spec 05, section 3): Vercel BotID's basic check, free on
 * every plan, on Vercel only (`env.botCheck`, D-111). It answers false for a request BotID calls a
 * bot, and for a check that could not run: a misconfiguration must not turn the check off, and the
 * error is logged so it is found. Off Vercel every request passes.
 */
export async function isHuman(action: string): Promise<boolean> {
  if (!env.botCheck) return true;
  try {
    const verification = await checkBotId();
    return !verification.isBot;
  } catch (error) {
    console.error("The bot check could not run; the request is refused", {
      action,
      error: String(error),
    });
    return false;
  }
}
