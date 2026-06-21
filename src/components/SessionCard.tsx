import { motion } from "framer-motion";
import { Clock, Play } from "lucide-react";
import type { AdaptedExercise } from "@/lib/mockData";
import { BecauseChip } from "./BecauseChip";
import { WithinPlanBadge } from "./WithinPlanBadge";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  title: string;
  estMinutes: number;
  exercises: AdaptedExercise[];
};

export function SessionCard({ title, estMinutes, exercises }: Props) {
  const reduced = useReducedMotion();
  return (
    <section className="rounded-3xl bg-card p-5 shadow-[var(--shadow-lift)] ring-1 ring-border/60 sm:p-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-companion text-2xl text-pine">{title}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-pine/60">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            About {estMinutes} minutes
          </p>
        </div>
        <button
          type="button"
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-oat shadow-[var(--shadow-soft)] transition active:scale-[0.97]"
        >
          <Play className="h-4 w-4 fill-oat" aria-hidden />
          Start
        </button>
      </header>

      <ul className="space-y-3">
        {exercises.map((ex, i) => (
          <motion.li
            key={ex.id}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduced ? 0 : 2.4 + i * 0.12, duration: 0.4, ease: "easeOut" }}
            className="rounded-2xl bg-oat/60 p-4 ring-1 ring-border/50"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-base font-semibold text-pine">{ex.name}</h3>
              <span className="shrink-0 text-sm tabular-nums text-pine/70">
                {ex.sets} × {ex.reps}
                {ex.load ? ` · ${ex.load}` : ""}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <BecauseChip>{ex.becauseIRemembered}</BecauseChip>
              <WithinPlanBadge />
            </div>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}
