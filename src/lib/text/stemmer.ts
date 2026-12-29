/**
 * Porter stemmer (M.F. Porter, 1980), written from the published algorithm.
 * It strips suffixes in five steps so that "engineer", "engineers" and "engineering" share a stem.
 *
 * `measure` counts vowel-consonant sequences: a word has the form [C](VC)^m[V].
 * Most rules only fire when the remaining stem has a large enough measure.
 */

const isVowelAt = (word: string, i: number): boolean => {
  const ch = word[i];
  if (ch === undefined) return false;
  if ("aeiou".includes(ch)) return true;
  // "y" is a vowel only after a consonant ("sky"), not at the start ("yes") or after a vowel ("toy").
  return ch === "y" && i > 0 && !isVowelAt(word, i - 1);
};

const measure = (stem: string): number => {
  let m = 0;
  let previousWasVowel = false;
  for (let i = 0; i < stem.length; i++) {
    const vowel = isVowelAt(stem, i);
    if (!vowel && previousWasVowel) m++;
    previousWasVowel = vowel;
  }
  return m;
};

const hasVowel = (stem: string): boolean => {
  for (let i = 0; i < stem.length; i++) if (isVowelAt(stem, i)) return true;
  return false;
};

const endsWithDoubleConsonant = (word: string): boolean => {
  const last = word.length - 1;
  return last >= 1 && word[last] === word[last - 1] && !isVowelAt(word, last);
};

/** consonant-vowel-consonant, where the last consonant is not w, x or y ("hop", but not "snow"). */
const endsWithCvc = (word: string): boolean => {
  const last = word.length - 1;
  return (
    last >= 2 &&
    !isVowelAt(word, last) &&
    isVowelAt(word, last - 1) &&
    !isVowelAt(word, last - 2) &&
    !"wxy".includes(word[last]!)
  );
};

type Rule = readonly [suffix: string, replacement: string];

/** Applies the first rule whose suffix matches; the replacement happens only if the measure allows it. */
const applyRules = (word: string, rules: readonly Rule[], minMeasure: number): string => {
  for (const [suffix, replacement] of rules) {
    if (word.endsWith(suffix)) {
      const stem = word.slice(0, -suffix.length);
      return measure(stem) > minMeasure ? stem + replacement : word;
    }
  }
  return word;
};

const STEP_2: readonly Rule[] = [
  ["ational", "ate"], ["tional", "tion"], ["enci", "ence"], ["anci", "ance"], ["izer", "ize"],
  ["abli", "able"], ["alli", "al"], ["entli", "ent"], ["eli", "e"], ["ousli", "ous"],
  ["ization", "ize"], ["ation", "ate"], ["ator", "ate"], ["alism", "al"], ["iveness", "ive"],
  ["fulness", "ful"], ["ousness", "ous"], ["aliti", "al"], ["iviti", "ive"], ["biliti", "ble"],
];
const STEP_3: readonly Rule[] = [
  ["icate", "ic"], ["ative", ""], ["alize", "al"], ["iciti", "ic"], ["ical", "ic"], ["ful", ""], ["ness", ""],
];
const STEP_4 = [
  "ement", "ance", "ence", "able", "ible", "ment", "ant", "ent", "ism", "ate", "iti", "ous", "ive", "ize",
  "ion", "al", "er", "ic", "ou",
] as const;

const step1a = (w: string): string => {
  if (w.endsWith("sses") || w.endsWith("ies")) return w.slice(0, -2);
  if (w.endsWith("ss")) return w;
  return w.endsWith("s") ? w.slice(0, -1) : w;
};

const step1b = (w: string): string => {
  if (w.endsWith("eed")) return measure(w.slice(0, -3)) > 0 ? w.slice(0, -1) : w;
  const suffix = w.endsWith("ed") ? "ed" : w.endsWith("ing") ? "ing" : null;
  if (!suffix) return w;
  const stem = w.slice(0, -suffix.length);
  if (!hasVowel(stem)) return w;
  if (/(at|bl|iz)$/.test(stem)) return stem + "e";
  if (endsWithDoubleConsonant(stem) && !/[lsz]$/.test(stem)) return stem.slice(0, -1);
  if (measure(stem) === 1 && endsWithCvc(stem)) return stem + "e";
  return stem;
};

const step4 = (w: string): string => {
  for (const suffix of STEP_4) {
    if (!w.endsWith(suffix)) continue;
    const stem = w.slice(0, -suffix.length);
    if (suffix === "ion" && !/[st]$/.test(stem)) return w;
    return measure(stem) > 1 ? stem : w;
  }
  return w;
};

const step5 = (w: string): string => {
  let out = w;
  if (out.endsWith("e")) {
    const stem = out.slice(0, -1);
    const m = measure(stem);
    if (m > 1 || (m === 1 && !endsWithCvc(stem))) out = stem;
  }
  if (out.endsWith("ll") && measure(out.slice(0, -1)) > 1) out = out.slice(0, -1);
  return out;
};

export function stem(word: string): string {
  // Short words and terms with symbols, digits or non-English letters ("c++", "k8s") are kept as they are.
  if (word.length <= 2 || !/^[a-z]+$/.test(word)) return word;
  let w = step1b(step1a(word));
  if (w.endsWith("y") && hasVowel(w.slice(0, -1))) w = w.slice(0, -1) + "i";
  w = applyRules(w, STEP_2, 0);
  w = applyRules(w, STEP_3, 0);
  return step5(step4(w));
}
