import { describe, expect, it } from "vitest";
import { editDistance } from "@/lib/text/edit-distance";
import { decodeEntities, htmlToText } from "@/lib/text/html";
import { stem } from "@/lib/text/stemmer";
import { expandShorthand, tokenize } from "@/lib/text/tokenize";

describe("stem", () => {
  // Examples from Porter's paper, one or more for every step.
  it.each([
    ["caresses", "caress"], ["ponies", "poni"], ["cats", "cat"], ["agreed", "agre"], ["plastered", "plaster"],
    ["motoring", "motor"], ["sing", "sing"], ["conflated", "conflat"], ["hopping", "hop"], ["falling", "fall"],
    ["filing", "file"], ["happy", "happi"], ["sky", "sky"], ["relational", "relat"], ["conditional", "condit"],
    ["digitizer", "digit"], ["triplicate", "triplic"], ["hopeful", "hope"], ["goodness", "good"],
    ["revival", "reviv"], ["adjustment", "adjust"], ["adoption", "adopt"], ["probate", "probat"], ["rate", "rate"],
    ["controll", "control"], ["roll", "roll"],
  ])("%s -> %s", (word, expected) => expect(stem(word)).toBe(expected));

  it("gives related job words one stem", () => {
    expect(new Set(["engineer", "engineers", "engineering", "engineered"].map(stem)).size).toBe(1);
    expect(stem("internship")).not.toBe(stem("internal"));
  });

  it("leaves technical and non-English terms alone", () => {
    for (const word of ["c++", "k8s", "node.js", "münchen", "go"]) expect(stem(word)).toBe(word);
  });
});

describe("tokenize", () => {
  const terms = (text: string) => tokenize(text).map((t) => t.surface);

  it("keeps the symbols in technology names", () => {
    expect(terms("C++, C#, Node.js and .NET")).toEqual(["c++", "c#", "node.js", "dotnet"]);
  });
  it("treats spelling variants as one word", () => {
    expect(terms("front-end front end frontend")).toEqual(["frontend", "frontend", "frontend"]);
    expect(terms("co-op coops")).toEqual(["coop", "coop"]);
  });
  it("drops stopwords and possessives", () => {
    expect(terms("the bachelor's degree of a student")).toEqual(["bachelor", "degree", "student"]);
  });
  it("reports offsets into the original text", () => {
    const text = "Join our Data team";
    const token = tokenize(text).find((t) => t.surface === "data")!;
    expect(text.slice(token.start, token.end)).toBe("Data");
  });
  it("handles empty text and symbols", () => {
    expect(tokenize("")).toEqual([]);
    expect(tokenize("!!! --- ???")).toEqual([]);
  });
});

describe("expandShorthand", () => {
  it("spells out known shorthand only", () => {
    expect(expandShorthand("SWE berlin")).toBe("software engineer berlin");
    expect(expandShorthand("constructor toString")).toBe("constructor toString");
  });
});

describe("editDistance", () => {
  it.each([
    ["python", "python", 0], ["pyhton", "python", 1], ["pythn", "python", 1], ["kitten", "sitting", 3],
  ])("%s / %s = %i", (a, b, expected) => expect(editDistance(a, b, 5)).toBe(expected));
  it("stops early above the limit", () => expect(editDistance("kitten", "sitting", 1)).toBe(2));
});

describe("html", () => {
  it("decodes named, decimal and hex entities, and leaves unknown ones", () => {
    expect(decodeEntities("R&amp;D &#8211; &#x27;hi&#x27; &unknown;")).toBe("R&D – 'hi' &unknown;");
    expect(decodeEntities("&#55296;x")).toBe("x");
  });
  it("turns blocks and lists into readable lines", () => {
    expect(htmlToText("<h2>Role</h2><p>Build <strong>things</strong>.</p><ul><li><p>Ship</p></li><li>Learn</li></ul>")).toBe(
      "Role\n\nBuild things.\n• Ship\n• Learn",
    );
  });
  it("removes scripts with their contents", () => {
    expect(htmlToText("<p>Hi</p><script>alert(1)</script><style>p{}</style>")).toBe("Hi");
  });
});
