import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, queryOptions, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  MessageCircle,
  Pill,
  ShieldAlert,
} from "lucide-react";
import { getMyPlan, type LivePlan, type LiveScheduledItem } from "@/lib/agent.functions";

export const Route = createFileRoute("/_authenticated/my-recovery")({
  head: () => ({ meta: [{ title: "My Recovery — Mendly" }] }),
  component: MyRecovery,
});

const planQuery = queryOptions({
  queryKey: ["my-plan"],
  queryFn: () => getMyPlan(),
  staleTime: 10_000,
});

function MyRecovery() {
  const router = useRouter();
  const qc = useQueryClient();
  const fetchPlan = useServerFn(getMyPlan);

  const { data, isLoading, error } = useQuery({
    ...planQuery,
    queryFn: () => fetchPlan(),
  });

  if (isLoading) return <Skeleton />;
  if (error) {
    return (
      <ErrorState
        message={(error as Error).message}
        onRetry={() => qc.invalidateQueries({ queryKey: ["my-plan"] })}
      />
    );
  }

  const plan = data?.plan ?? null;
  const items = data?.scheduledItems ?? [];

  if (!plan) return <EmptyState />;

  return <PlanView plan={plan} items={items} onRefresh={() => router.invalidate()} />;
}

function PlanView({ plan, items }: { plan: LivePlan; items: LiveScheduledItem[]; onRefresh: () => void }) {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-clay">Active plan</p>
        <h1 className="mt-1 font-companion text-3xl text-pine">{plan.title}</h1>
        <p className="mt-1 text-xs text-pine/55">
          Last updated {new Date(plan.updatedAt).toLocaleDateString()}
        </p>
      </header>

      {plan.restrictions.length > 0 && (
        <Section
          icon={<ShieldAlert className="h-4 w-4 text-clay" />}
          title="Restrictions"
        >
          <ul className="space-y-1.5">
            {plan.restrictions.map((r, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-pine">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-clay" />
                <span>
                  {r.text}
                  {r.until && (
                    <span className="text-pine/60"> · until {r.until}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {plan.medications.length > 0 && (
        <Section icon={<Pill className="h-4 w-4 text-clay" />} title="Medications">
          <ul className="space-y-2">
            {plan.medications.map((m, i) => (
              <li key={i} className="rounded-2xl bg-oat/60 p-3 ring-1 ring-border/60">
                <p className="text-sm font-medium text-pine">
                  {m.name} {m.dose && <span className="text-pine/65">· {m.dose}</span>}
                </p>
                {m.schedule && <p className="text-xs text-pine/55">{m.schedule}</p>}
                {m.duration_days && (
                  <p className="text-xs text-pine/55">For {m.duration_days} days</p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {plan.exercises.length > 0 && (
        <Section icon={<Activity className="h-4 w-4 text-clay" />} title="Exercises">
          <ul className="space-y-2">
            {plan.exercises.map((e, i) => (
              <li key={i} className="rounded-2xl bg-oat/60 p-3 ring-1 ring-border/60">
                <p className="text-sm font-medium text-pine">{e.name}</p>
                {e.schedule && <p className="text-xs text-pine/55">{e.schedule}</p>}
                {e.notes && <p className="mt-1 text-xs text-pine/70">{e.notes}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section icon={<BellRing className="h-4 w-4 text-clay" />} title="Upcoming reminders">
        {items.length === 0 ? (
          <p className="text-sm text-pine/60">No reminders scheduled yet.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((it) => (
              <li key={it.id} className="flex items-baseline justify-between gap-3 rounded-2xl bg-oat/60 p-3 ring-1 ring-border/60">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-pine">{it.label}</p>
                  {it.details && <p className="truncate text-xs text-pine/55">{it.details}</p>}
                </div>
                <div className="text-right">
                  <p className="text-xs tabular-nums text-pine/75">
                    {new Date(it.dueAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </p>
                  {it.recurrenceSeconds && (
                    <p className="text-[10px] uppercase tracking-wider text-pine/45">
                      every {formatSeconds(it.recurrenceSeconds)}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="rounded-2xl bg-card p-4 ring-1 ring-border/60">
        <p className="flex items-center gap-2 text-xs text-pine/65">
          <CheckCircle2 className="h-4 w-4 text-clay" />
          Plan is active. Tell Mendly anything that changes and they'll update this page.
        </p>
      </div>
    </div>
  );
}

function formatSeconds(s: number) {
  if (s % 86400 === 0) return `${s / 86400}d`;
  if (s % 3600 === 0) return `${s / 3600}h`;
  return `${Math.round(s / 60)}m`;
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]"
    >
      <div className="mb-3 flex items-center gap-2">
        {icon}
        <h2 className="font-companion text-lg text-pine">{title}</h2>
      </div>
      {children}
    </motion.section>
  );
}

function EmptyState() {
  return (
    <div className="grid place-items-center py-16">
      <div className="max-w-xs text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-oat ring-1 ring-border">
          <Activity className="h-6 w-6 text-clay" />
        </div>
        <h1 className="mt-4 font-companion text-xl text-pine">No active plan yet</h1>
        <p className="mt-2 text-sm text-pine/65">
          Tell Mendly what happened in chat and I'll set up your recovery plan.
        </p>
        <Link
          to="/chat"
          className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-oat transition active:scale-[0.97]"
        >
          <MessageCircle className="h-4 w-4" />
          Talk to Mendly
        </Link>
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-3xl bg-card p-5 ring-1 ring-border/60">
      <div className="flex items-center gap-2 text-clay">
        <AlertTriangle className="h-4 w-4" />
        <p className="font-companion text-lg">Couldn't load your plan</p>
      </div>
      <p className="mt-2 text-sm text-pine/65">{message}</p>
      <button
        onClick={onRetry}
        className="mt-4 inline-flex h-10 items-center rounded-full bg-pine px-4 text-sm text-oat"
      >
        Try again
      </button>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-40 animate-pulse rounded-full bg-border" />
      <div className="h-32 animate-pulse rounded-3xl bg-card" />
      <div className="h-32 animate-pulse rounded-3xl bg-card" />
    </div>
  );
}
