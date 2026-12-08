"use client";

import { createBotIdGuard } from "@/lib/cart/bot-id";
import type { BotIdGuard } from "@/lib/cart/bot-id";

// The bot check's client half for this tab, made on first use and shared by every protected form
// (the coupon, sign-in, registration, the reset link; spec 05 section 3, D-111). A browser-only
// registry holding no request data (spec 00 rule 14). Used only on Vercel (`botCheck`).
let botId: BotIdGuard | null = null;

export function botIdGuard(): BotIdGuard {
  botId ??= createBotIdGuard(() => import("botid/client/core"), window);
  return botId;
}
