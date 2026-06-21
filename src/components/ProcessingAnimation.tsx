import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  /** total duration in ms (default 3500). On complete fires onDone. */
  durationMs?: number;
  onDone?: () => void;
  stages?: string[];
};

const DEFAULT_STAGES = [
  "Scanning pages…",
  "Pulling out dates and dosages…",
  "Cross-checking your plan…",
];

/**
 * On-brand processing animation: a mini recovery-thread that traces itself
 * across a paper-coloured card, with the Clay glow bead travelling along it.
 * Used after a record upload or a visit recording.
 */
export function ProcessingAnimation({ durationMs = 3500, onDone, stages = DEFAULT_STAGES }: Props) {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const perStage = durationMs / stages.length;
    const timers: number[] = [];
    stages.forEach((_, i) => {
      timers.push(window.setTimeout(() => setStage(i), i * perStage));
    });
    timers.push(window.setTimeout(() => onDone?.(), durationMs));
    return () => timers.forEach(window.clearTimeout);
  }, [durationMs, stages, onDone]);

  return (
    <div className="rounded-3xl bg-card p-6 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-clay/15 ring-1 ring-clay/30">
          <span className="font-companion text-base text-clay">M</span>
        </span>
        <div className="min-w-0">
          <p className="font-companion text-base text-pine">Mendly is reading this</p>
          <p className="text-xs text-pine/55">A moment while I go through it carefully.</p>
        </div>
      </div>

      <div className="mt-5 rounded-2xl bg-oat/70 p-4">
        <svg viewBox="0 0 360 80" className="h-20 w-full" aria-hidden>
          <defs>
            <linearGradient id="proc-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--moss)" />
              <stop offset="60%" stopColor="var(--pine)" />
              <stop offset="100%" stopColor="var(--clay)" />
            </linearGradient>
          </defs>
          <path d="M 10 50 C 80 10, 160 80, 240 40 S 340 30, 350 50"
                stroke="var(--moss)" strokeOpacity="0.2" strokeWidth="2" fill="none" />
          <path
            d="M 10 50 C 80 10, 160 80, 240 40 S 340 30, 350 50"
            stroke="url(#proc-grad)" strokeWidth="2.5" strokeLinecap="round" fill="none"
            style={
              reduced
                ? undefined
                : {
                    strokeDasharray: 800,
                    strokeDashoffset: 800,
                    animation: `thread-draw ${durationMs}ms cubic-bezier(0.65,0,0.35,1) forwards`,
                  }
            }
          />
          {!reduced && (
            <circle r="6" fill="var(--clay)">
              <animateMotion
                dur={`${durationMs}ms`}
                repeatCount="1"
                fill="freeze"
                path="M 10 50 C 80 10, 160 80, 240 40 S 340 30, 350 50"
              />
            </circle>
          )}
        </svg>

        <ul className="mt-3 space-y-1.5">
          {stages.map((s, i) => (
            <li
              key={s}
              className="flex items-center gap-2 text-sm transition-opacity duration-300"
              style={{ opacity: i <= stage ? 1 : 0.35 }}
            >
              <span
                className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${
                  i < stage ? "bg-pine text-oat" : i === stage ? "bg-clay text-white" : "bg-border text-pine/40"
                }`}
              >
                {i < stage ? "✓" : "•"}
              </span>
              <span className="text-pine/80">{s}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
