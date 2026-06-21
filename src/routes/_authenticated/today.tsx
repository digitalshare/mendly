import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, queryOptions } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { MessageCircle } from "lucide-react";
import { useSession } from "@/hooks/useSession";
import { CompanionGreeting } from "@/components/CompanionGreeting";
import { SessionCard } from "@/components/SessionCard";
import { DiscussionListCard } from "@/components/DiscussionListCard";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { getMyPlan } from "@/lib/agent.functions";
import { getUpcomingAppointment } from "@/lib/visitloop.functions";

export const Route = createFileRoute("/_authenticated/today")({
  head: () => ({ meta: [{ title: "Today — Mendly" }] }),
  component: Today,
});

const planQuery = queryOptions({
  queryKey: ["my-plan"],
  queryFn: () => getMyPlan(),
  staleTime: 10_000,
});

const upcomingQuery = queryOptions({
  queryKey: ["upcoming-appointment"],
  queryFn: () => getUpcomingAppointment(),
  staleTime: 30_000,
});

function partOfDay(): "Morning" | "Afternoon" | "Evening" {
  const h = new Date().getHours();
  if (h < 12) return "Morning";
  if (h < 18) return "Afternoon";
  return "Evening";
}

function Today() {
  const { session } = useSession();
  const reduced = useReducedMotion();
  const fetchPlan = useServerFn(getMyPlan);
  const fetchUpcoming = useServerFn(getUpcomingAppointment);
  const { data } = useQuery({ ...planQuery, queryFn: () => fetchPlan() });
  const { data: upcoming } = useQuery({ ...upcomingQuery, queryFn: () => fetchUpcoming() });

  const firstName = session?.name?.split(" ")[0] ?? "there";
  const greeting = `${partOfDay()}, ${firstName}.`;
  const plan = data?.plan ?? null;
  const recall = plan
    ? `Your plan is active — ${plan.title}. Anything new since we last spoke?`
    : "Tell me what's going on and I'll help you build a recovery plan.";
  const appt = upcoming?.appointment ?? null;

  return (
    <div className="space-y-6">
      <CompanionGreeting greeting={greeting} recall={recall} />

      {appt && (
        <DiscussionListCard
          appointmentId={(appt as any).id}
          label={(appt as any).label}
          scheduledFor={(appt as any).scheduled_for}
        />
      )}


      {plan ? (
        <>
          <motion.section
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="rounded-3xl bg-card p-5 shadow-[var(--shadow-soft)] ring-1 ring-border/60"
          >
            <p className="text-xs uppercase tracking-wider text-pine/50">Active plan</p>
            <p className="font-companion mt-1 text-lg text-pine">{plan.title}</p>
            <p className="mt-1 text-xs text-pine/55">
              {plan.exercises.length} exercises · {plan.medications.length} meds · {plan.restrictions.length} restrictions
            </p>
            <Link
              to="/my-recovery"
              className="mt-3 inline-flex h-9 items-center rounded-full bg-pine px-4 text-xs font-medium text-oat"
            >
              Open recovery
            </Link>
          </motion.section>

          {plan.exercises.length > 0 && (
            <SessionCard
              title="Today's session"
              estMinutes={Math.max(10, plan.exercises.length * 5)}
              exercises={plan.exercises.slice(0, 4).map((e, i) => ({
                id: `ex-${i}`,
                name: e.name,
                sets: 3,
                reps: 10,
                load: e.schedule ?? undefined,
                becauseIRemembered: e.notes ?? "From your active plan.",
                withinPlan: true,
              }))}

            />
          )}
        </>
      ) : (
        <div className="rounded-3xl bg-card p-6 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
          <p className="font-companion text-lg text-pine">No active plan yet.</p>
          <p className="mt-1 text-sm text-pine/65">
            Tell Mendly what happened — an injury, a procedure, what you're working through — and I'll set up your recovery from there.
          </p>
          <Link
            to="/chat"
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-oat active:scale-[0.97]"
          >
            <MessageCircle className="h-4 w-4" />
            Talk to Mendly
          </Link>
        </div>
      )}
    </div>
  );
}
