import type { ReactNode } from "react";

type Props = {
  icon: ReactNode;
  label: string;
  onClick: () => void;
};

/** Inline chat affordance — used inside Mendly's message bubbles. */
export function QuickActionChip({ icon, label, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-pine ring-1 ring-border transition hover:bg-oat active:scale-[0.97]"
    >
      <span className="text-clay">{icon}</span>
      {label}
    </button>
  );
}
