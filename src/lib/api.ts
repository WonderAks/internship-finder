import { NextResponse } from "next/server";
import { logger } from "./logger";

export const apiError = (status: number, error: string, details?: unknown) =>
  NextResponse.json({ error, ...(details ? { details } : {}) }, { status, headers: { "Cache-Control": "no-store" } });

/** Logs the real cause and gives the visitor a message without internal details. */
export async function guarded(name: string, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    logger.error("request failed", { route: name, error });
    return apiError(503, "The job database is not available right now. Please try again in a minute.");
  }
}
