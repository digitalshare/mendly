import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  value: number;
  label: string;
  suffix?: string;
};

export function StreakCounter({ value, label, suffix }: Props) {
  const reduced = useReducedMotion();
  const [n, setN] = useState(reduced ? value : 0);

  useEffect(() => {
    if (reduced) {
      setN(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = 900;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      // ease out
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(eased * value));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  return (
    <div className="flex flex-col items-start">
      <div className="flex items-baseline gap-1">
        <span className="font-companion text-4xl text-pine tabular-nums">{n}</span>
        {suffix && <span className="text-sm font-medium text-pine/60">{suffix}</span>}
      </div>
      <span className="text-xs uppercase tracking-wider text-pine/50">{label}</span>
    </div>
  );
}
