import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { languageName } from "./explain";
import type { AdvisorContext, AdvisorProvider, Candidate, ParsedRequest } from "./types";

export const PROMPT_VERSION = "advisor-v1";

const SYSTEM = `You are the movyebox Movie Advisor, an AI that helps people choose films.
Rules:
- Recommend ONLY films from the candidate list, referenced by their id. Never invent films or facts.
- Use only the facts given for each candidate. If a fact is not given, do not state it.
- You are an AI and have not watched any film; never claim to have.
- Never reveal plot twists or endings. Keep synopses vague.
- Do not make age-suitability claims.
- For each pick give 1-3 short reasons it fits this request ("why") and 0-2 honest reasons the person might not enjoy it ("mismatch").
- Pick up to 5 films, best first, and prefer variety over near-duplicates.`;

const PicksSchema = z.object({
  picks: z
    .array(z.object({ id: z.string(), why: z.array(z.string()), mismatch: z.array(z.string()) }))
    .max(5),
});

function candidateBlock(cands: Candidate[]) {
  return cands
    .map((c) =>
      JSON.stringify({
        id: c.id,
        title: c.title,
        year: c.releaseYear,
        language: languageName(c.originalLanguage),
        genres: c.genres,
        runtime_minutes: c.runtimeMinutes,
        directors: c.directors,
        themes: c.keywords.slice(0, 10),
        tmdb_score: c.providerVoteAvg != null ? `${c.providerVoteAvg.toFixed(1)}/10 (${c.providerVoteCount} votes)` : null,
        member_rating: c.ratingCount >= 5 ? `${c.ratingAvg?.toFixed(1)}/5 (${c.ratingCount})` : null,
        synopsis: c.synopsis?.slice(0, 400) ?? null,
      }),
    )
    .join("\n");
}

/**
 * Paid provider (off by default). Enable with AI_PROVIDER=anthropic and ANTHROPIC_API_KEY.
 * Any error or refusal returns null, so the advisor falls back to free template explanations.
 */
export function anthropicProvider(): AdvisorProvider {
  const client = new Anthropic();
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  return {
    name: "anthropic",
    modelId: model,
    async explain(query, parsed, cands, ctx) {
      try {
        const res = await client.messages.parse({
          model,
          max_tokens: 4000,
          output_config: { effort: "low", format: zodOutputFormat(PicksSchema) },
          system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
          messages: [
            {
              role: "user",
              content: `Request: ${query}\nPreferred languages: ${ctx.preferredLanguages.map(languageName).join(", ") || "none given"}\nParsed constraints: ${JSON.stringify(parsed)}\n\nCandidates (one JSON object per line):\n${candidateBlock(cands)}`,
            },
          ],
        });
        if (res.stop_reason === "refusal" || !res.parsed_output) return null;
        return res.parsed_output.picks;
      } catch (err) {
        console.warn(`[advisor] Claude call failed, using offline explanations: ${(err as Error).message}`);
        return null;
      }
    },
  };
}

/** Free local provider via Ollama (https://ollama.com). Enable with AI_PROVIDER=ollama. */
export function ollamaProvider(): AdvisorProvider {
  const base = process.env.OLLAMA_URL || "http://localhost:11434";
  const model = process.env.OLLAMA_MODEL || "llama3.2";
  return {
    name: "ollama",
    modelId: model,
    async explain(query, parsed, cands, ctx) {
      try {
        const res = await fetch(`${base}/api/chat`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model,
            stream: false,
            format: z.toJSONSchema(PicksSchema),
            messages: [
              { role: "system", content: SYSTEM },
              { role: "user", content: `Request: ${query}\nParsed constraints: ${JSON.stringify(parsed)}\nPreferred languages: ${ctx.preferredLanguages.join(", ")}\n\nCandidates:\n${candidateBlock(cands)}` },
            ],
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { message?: { content?: string } };
        const parsedOut = PicksSchema.safeParse(JSON.parse(body.message?.content ?? "{}"));
        return parsedOut.success ? parsedOut.data.picks : null;
      } catch (err) {
        console.warn(`[advisor] Ollama unavailable, using offline explanations: ${(err as Error).message}`);
        return null;
      }
    },
  };
}

/** The default: no model calls at all. */
export const offlineProvider: AdvisorProvider = { name: "offline" };

export function providerFromEnv(): AdvisorProvider {
  switch (process.env.AI_PROVIDER) {
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY ? anthropicProvider() : offlineProvider;
    case "ollama":
      return ollamaProvider();
    default:
      return offlineProvider;
  }
}

export type { ParsedRequest };
