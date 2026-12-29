import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Source } from "./types";

const sourceSchema = z.object({
  provider: z.enum(["greenhouse", "lever"]),
  // The board goes into a URL path, so only the characters that real board names use are allowed.
  board: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/, "use letters, numbers, - and _ only"),
  company: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
});
const fileSchema = z.object({ sources: z.array(sourceSchema).min(1) });

export function parseSources(input: unknown): Source[] {
  const { sources } = fileSchema.parse(input);
  const seen = new Set<string>();
  for (const { provider, board } of sources) {
    const key = `${provider}:${board.toLowerCase()}`;
    if (seen.has(key)) throw new Error(`Source ${key} is listed twice`);
    seen.add(key);
  }
  return sources
    .filter((s) => s.enabled)
    .map(({ provider, board, company }) => ({ provider: provider === "lever" ? "LEVER" : "GREENHOUSE", board, company }));
}

export async function loadSources(): Promise<Source[]> {
  const file = process.env.SOURCES_FILE || path.join(process.cwd(), "config", "sources.json");
  try {
    return parseSources(JSON.parse(await readFile(/* turbopackIgnore: true */ file, "utf8")));
  } catch (error) {
    const detail = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
    throw new Error(`Could not load job sources from ${file}: ${detail}`);
  }
}
