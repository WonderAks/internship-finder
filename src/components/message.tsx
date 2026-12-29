/** Empty and error states: what happened, and what to do next. */
export function Message({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-sheet px-6 py-12 sm:px-10">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <div className="mt-2 max-w-prose text-muted-foreground">{children}</div>
      {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
