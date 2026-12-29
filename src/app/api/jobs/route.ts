import { NextResponse, type NextRequest } from "next/server";
import { apiError, guarded } from "@/lib/api";
import { parseFilters } from "@/lib/filters";
import { searchService } from "@/lib/search/service";

export function GET(request: NextRequest) {
  return guarded("GET /api/jobs", async () => {
    const params: Record<string, string[]> = {};
    for (const [key, value] of request.nextUrl.searchParams) (params[key] ??= []).push(value);
    const filters = parseFilters(params);
    if (!filters.success) {
      const details = filters.error.issues.map((i) => ({ field: String(i.path[0] ?? ""), message: i.message }));
      return apiError(400, "Some search options are not valid.", details);
    }
    const result = await searchService().search({ ...filters.data, shareableOnly: true });
    // The same for every visitor, so a CDN may keep it for a minute and refresh it in the background.
    return NextResponse.json(result, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  });
}
