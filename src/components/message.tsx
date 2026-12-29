/** Empty and error states: what happened, and what to do next. */
export function Message({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-sheet px-6 py-12 sm:px-10">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <div className="mt-2 max-w-prose text-muted">{children}</div>
      {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
export const primaryButton = "inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 leading-snug font-semibold text-on-primary transition-[background-color,scale] hover:bg-primary-hover active:scale-[0.98]";
export const secondaryButton = "inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-line-strong bg-sheet px-5 font-semibold transition-colors hover:bg-sunken";
