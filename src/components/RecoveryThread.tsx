import { useId, useMemo } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Bead = {
  /** 0–1 along the path */
  t: number;
  state: "past" | "today" | "future";
  label?: string;
};

type Props = {
  beads: Bead[];
  /** Render variant: "hero" for landing, "compact" for in-app cards */
  variant?: "hero" | "compact";
  className?: string;
};

/**
 * The signature element: a single continuous SVG path that draws itself
 * in on first paint, with beads representing past, today, and future
 * recovery sessions.
 */
export function RecoveryThread({ beads, variant = "compact", className }: Props) {
  const reduced = useReducedMotion();
  const gradId = useId();

  const { width, height, d } = useMemo(() => {
    if (variant === "hero") {
      return {
        width: 720,
        height: 180,
        // gentle S-curve that breathes vertically
        d: "M 20 110 C 140 30, 220 180, 360 100 S 600 30, 700 90",
      };
    }
    return {
      width: 520,
      height: 80,
      d: "M 16 50 C 90 10, 160 80, 240 42 S 380 18, 504 50",
    };
  }, [variant]);

  // Resolve point along the path for bead placement.
  // We use a pre-sampled set of stops along an analytic approximation.
  // For simplicity, interpolate along straight chord stops.
  // (Visually close enough for the staggered bead presentation.)
  const beadPoints = useMemo(() => {
    const stops =
      variant === "hero"
        ? [
            [20, 110], [120, 70], [220, 130], [320, 95],
            [420, 65], [520, 75], [620, 60], [700, 90],
          ]
        : [
            [16, 50], [80, 28], [150, 60], [220, 40],
            [290, 30], [360, 40], [430, 50], [504, 50],
          ];
    return beads.map((b) => {
      const idx = Math.min(stops.length - 1, Math.max(0, Math.round(b.t * (stops.length - 1))));
      return { x: stops[idx][0], y: stops[idx][1], ...b };
    });
  }, [beads, variant]);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--moss)" />
          <stop offset="60%" stopColor="var(--pine)" />
          <stop offset="100%" stopColor="var(--clay)" />
        </linearGradient>
      </defs>

      {/* faint background trail */}
      <path d={d} stroke="var(--moss)" strokeOpacity={0.18} strokeWidth={2} fill="none" />

      {/* main thread — draws in on mount */}
      <path
        d={d}
        stroke={`url(#${gradId})`}
        strokeWidth={2.5}
        strokeLinecap="round"
        fill="none"
        style={
          reduced
            ? undefined
            : {
                strokeDasharray: 1600,
                strokeDashoffset: 1600,
                animation: "thread-draw 2200ms cubic-bezier(0.65, 0, 0.35, 1) forwards",
              }
        }
      />

      {beadPoints.map((p, i) => {
        const isToday = p.state === "today";
        const isFuture = p.state === "future";
        const fill = isToday ? "var(--clay)" : isFuture ? "transparent" : "var(--pine)";
        const stroke = isFuture ? "var(--moss)" : "transparent";
        const r = isToday ? 7 : 5;
        return (
          <motion.g
            key={i}
            initial={reduced ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: reduced ? 0 : 1.4 + i * 0.08, type: "spring", stiffness: 220, damping: 18 }}
            style={{ transformBox: "fill-box", transformOrigin: "center" }}
          >
            {isToday && (
              <circle
                cx={p.x}
                cy={p.y}
                r={r + 6}
                fill="var(--clay)"
                opacity={0.25}
              >
                {!reduced && (
                  <animate
                    attributeName="r"
                    values={`${r + 6};${r + 10};${r + 6}`}
                    dur="2.4s"
                    repeatCount="indefinite"
                  />
                )}
              </circle>
            )}
            <circle
              cx={p.x}
              cy={p.y}
              r={r}
              fill={fill}
              stroke={stroke}
              strokeWidth={isFuture ? 1.5 : 0}
              strokeDasharray={isFuture ? "2 3" : undefined}
            />
          </motion.g>
        );
      })}
    </svg>
  );
}
