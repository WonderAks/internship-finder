import { stem } from "./stemmer";

export type Token = {
  /** The stemmed form stored in the index. */
  term: string;
  /** The word as it appeared, lower-cased. */
  surface: string;
  start: number;
  end: number;
};

const STOPWORDS = new Set(
  ("a an and are as at be been but by can for from has have if in into is it its of on or our that the their " +
    "them they this to us was we were will with you your s t re ve ll").split(" "),
);

/**
 * Words, plus the symbols that matter in tech names: c++, c#, node.js, .net.
 * The multi-word alternatives make spelling variants share one term ("front-end" = "front end" = "frontend").
 */
const TOKEN = /\b(?:front|back)[-\s]end\b|\bfull[-\s]stack\b|\bco[-\s]ops?\b|\.net\b|[\p{L}\p{N}]+(?:\.js\b|\+\+|#)?/gu;

const JOINED: Record<string, string> = { ".net": "dotnet", coops: "coop" };

/** Job postings repeat a small vocabulary, so remembering stems makes building the index much faster. */
const stems = new Map<string, string>();
const MAX_CACHED_STEMS = 50_000;

function cachedStem(word: string): string {
  let result = stems.get(word);
  if (result === undefined) {
    result = stem(word);
    if (stems.size < MAX_CACHED_STEMS) stems.set(word, result);
  }
  return result;
}

export function tokenize(text: string): Token[] {
  const lower = text.toLowerCase();
  // A few characters change length when lower-cased; offsets would then point at the wrong place.
  const source = lower.length === text.length ? lower : text;
  const tokens: Token[] = [];
  for (const match of source.matchAll(TOKEN)) {
    const raw = match[0].toLowerCase();
    const compact = raw.replace(/[-\s]/g, "");
    const surface = JOINED[compact] ?? compact;
    if (STOPWORDS.has(surface)) continue;
    tokens.push({ term: cachedStem(surface), surface, start: match.index, end: match.index + match[0].length });
  }
  return tokens;
}

/** Common student shorthand, spelled out before either search engine sees the query. */
const SHORTHAND: Record<string, string> = {
  swe: "software engineer",
  sde: "software engineer",
  sre: "site reliability engineer",
  ml: "machine learning",
  mle: "machine learning engineer",
  ds: "data science",
  pm: "product manager",
  ux: "user experience",
  js: "javascript",
  ts: "typescript",
  k8s: "kubernetes",
  hr: "human resources",
  fe: "frontend",
  be: "backend",
};

export function expandShorthand(query: string): string {
  return query
    .split(/\s+/)
    .map((word) => (Object.hasOwn(SHORTHAND, word.toLowerCase()) ? SHORTHAND[word.toLowerCase()]! : word))
    .join(" ")
    .trim();
}
