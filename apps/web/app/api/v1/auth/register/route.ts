import { NextResponse } from "next/server";
import { z } from "zod";
import { registerUser } from "@/lib/auth";
import { clientKey, rateLimit } from "@/lib/rate-limit";

const Body = z.object({
  email: z.email().max(320),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
  username: z.string().regex(/^[a-zA-Z0-9_]{3,32}$/, "3 to 32 letters, numbers or underscores."),
  displayName: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  const rl = rateLimit(`register:${clientKey(req)}`, 10, 60 * 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const res = await registerUser(parsed.data);
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 409 });
  return NextResponse.json({ ok: true }, { status: 201 });
}
