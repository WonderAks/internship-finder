import { NextResponse } from "next/server";
import { guarded } from "@/lib/api";
import { searchService } from "@/lib/search/service";

export const dynamic = "force-dynamic";

export function GET() {
  return guarded("GET /api/health", async () => {
    const { total, isSample, version } = await searchService().current();
    return NextResponse.json({ status: "ok", jobs: total, sampleData: isSample, dataVersion: version }, { headers: { "Cache-Control": "no-store" } });
  });
}
