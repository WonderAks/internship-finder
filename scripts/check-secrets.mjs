/**
 * Fails if a file that Git would publish looks like it holds a secret. Runs before every push and in CI.
 * Checks tracked files, and with --history every version of every file in every commit as well.
 */
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });

const FORBIDDEN_FILES = [/(^|\/)\.env($|\.(?!example$))/, /\.(pem|key|p12|pfx)$/i, /(^|\/)id_(rsa|ed25519|ecdsa)$/, /(^|\/)\.npmrc$/];
const PATTERNS = [
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/],
  ["AWS key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["API key", /\bsk-[A-Za-z0-9_-]{20,}|\bAIza[A-Za-z0-9_-]{35}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["filled-in secret", /\b[A-Z0-9_]*(?:SECRET|TOKEN|API_?KEY|PASSWORD)\b["']?\s*[:=]\s*["'](?!test-|example)[^"'\s$<{]{12,}["']/],
];
// The documented local-only Docker and CI database login. Any other password in a database URL is reported.
const DATABASE_URL = /\bpostgres(?:ql)?:\/\/[^\s:"'@/]+:([^\s"'@]+)@([^\s:"'/]+)/g;
const isLocalLogin = (password, host) => password === "internships" && /^(localhost|127\.0\.0\.1|db)$/.test(host);

const problems = [];
function inspect(name, read) {
  if (FORBIDDEN_FILES.some((p) => p.test(name))) problems.push(`${name}: this kind of file must not be committed`);
  if (/\.(png|ico|webp|jpe?g|woff2?)$/i.test(name) || name.endsWith("package-lock.json")) return;
  const text = read();
  for (const [label, pattern] of PATTERNS) if (pattern.test(text)) problems.push(`${name}: looks like it contains a ${label}`);
  for (const [, password, host] of text.matchAll(DATABASE_URL)) {
    if (!isLocalLogin(password, host) && !/^[<$]/.test(password) && password !== "PASSWORD") problems.push(`${name}: database URL with a password`);
  }
}

const files = git("ls-files", "-z").split("\0").filter(Boolean);
for (const file of files) inspect(file, () => git("show", `:${file}`));

let blobs = 0;
if (process.argv.includes("--history")) {
  const seen = new Set();
  for (const line of git("rev-list", "--objects", "--all").split("\n")) {
    const [hash, ...rest] = line.split(" ");
    const name = rest.join(" ");
    if (!name || seen.has(hash) || git("cat-file", "-t", hash).trim() !== "blob") continue;
    seen.add(hash);
    blobs++;
    inspect(`${name} (${hash.slice(0, 7)})`.replace(/ \(\w+\)$/, ""), () => git("cat-file", "blob", hash));
  }
}

if (problems.length) {
  console.error(`Possible secrets found:\n${[...new Set(problems)].map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`No secrets found in ${files.length} tracked files${blobs ? ` and ${blobs} past versions` : ""}.`);
