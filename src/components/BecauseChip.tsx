import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";

export function BecauseChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-start gap-1.5 rounded-full bg-clay/10 px-3 py-1 text-xs font-medium text-pine ring-1 ring-clay/30">
      <Sparkles className="mt-[2px] h-3 w-3 shrink-0 text-clay" aria-hidden />
      <span className="leading-snug">
        <span className="text-pine/60">because I remembered </span>
        {children}
      </span>
    </span>
  );
}
