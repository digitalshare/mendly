import type { ExtractedSummary } from "@/lib/mockData";
import { CalendarClock, Pill, Ruler, ShieldAlert, Stethoscope } from "lucide-react";

export function ExtractedSummaryCard({ summary }: { summary: ExtractedSummary }) {
  return (
    <div className="rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)] space-y-5">
      <Section icon={<Stethoscope className="h-4 w-4 text-clay" />} title="Diagnosis">
        <p className="font-companion text-lg text-pine">{summary.diagnosis}</p>
      </Section>

      <Section icon={<CalendarClock className="h-4 w-4 text-clay" />} title="Key dates">
        <ul className="space-y-1">
          {summary.keyDates.map((d) => (
            <li key={d.label} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="text-pine/65">{d.label}</span>
              <span className="font-medium text-pine">{d.value}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section icon={<ShieldAlert className="h-4 w-4 text-clay" />} title="Restrictions">
        <ul className="space-y-1.5">
          {summary.restrictions.map((r) => (
            <li key={r} className="flex items-start gap-2 text-[15px] text-pine">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay" />
              {r}
            </li>
          ))}
        </ul>
      </Section>

      {summary.medications.length > 0 && (
        <Section icon={<Pill className="h-4 w-4 text-clay" />} title="Medications">
          <ul className="flex flex-wrap gap-1.5">
            {summary.medications.map((m) => (
              <li key={m} className="rounded-full bg-moss/15 px-3 py-1 text-xs text-pine ring-1 ring-moss/30">
                {m}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {summary.flaggedNumbers.length > 0 && (
        <Section icon={<Ruler className="h-4 w-4 text-clay" />} title="Numbers to watch">
          <ul className="grid grid-cols-2 gap-2">
            {summary.flaggedNumbers.map((n) => (
              <li key={n.label} className="rounded-2xl bg-oat/70 p-3">
                <p className="text-[11px] uppercase tracking-wider text-pine/55">{n.label}</p>
                <p className="font-companion mt-0.5 text-lg text-pine">{n.value}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-1.5">
        {icon}
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-pine/55">{title}</h3>
      </div>
      {children}
    </section>
  );
}
