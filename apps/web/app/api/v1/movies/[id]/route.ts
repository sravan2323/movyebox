import { getMovie } from "@movyebox/db";
import { NextResponse } from "next/server";

/** GET /api/v1/movies/{id} */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const movie = await getMovie((await params).id);
  if (!movie) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ movie });
}
