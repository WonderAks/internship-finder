import { editDistance } from "../text/edit-distance";
import { tokenize } from "../text/tokenize";
import { TopK } from "./top-k";

export type FieldConfig = {
  /** How much one occurrence in this field counts compared with the others. */
  weight: number;
  /** Length normalisation from 0 (ignore length) to 1 (fully penalise long fields). */
  b: number;
};

export type IndexOptions<F extends string> = {
  fields: Record<F, FieldConfig>;
  /** Term-frequency saturation: higher means repeated words keep adding to the score for longer. */
  k1?: number;
};

export type IndexDocument<F extends string, M> = { id: string; fields: Record<F, string>; meta: M };

export type SearchOptions<M> = {
  /** "all" requires every query term, "any" requires at least one. */
  mode?: "all" | "any";
  offset?: number;
  limit?: number;
  filter?: (meta: M) => boolean;
  /** Orders documents with equal scores. */
  tieBreak?: (a: M, b: M) => number;
};

export type Hit = { id: string; score: number };
export type Correction = { from: string; to: string };
export type SearchOutcome = { hits: Hit[]; total: number; corrections: Correction[] };

type Posting = {
  /** Document numbers in increasing order. */
  docs: Uint32Array;
  /** Field-weighted, length-normalised term frequency, computed once when the index is built. */
  tf: Float32Array;
};

/**
 * An immutable in-memory inverted index ranked with BM25F, the multi-field form of BM25:
 *
 *   tf(t, d)    = sum over fields f of  weight_f * count(t, d, f) / (1 - b_f + b_f * len(d, f) / avgLen_f)
 *   idf(t)      = ln(1 + (N - df + 0.5) / (df + 0.5))
 *   score(q, d) = sum over terms t of  idf(t) * tf * (k1 + 1) / (tf + k1)
 *
 * With one field of weight 1 this is exactly BM25 (there is a test for that).
 */
export class InvertedIndex<F extends string, M> {
  private readonly postings = new Map<string, Posting>();
  private readonly ids: string[];
  private readonly metas: M[];
  private readonly k1: number;
  /** The most common spelling of each stem, so corrections show "python" and not a stem. */
  private readonly surfaces = new Map<string, string>();
  /** Terms by first letter: a correction never changes it, which keeps the vocabulary scan short. */
  private readonly termsByInitial = new Map<string, string[]>();

  constructor(documents: readonly IndexDocument<F, M>[], options: IndexOptions<F>) {
    this.k1 = options.k1 ?? 1.2;
    this.ids = documents.map((d) => d.id);
    this.metas = documents.map((d) => d.meta);

    const names = Object.keys(options.fields) as F[];
    const lengths = names.map(() => new Uint32Array(documents.length));
    // term -> flat [doc, field, count] triples, in document order
    const raw = new Map<string, number[]>();
    const spellings = new Map<string, Map<string, number>>();

    documents.forEach((document, doc) => {
      names.forEach((name, field) => {
        const counts = new Map<string, number>();
        const tokens = tokenize(document.fields[name]);
        lengths[field]![doc] = tokens.length;
        for (const { term, surface } of tokens) {
          counts.set(term, (counts.get(term) ?? 0) + 1);
          let forms = spellings.get(term);
          if (!forms) spellings.set(term, (forms = new Map()));
          forms.set(surface, (forms.get(surface) ?? 0) + 1);
        }
        for (const [term, count] of counts) {
          let triples = raw.get(term);
          if (!triples) raw.set(term, (triples = []));
          triples.push(doc, field, count);
        }
      });
    });

    const averages = lengths.map((l) => l.reduce((sum, n) => sum + n, 0) / Math.max(1, documents.length));
    for (const [term, triples] of raw) {
      const docs: number[] = [];
      const tf: number[] = [];
      for (let i = 0; i < triples.length; i += 3) {
        const doc = triples[i]!;
        const field = triples[i + 1]!;
        const { weight, b } = options.fields[names[field]!];
        const norm = 1 - b + (b * lengths[field]![doc]!) / (averages[field]! || 1);
        const value = (weight * triples[i + 2]!) / norm;
        if (docs[docs.length - 1] === doc) tf[tf.length - 1]! += value;
        else {
          docs.push(doc);
          tf.push(value);
        }
      }
      this.postings.set(term, { docs: Uint32Array.from(docs), tf: Float32Array.from(tf) });
      const initial = term[0]!;
      const group = this.termsByInitial.get(initial);
      if (group) group.push(term);
      else this.termsByInitial.set(initial, [term]);
      const [surface] = [...spellings.get(term)!].reduce((best, form) => (form[1] > best[1] ? form : best));
      this.surfaces.set(term, surface);
    }
  }

