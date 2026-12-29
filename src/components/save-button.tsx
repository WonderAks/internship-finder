"use client";

import { Bookmark } from "lucide-react";
import * as m from "motion/react-m";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Burst } from "./motion";

type Props = { jobId: string; title: string; initiallySaved: boolean; withLabel?: boolean; refreshOnChange?: boolean };

export function SaveButton({ jobId, title, initiallySaved, withLabel = false, refreshOnChange = false }: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState(initiallySaved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saves, setSaves] = useState(0);

  async function toggle() {
    if (busy) return;
    const next = !saved;
    // Show the change at once and take it back if the server refuses.
    setSaved(next);
    if (next) setSaves(saves + 1);
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`/api/saved/${jobId}`, { method: next ? "PUT" : "DELETE" });
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error);
      if (refreshOnChange) router.refresh();
    } catch (cause) {
      setSaved(!next);
      setError((cause instanceof Error && !(cause instanceof TypeError) && cause.message) || "Could not save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative z-10">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={saved}
        aria-label={withLabel ? undefined : `Save ${title}`}
        className={`flex items-center justify-center gap-2 rounded-md transition-[background-color,scale] hover:bg-sunken active:scale-95 ${withLabel ? "min-h-12 w-full border border-line-strong px-5 font-semibold" : "size-11"}`}
      >
        <span className="relative">
          <m.span key={saves} initial={saves > 0 && { scale: 0.5, rotate: -14 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 14 }} className="block">
            <Bookmark aria-hidden className={`size-5 ${saved ? "fill-primary text-primary" : "text-muted"}`} />
          </m.span>
          {saved && saves > 0 && <Burst key={`burst${saves}`} />}
        </span>
        {withLabel && (saved ? "Saved" : "Save")}
      </button>
      <p role="status" className={error ? "absolute right-0 z-20 mt-1 w-56 rounded-md bg-ink px-3 py-2 text-sm text-paper shadow-lg" : "sr-only"}>{error}</p>
    </div>
  );
}
