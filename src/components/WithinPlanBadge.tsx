import { ShieldCheck } from "lucide-react";

export function WithinPlanBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-moss/15 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-pine/80 ring-1 ring-moss/30">
      <ShieldCheck className="h-3 w-3 text-moss" aria-hidden />
      within your plan
    </span>
  );
}
