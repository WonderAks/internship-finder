import { NextResponse, type NextRequest } from "next/server";
import { apiError, guarded } from "@/lib/api";
import { db } from "@/lib/db";
import { getJob, MAX_SAVED } from "@/lib/jobs";
import { currentVisitor, ensureVisitor } from "@/lib/visitor";

type Context = { params: Promise<{ jobId: string }> };

/** Browsers send this header by themselves; it stops other sites from changing a visitor's list. */
const isCrossSite = (request: NextRequest) => request.headers.get("sec-fetch-site") === "cross-site";

export async function PUT(request: NextRequest, { params }: Context) {
  if (isCrossSite(request)) return apiError(403, "Cross-site requests are not allowed.");
  const { jobId } = await params;
  return guarded("PUT /api/saved", async () => {
    if (!(await getJob(jobId))) return apiError(404, "This internship no longer exists.");
    const visitorHash = await ensureVisitor();
    const key = { visitorHash_jobId: { visitorHash, jobId } };
    if (!(await db().savedJob.findUnique({ where: key })) && (await db().savedJob.count({ where: { visitorHash } })) >= MAX_SAVED) {
      return apiError(409, `You can save up to ${MAX_SAVED} internships. Remove one to make room.`);
    }
    await db().savedJob.upsert({ where: key, create: { visitorHash, jobId }, update: {} });
    return NextResponse.json({ saved: true });
  });
}

export async function DELETE(request: NextRequest, { params }: Context) {
  if (isCrossSite(request)) return apiError(403, "Cross-site requests are not allowed.");
  const { jobId } = await params;
  return guarded("DELETE /api/saved", async () => {
    const visitorHash = await currentVisitor();
    if (visitorHash) await db().savedJob.deleteMany({ where: { visitorHash, jobId } });
    return NextResponse.json({ saved: false });
  });
}