  get size(): number {
    return this.ids.length;
  }

  get termCount(): number {
    return this.postings.size;
  }

  idf(term: string): number {
    const df = this.postings.get(term)?.docs.length ?? 0;
    return Math.log(1 + (this.size - df + 0.5) / (df + 0.5));
  }

  search(query: string, options: SearchOptions<M> = {}): SearchOutcome {
    const { mode = "all", offset = 0, limit = 20, filter, tieBreak } = options;
    const { terms, corrections, unknown } = this.resolveTerms(query);
    if (terms.length === 0 || (mode === "all" && unknown > 0)) return { hits: [], total: 0, corrections };

    // Term-at-a-time scoring: walk each posting list once and add to per-document accumulators.
    const scores = new Float64Array(this.size);
    const matched = new Uint8Array(this.size);
    const touched: number[] = [];
    // Rarest first. In "all" mode only documents that already matched every earlier term can still qualify.
    const lists = terms
      .map((term) => ({ idf: this.idf(term), posting: this.postings.get(term)! }))
      .sort((a, b) => a.posting.docs.length - b.posting.docs.length);
    lists.forEach(({ idf, posting }, position) => {
      const { docs, tf } = posting;
      for (let i = 0; i < docs.length; i++) {
        const doc = docs[i]!;
        if (mode === "all" && matched[doc] !== position) continue;
        if (matched[doc] === 0) touched.push(doc);
        matched[doc]!++;
        scores[doc]! += (idf * tf[i]! * (this.k1 + 1)) / (tf[i]! + this.k1);
      }
    });

    const required = mode === "all" ? lists.length : 1;
    const top = new TopK<number>(offset + limit, (a, b) => {
      const byScore = scores[b]! - scores[a]!;
      // Scores that differ only by rounding count as equal, so that ties are broken predictably.
      if (Math.abs(byScore) > 1e-9) return byScore;
      return tieBreak?.(this.metas[a]!, this.metas[b]!) || a - b;
    });
    let total = 0;
    for (const doc of touched) {
      if (matched[doc]! < required) continue;
      if (filter && !filter(this.metas[doc]!)) continue;
      total++;
      top.push(doc);
    }
    const hits = top.toSortedArray().slice(offset).map((doc) => ({ id: this.ids[doc]!, score: scores[doc]! }));
    return { hits, total, corrections };
  }

  /** Maps query words to indexed terms, and replaces likely typos with the closest known term. */
  private resolveTerms(query: string): { terms: string[]; corrections: Correction[]; unknown: number } {
    const terms = new Set<string>();
    const corrections: Correction[] = [];
    let unknown = 0;
    for (const { term, surface } of tokenize(query)) {
      if (this.postings.has(term)) {
        terms.add(term);
        continue;
      }
      const suggestion = this.closestTerm(term);
      if (suggestion) {
        terms.add(suggestion);
        corrections.push({ from: surface, to: this.surfaces.get(suggestion) ?? suggestion });
      } else unknown++;
    }
    return { terms: [...terms].slice(0, 255), corrections, unknown };
  }

  private closestTerm(term: string): string | null {
    // Short words have too many neighbours to guess, and numbers are never typos.
    if (term.length < 4 || /\d/.test(term)) return null;
    const max = term.length >= 8 ? 2 : 1;
    let best: string | null = null;
    let bestDistance = max + 1;
    let bestFrequency = 0;
    for (const candidate of this.termsByInitial.get(term[0]!) ?? []) {
      const distance = editDistance(term, candidate, Math.min(max, bestDistance));
      const frequency = this.postings.get(candidate)!.docs.length;
      if (distance < bestDistance || (distance === bestDistance && distance <= max && frequency > bestFrequency)) {
        best = candidate;
        bestDistance = distance;
        bestFrequency = frequency;
      }
    }
    return bestDistance <= max ? best : null;
  }
}
