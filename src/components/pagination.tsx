import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { toQueryString, type Filters } from "@/lib/filters";

/** 1 … 4 [5] 6 … 12 */
export function pageNumbers(page: number, last: number): (number | "gap")[] {
  const shown = [...new Set([1, page - 1, page, page + 1, last])].filter((p) => p >= 1 && p <= last).sort((a, b) => a - b);
  return shown.flatMap((p, i) => {
    const step = p - (shown[i - 1] ?? 0);
    return step === 2 ? [p - 1, p] : step > 2 ? ["gap" as const, p] : [p];
  });
}

export function Pagination({ filters, page, pageCount }: { filters: Filters; page: number; pageCount: number }) {
  if (pageCount <= 1) return null;
  const href = (p: number) => `/${toQueryString({ ...filters, page: p })}#results`;
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-1">
      {page > 1 && <Button asChild variant="ghost" size="sm" className="gap-1 font-medium"><Link href={href(page - 1)} rel="prev"><ChevronLeft aria-hidden /><span className="max-sm:sr-only">Previous</span></Link></Button>}
      {pageNumbers(page, pageCount).map((p, i) => p === "gap"
        ? <span key={`gap${i}`} aria-hidden className="px-1 text-muted-foreground">…</span>
        : (
          <Button key={p} asChild variant={p === page ? "default" : "ghost"} size="sm" className={`min-w-11 px-3 font-medium ${Math.abs(p - page) > 1 && p !== 1 && p !== pageCount ? "max-sm:hidden" : ""}`}>
            <Link href={href(p)} aria-label={`Page ${p}`} aria-current={p === page ? "page" : undefined}>{p}</Link>
          </Button>
        ))}
      {page < pageCount && <Button asChild variant="ghost" size="sm" className="gap-1 font-medium"><Link href={href(page + 1)} rel="next"><span className="max-sm:sr-only">Next</span><ChevronRight aria-hidden /></Link></Button>}
    </nav>
  );
}
