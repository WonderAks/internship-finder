import { tokenize } from "./tokenize";

export type Segment = { text: string; hit: boolean };

export const queryTerms = (query: string): Set<string> => new Set(tokenize(query).map((t) => t.term));

/** Splits text into matching and non-matching runs. It compares stems, so "engineer" marks "Engineering". */
export function highlight(text: string, terms: ReadonlySet<string>): Segment[] {
  if (terms.size === 0) return [{ text, hit: false }];
  const segments: Segment[] = [];
  let position = 0;
  for (const token of tokenize(text)) {
    if (!terms.has(token.term)) continue;
    const last = segments.at(-1);
    if (last?.hit && !text.slice(position, token.start).trim()) {
      // Neighbouring matches become one mark, so "machine learning" is highlighted in a single stroke.
      last.text += text.slice(position, token.end);
      position = token.end;
      continue;
    }
    if (token.start > position) segments.push({ text: text.slice(position, token.start), hit: false });
    segments.push({ text: text.slice(token.start, token.end), hit: true });
    position = token.end;
  }
  if (position < text.length) segments.push({ text: text.slice(position), hit: false });
  return segments;
}

const ROLE_HEADING = /(?:about the (?:role|position|job|team|internship)|the role|what you(?:'|’)ll (?:do|be doing)|responsibilities|the opportunity|your (?:role|mission))[^\n]{0,30}\n+/i;

/**
 * A short extract. With a query it is the window with the most different matching terms, otherwise
 * the text after a heading like "About the role", which says more than the company introduction.
 */
export function snippet(text: string, terms: ReadonlySet<string>, length = 190): string {
  let start = 0;
  const hits = terms.size ? tokenize(text).filter((t) => terms.has(t.term)) : [];
  if (hits.length) {
    let best = 0;
    for (let left = 0, right = 0; left < hits.length; left++) {
      while (right < hits.length && hits[right]!.end - hits[left]!.start <= length - 40) right++;
      const distinct = new Set(hits.slice(left, right).map((h) => h.term)).size;
      if (distinct > best) {
        best = distinct;
        start = Math.max(0, hits[left]!.start - 40);
      }
    }
  } else {
    const heading = ROLE_HEADING.exec(text);
    if (heading && text.length - heading.index > length) start = heading.index + heading[0].length;
  }
  // Begin and end on whole words.
  if (start > 0 && /\S/.test(text[start - 1]!)) start += /^\S*\s*/.exec(text.slice(start))![0].length;
  let end = Math.min(text.length, start + length);
  if (end < text.length) end = Math.max(start + 1, text.lastIndexOf(" ", end));
  const body = text.slice(start, end).replace(/\s*•\s*/g, " · ").replace(/\s+/g, " ").replace(/^ ?· /, "").trim();
  return `${start > 0 && hits.length ? "… " : ""}${body}${end < text.length ? " …" : ""}`;
}
