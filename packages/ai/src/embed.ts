/**
 * Local, free text embeddings with an open-source multilingual model (runs on CPU, no API key).
 * The model (~120 MB) downloads from Hugging Face on first use and is cached on disk.
 * Default: Xenova/multilingual-e5-small (384 dimensions, ~100 languages incl. Indian languages).
 * e5 models expect "query: " / "passage: " prefixes.
 */
type Extractor = (texts: string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>;

let extractorPromise: Promise<Extractor | null> | null = null;

export const embeddingModel = () => process.env.EMBEDDING_MODEL || "Xenova/multilingual-e5-small";

async function getExtractor(): Promise<Extractor | null> {
  if (process.env.EMBEDDINGS === "off") return null;
  extractorPromise ??= (async () => {
    try {
      const { pipeline } = await import("@huggingface/transformers");
      return (await pipeline("feature-extraction", embeddingModel(), { dtype: "q8" })) as unknown as Extractor;
    } catch (err) {
      console.warn(`[embeddings] model unavailable, continuing without vectors: ${(err as Error).message}`);
      return null;
    }
  })();
  return extractorPromise;
}

export async function embedPassages(texts: string[]): Promise<number[][] | null> {
  const ex = await getExtractor();
  if (!ex) return null;
  const out = await ex(texts.map((t) => `passage: ${t}`), { pooling: "mean", normalize: true });
  return out.tolist();
}

export async function embedQuery(text: string): Promise<number[] | null> {
  const ex = await getExtractor();
  if (!ex) return null;
  const out = await ex([`query: ${text}`], { pooling: "mean", normalize: true });
  return out.tolist()[0] ?? null;
}

/** The text we embed for each movie: titles in all languages + genres + keywords + people + synopsis. */
export function movieEmbeddingText(m: {
  titles: string[];
  genres: string[];
  keywords: string[];
  directors: string[];
  cast: string[];
  language: string | null;
  year: number | null;
  synopsis: string | null;
}): string {
  return [
    m.titles.slice(0, 8).join(" / "),
    m.year ? `(${m.year})` : "",
    m.language ? `Language: ${m.language}.` : "",
    m.genres.length ? `Genres: ${m.genres.join(", ")}.` : "",
    m.keywords.length ? `Themes: ${m.keywords.slice(0, 15).join(", ")}.` : "",
    m.directors.length ? `Directed by ${m.directors.join(", ")}.` : "",
    m.cast.length ? `Starring ${m.cast.slice(0, 5).join(", ")}.` : "",
    m.synopsis ?? "",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}

export const toPgVector = (v: number[]) => `[${v.map((x) => x.toFixed(6)).join(",")}]`;
