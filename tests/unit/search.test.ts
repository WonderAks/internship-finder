import { describe, expect, it } from "vitest";
import { LruCache } from "@/lib/lru-cache";
import { InvertedIndex } from "@/lib/search/inverted-index";
import { TopK } from "@/lib/search/top-k";

const index = (docs: Record<string, string>) =>
  new InvertedIndex(
    Object.entries(docs).map(([id, body]) => ({ id, fields: { body }, meta: { id } })),
    { fields: { body: { weight: 1, b: 0.75 } }, k1: 1.2 },
  );

describe("BM25", () => {
  it("matches a hand-written BM25 calculation when there is one field", () => {
    const docs = { a: "python python data", b: "python web server code", c: "java web" };
    const hits = index(docs).search("python data", { mode: "any" }).hits;
    const avg = (3 + 4 + 2) / 3;
    const idf = (df: number) => Math.log(1 + (3 - df + 0.5) / (df + 0.5));
    const part = (tf: number, len: number, df: number) =>
      (idf(df) * tf * 2.2) / (tf + 1.2 * (1 - 0.75 + (0.75 * len) / avg));
    expect(hits.map((h) => h.id)).toEqual(["a", "b"]);
    expect(hits[0]!.score).toBeCloseTo(part(2, 3, 2) + part(1, 3, 1), 5);
    expect(hits[1]!.score).toBeCloseTo(part(1, 4, 2), 5);
  });

  it("ranks rare terms above common ones", () => {
    const idx = index({ a: "rust engineer", b: "engineer", c: "engineer" });
    expect(idx.idf("rust")).toBeGreaterThan(idx.idf("engin"));
  });

  it("ranks a title match above a body match", () => {
    const idx = new InvertedIndex(
      [
        { id: "body", fields: { title: "analyst", body: "uses design" }, meta: null },
        { id: "title", fields: { title: "design", body: "makes screens" }, meta: null },
      ],
      { fields: { title: { weight: 4, b: 0.3 }, body: { weight: 1, b: 0.75 } } },
    );
    expect(idx.search("design").hits.map((h) => h.id)).toEqual(["title", "body"]);
  });

  it("requires every term in all mode and one in any mode", () => {
    const idx = index({ a: "python data", b: "python", c: "data", d: "sales" });
    expect(idx.search("python data").hits.map((h) => h.id)).toEqual(["a"]);
    expect(idx.search("python data", { mode: "any" }).total).toBe(3);
    expect(idx.search("python zzzz").total).toBe(0);
    expect(idx.search("python zzzz", { mode: "any" }).total).toBe(2);
  });

  it("pages without gaps or repeats and counts filtered totals", () => {
    const idx = index(Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`d${i}`, `python ${"x ".repeat(i)}`])));
    const pages = [0, 10, 20].flatMap((offset) => idx.search("python", { offset, limit: 10 }).hits.map((h) => h.id));
    expect(new Set(pages).size).toBe(25);
    expect(idx.search("python", { filter: (m) => m.id === "d3" })).toMatchObject({ total: 1, hits: [{ id: "d3" }] });
  });

  it("breaks ties with the given order", () => {
    const idx = index({ a: "python", b: "python" });
    expect(idx.search("python", { tieBreak: (x, y) => y.id.localeCompare(x.id) }).hits.map((h) => h.id)).toEqual(["b", "a"]);
  });

  it("corrects typos and shows a readable word", () => {
    const out = index({ a: "engineering analysts", b: "analysts" }).search("analsyts");
    expect(out.total).toBe(2);
    expect(out.corrections).toEqual([{ from: "analsyts", to: "analysts" }]);
    expect(index({ a: "java" }).search("jva").total).toBe(0);
  });

  it("copes with empty indexes and queries", () => {
    expect(index({}).search("python")).toEqual({ hits: [], total: 0, corrections: [] });
    expect(index({ a: "python" }).search("the of !!").total).toBe(0);
  });
});

describe("TopK", () => {
  it("agrees with a full sort on random input", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) % 1000;
    for (let round = 0; round < 50; round++) {
      const values = Array.from({ length: 200 }, random);
      const top = new TopK<number>(15, (a, b) => b - a);
      values.forEach((v) => top.push(v));
      expect(top.toSortedArray()).toEqual(values.toSorted((a, b) => b - a).slice(0, 15));
    }
  });
  it("keeps nothing when k is 0", () => {
    const top = new TopK<number>(0, (a, b) => a - b);
    top.push(1);
    expect(top.toSortedArray()).toEqual([]);
  });
});

describe("LruCache", () => {
  it("evicts the least recently used entry", () => {
    const cache = new LruCache<number>(2, 1000);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a");
    cache.set("c", 3);
    expect([cache.get("a"), cache.get("b"), cache.get("c")]).toEqual([1, undefined, 3]);
  });
  it("expires entries", () => {
    let now = 0;
    const cache = new LruCache<number>(2, 100, () => now);
    cache.set("a", 1);
    now = 100;
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});
