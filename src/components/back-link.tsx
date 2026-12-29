"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

/** Returns to the same results and scroll position; works as a normal link when the page was opened directly. */
export function BackLink() {
  const router = useRouter();
  return (
    <Link
      href="/"
      onClick={(event) => {
        const cameFromHere = window.history.length > 1 && (window as { navigation?: { canGoBack: boolean } }).navigation?.canGoBack;
        if (!cameFromHere || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        router.back();
      }}
      className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-md px-2 font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" />Back to results
    </Link>
  );
}
