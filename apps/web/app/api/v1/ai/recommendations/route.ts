import { recommend } from "@movyebox/ai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUserId } from "@/lib/auth";
import { clientKey, rateLimit } from "@/lib/rate-limit";

const Body = z.object({ query: z.string().trim().min(2).max(500) });

/** POST /api/v1/ai/recommendations — PRD 5.6-5.8. Members 30/day, guests 10/day. */
export async function POST(req: Request) {
  const userId = await currentUserId();
  const rl = rateLimit(`advisor:${userId ?? clientKey(req)}`, userId ? 30 : 10, 24 * 60 * 60 * 1000);
  if (!rl.ok)
    return NextResponse.json({ error: "You've reached today's Advisor limit. Try again tomorrow." }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Tell me a bit more about what you'd like to watch." }, { status: 400 });
  const result = await recommend(parsed.data.query, { userId });
  return NextResponse.json(result);
}
