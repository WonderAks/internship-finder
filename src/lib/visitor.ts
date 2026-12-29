import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "visitor";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash = (id: string) => createHash("sha256").update(id).digest("hex");

/** Saved jobs belong to a random cookie, so no account is needed. Only its hash reaches the database. */
export async function currentVisitor(): Promise<string | null> {
  const id = (await cookies()).get(COOKIE)?.value;
  return id && UUID.test(id) ? hash(id) : null;
}

export async function ensureVisitor(): Promise<string> {
  const existing = await currentVisitor();
  if (existing) return existing;
  const id = randomUUID();
  (await cookies()).set(COOKIE, id, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365,
    secure: (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://"),
  });
  return hash(id);
}
