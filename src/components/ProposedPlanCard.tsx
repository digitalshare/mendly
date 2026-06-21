import { Check, Pencil } from "lucide-react";
import type { ProposedPlan } from "@/lib/mockData";

type Props = {
  plan: ProposedPlan;
  status: "open" | "confirmed";
  onConfirm: () => void;
  onTweak?: () => void;
};

export function ProposedPlanCard({ plan, status, onConfirm, onTweak }: Props) {
  const confirmed = status === "confirmed";
  return (
    <div className="rounded-2xl bg-oat/80 p-4 ring-1 ring-clay/30 max-w-[92%]">
      <p className="text-[11px] uppercase tracking-wider text-clay">Proposed plan</p>
      <p className="font-companion mt-0.5 text-xl text-pine">{plan.injury}</p>
      <p className="text-sm text-pine/65">
        {plan.phase} · Week {plan.weekOf.current} of {plan.weekOf.total}
      </p>

      <div className="mt-3 space-y-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-pine/55">Exercises</p>
          <ul className="mt-1 space-y-1">
            {plan.exercises.map((e) => (
              <li key={e.name} className="flex items-baseline justify-between gap-3 text-sm text-pine">
                <span>{e.name}</span>
                <span className="tabular-nums text-pine/70">
                  {e.sets} × {e.reps}{e.load ? ` · ${e.load}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-pine/55">Restrictions</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {plan.restrictions.map((r) => (
              <li key={r} className="rounded-full bg-card px-2.5 py-1 text-xs text-pine ring-1 ring-border">{r}</li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-pine/55">Watch for</p>
          <ul className="mt-1 space-y-0.5">
            {plan.thingsToWatch.map((w) => (
              <li key={w} className="text-xs text-pine/70">· {w}</li>
            ))}
          </ul>
        </div>
      </div>

      {confirmed ? (
        <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-moss/15 px-3 py-1.5 text-xs font-medium text-pine ring-1 ring-moss/30">
          <Check className="h-3 w-3 text-moss" /> Tracking this on My Recovery
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-pine px-4 text-sm font-medium text-oat active:scale-[0.97]"
          >
            <Check className="h-4 w-4" /> Looks right — track this
          </button>
          {onTweak && (
            <button
              type="button"
              onClick={onTweak}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-medium text-pine active:scale-[0.97]"
            >
              <Pencil className="h-4 w-4" /> Tweak something
            </button>
          )}
        </div>
      )}
    </div>
  );
}
