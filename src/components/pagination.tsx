import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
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
  const base = "min-h-11 min-w-11 items-center justify-center rounded-md px-3 font-medium transition-colors";
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-1">
      {page > 1 && <Link href={href(page - 1)} rel="prev" className={`flex ${base} gap-1 hover:bg-sunken`}><ChevronLeft aria-hidden className="size-4" /><span className="max-sm:sr-only">Previous</span></Link>}
      {pageNumbers(page, pageCount).map((p, i) => p === "gap"
        ? <span key={`gap${i}`} aria-hidden className="px-1 text-muted">…</span>
        : <Link key={p} href={href(p)} aria-label={`Page ${p}`} aria-current={p === page ? "page" : undefined}
            className={`${p === page ? "flex bg-primary text-on-primary" : Math.abs(p - page) > 1 && p !== 1 && p !== pageCount ? "hidden hover:bg-sunken sm:flex" : "flex hover:bg-sunken"} ${base}`}>{p}</Link>)}
      {page < pageCount && <Link href={href(page + 1)} rel="next" className={`flex ${base} gap-1 hover:bg-sunken`}><span className="max-sm:sr-only">Next</span><ChevronRight aria-hidden className="size-4" /></Link>}
    </nav>
  );
}
