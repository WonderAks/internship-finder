import { Message } from "@/components/message";
import { agoLabel, plural, PROVIDER_LABELS } from "@/lib/format";
import { getRefreshStatus } from "@/lib/jobs";

export const metadata = { title: "Sources" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; color: string }> = {
  SUCCESS: { label: "Up to date", color: "text-good" },
  PARTIAL: { label: "Partly read", color: "text-warn" },
  FAILED: { label: "Not reachable", color: "text-bad" },
};

export default async function SourcesPage() {
  const { lastRefresh, sources } = await getRefreshStatus();
  const kept = sources.reduce((n, s) => n + s.kept - s.duplicates, 0);
  const fetched = sources.reduce((n, s) => n + s.fetched, 0);
  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Where the internships come from</h1>
      <div className="mt-3 mb-8 max-w-prose space-y-3 text-muted-foreground">
        <p>
          Companies publish their openings through services such as Greenhouse, Lever, Ashby and Workable. We read those public job boards on a schedule, keep only the internships in India and link you to the original posting.
        </p>
        <p>
          Remote internships from many more companies are sourced from <a href="https://himalayas.app" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-4">Himalayas</a>. A role that we also find on the company’s own board is shown once.
        </p>
        {lastRefresh && (
          <p>Last refresh {agoLabel(lastRefresh)}: {plural(fetched, "posting")} read from {plural(sources.length, "board")}, {plural(kept, "internship")} found in India.</p>
        )}
      </div>
      {sources.length === 0 ? (
        <Message title="No refresh has run yet"><p>Until the job boards have been read, the search shows sample postings that are clearly marked.</p></Message>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-sheet" tabIndex={0} role="region" aria-label="Job boards">
          <table className="w-full text-left text-[0.9375rem]">
            <thead className="border-b border-line text-sm text-muted-foreground">
              <tr>
                {["Company", "Provider", "Status"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-medium first:pl-5">{h}</th>)}
                {["Postings", "Internships", "Checked"].map((h) => <th key={h} scope="col" className="px-4 py-3 text-right font-medium last:pr-5">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {sources.toSorted((a, b) => a.company.localeCompare(b.company)).map((s) => (
                <tr key={s.id} className="border-b border-line last:border-b-0">
                  <th scope="row" className="py-3 pr-4 pl-5 font-semibold whitespace-nowrap">{s.company}</th>
                  <td className="px-4 py-3">{PROVIDER_LABELS[s.provider]}</td>
                  <td className={`px-4 py-3 font-medium whitespace-nowrap ${STATUS[s.status]?.color}`}>{STATUS[s.status]?.label}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.fetched.toLocaleString("en")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.kept - s.duplicates}</td>
                  <td className="py-3 pr-5 pl-4 text-right whitespace-nowrap text-muted-foreground">{agoLabel(s.finishedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
