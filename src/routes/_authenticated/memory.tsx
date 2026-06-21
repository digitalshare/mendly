import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookHeart, Stethoscope } from "lucide-react";
import { listVisitSummaries } from "@/lib/visitloop.functions";

export const Route = createFileRoute("/_authenticated/memory")({
  head: () => ({ meta: [{ title: "Memory — Mendly" }] }),
  component: Memory,
});

function Memory() {
  const list = useServerFn(listVisitSummaries);
  const { data, isLoading } = useQuery({
    queryKey: ["visit-summaries"],
    queryFn: () => list(),
  });
  const visits = data?.visits ?? [];

  return (
    <div className="space-y-6">
      <header>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-clay/10 px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-clay ring-1 ring-clay/30">
          <BookHeart className="h-3 w-3" /> What I remember
        </p>
        <h1 className="font-companion mt-2 text-3xl text-pine">Your recovery, day by day</h1>
        <p className="mt-1 text-sm text-pine/65">
          Sessions and doctor visits, gathered into one thread.
        </p>
      </header>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-companion text-xl text-pine">Doctor visits</h2>
          <Link to="/visits" className="text-xs font-medium text-pine/60 underline-offset-4 hover:text-pine hover:underline">
            Log a visit
          </Link>
        </div>
        <ul className="space-y-2">
          {visits.map((v) => (
            <li key={v.id} className="rounded-2xl bg-card p-4 ring-1 ring-border/60">
              <div className="flex items-center gap-2 text-xs text-pine/55">
                <Stethoscope className="h-3.5 w-3.5 text-clay" />
                {new Date(v.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
              </div>
              <p className="mt-1.5 text-sm font-medium text-pine">{v.title}</p>
              <p className="mt-0.5 text-xs text-pine/65">{v.pointer}</p>
              {v.transcriptExcerpt && (
                <p className="mt-2 line-clamp-3 text-xs italic text-pine/55">"{v.transcriptExcerpt}"</p>
              )}
            </li>
          ))}
          {!isLoading && visits.length === 0 && (
            <li className="rounded-3xl bg-card p-6 text-sm text-pine/65 ring-1 ring-border/60">
              Your recovery story will appear here as you go.
            </li>
          )}
          {isLoading && (
            <li className="rounded-3xl bg-card p-6 text-sm text-pine/45 ring-1 ring-border/60">
              Loading your visits…
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
