/**
 * Decides whether a posting is an internship by adding up weighted evidence.
 * Rules instead of a trained model: the vocabulary is small, every decision can be explained,
 * and a mistake is fixed by editing one line and adding one test case.
 */
export type ClassifierInput = { title: string; commitment?: string | null; labels?: string[]; description?: string };
export type Classification = { isInternship: boolean; score: number; reasons: string[] };

export const THRESHOLD = 5;
const MIN_DECLARED = 3;

type Rule = { reason: string; pattern: RegExp; weight: number };

const TITLE: Rule[] = [
  // \b on both sides keeps out "internal", "international", "internals" and "internist".
  { reason: "title says intern", pattern: /\b(?:interns?|internships?|co-?ops?)\b/i, weight: 6 },
  { reason: "title uses a non-English word for intern",
    pattern: /\b(?:praktik(?:um|ant(?:in)?)|werkstudent(?:in)?|stagiaires?|stage (?:de|en|d')|tirocinio|pr[aá]cticas|becari[oa]|est[aá]gi[oa]|stagiair)\b/iu, weight: 6 },
  { reason: "title names a student role",
    pattern: /\b(?:working student|student (?:researcher|worker|assistant|developer|engineer)|industrial placement|placement (?:student|year)|year in industry|summer (?:analyst|associate|placement|scholar|student))\b/i, weight: 6 },
  { reason: "title mentions a fellowship, trainee or seasonal programme",
    pattern: /\b(?:fellow(?:ship)?|trainee(?:ship)?|(?:summer|winter|spring|fall|autumn) 20\d\d)\b/i, weight: 2 },
  // The job is about interns; the person hired is not one.
  { reason: "role manages or recruits interns",
    pattern: /\b(?:interns?|internships?|co-?op)\b.{0,24}\b(?:recruit(?:er|ing|ment)|coordinator|program(?:me)? (?:manager|lead|director|specialist|coordinator)|supervisor|mentor)\b|\b(?:recruiter|coordinator|head|director|lead|manager|supervisor|mentor)\b\s*(?:,|-|–|of|for)\s*(?:\w+ ){0,2}(?:interns?|internships?|co-?ops?)\b(?! (?:20|\())/i, weight: -8 },
  { reason: "title names a senior level",
    pattern: /^\s*(?:senior|sr\.?|staff|principal|director|head|vp|vice president|chief)\b/i, weight: -6 },
  { reason: "co-op here means a cooperative or a game mode",
    pattern: /\bco-?op\b.{0,12}\b(?:games?|mode|shooter|members?|marketing|housing)\b/i, weight: -6 },
];

const COMMITMENT: Rule[] = [
  { reason: "employment type is internship",
    pattern: /\b(?:intern(?:ship)?s?|co-?op|working student|werkstudent|praktikum|placement|stage)\b/i, weight: 5 },
  { reason: "employment type is permanent", pattern: /\b(?:full[- ]?time|permanent|regular)\b/i, weight: -1 },
];

const LABEL: Rule[] = [
  { reason: "filed under internships", pattern: /\b(?:interns?|internships?|co-?ops?)\b/i, weight: 3 },
  { reason: "filed under university recruiting",
    pattern: /\b(?:university|campus|early (?:career|talent)|students?)\b/i, weight: 1 },
];

const DESCRIPTION: Rule[] = [
  { reason: "text describes an internship",
    pattern: /\b(?:this|our|the|summer|paid|\d+[- ]week) (?:\w+ ){0,2}(?:internship|co-?op)\b|\bas an? (?:\w+ ){0,4}intern\b/i, weight: 2 },
  { reason: "asks for current students",
    pattern: /\b(?:currently (?:enrolled|pursuing|studying)|(?:enrolled|pursuing) (?:in )?an? .{0,40}(?:degree|bachelor|master|ph\.?d)|return(?:ing)? to (?:school|university|studies)|penultimate year|expected graduation)\b/i, weight: 2 },
  { reason: "asks for years of experience",
    pattern: /\b(?:[3-9]|1\d)\+? ?(?:-|–|to)? ?\d* ?\+? years(?:'|’)? (?:of )?(?:\w+ ){0,4}experience\b/i, weight: -2 },
];

function add(rules: Rule[], text: string | null | undefined, reasons: string[]): number {
  if (!text) return 0;
  let score = 0;
  for (const { reason, pattern, weight } of rules) {
    if (!pattern.test(text)) continue;
    score += weight;
    reasons.push(`${reason} (${weight > 0 ? "+" : ""}${weight})`);
  }
  return score;
}

/** A title this clear is trusted over boilerplate such as "our founders have 20 years of experience". */
const CLEAR_TITLE = 6;

export function classify({ title, commitment, labels = [], description }: ClassifierInput): Classification {
  const reasons: string[] = [];
  const titleScore = add(TITLE, title, reasons);
  // What the company itself says the job is: its title, employment type and category.
  const declared = titleScore + add(COMMITMENT, commitment, reasons) + add(LABEL, labels.join(" | "), reasons);
  const descriptionScore = add(titleScore >= CLEAR_TITLE ? DESCRIPTION.filter((r) => r.weight > 0) : DESCRIPTION, description, reasons);
  const score = declared + descriptionScore;
  // Description text can tip a close call but never decide alone: graduate jobs and events mention internships too.
  return { isInternship: score >= THRESHOLD && declared >= MIN_DECLARED, score, reasons };
}
