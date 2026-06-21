// Auth-gated server functions for cases / plans / scheduled items.
// All user_id values are derived from the authenticated session — never from client input.

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
// runIngestAgent is loaded lazily inside the handler — server-only modules
// must not be imported at module scope of a *.functions.ts file.
import type { ProposedPlan } from "./mockData";

// ----- shared mapping -----

type PlanRow = {
  id: string;
  case_id: string;
  user_id: string;
  title: string;
  restrictions: unknown;
  medications: unknown;
  exercises: unknown;
  notes: string | null;
  is_active: boolean;
  safety?: { pain_max?: number; red_flags?: string[] } | null;
  created_at: string;
  updated_at: string;
};

type ScheduledRow = {
  id: string;
  plan_id: string;
  user_id: string;
  kind: string;
  label: string;
  details: string | null;
  due_at: string;
  recurrence: string | null;
  recurrence_seconds: number | null;
  last_sent_at: string | null;
  active: boolean;
};

export type LivePlan = {
  id: string;
  caseId: string;
  title: string;
  restrictions: { text: string; until?: string | null }[];
  medications: { name: string; dose?: string; schedule?: string; duration_days?: number }[];
  exercises: { name: string; schedule?: string; notes?: string }[];
  notes?: string | null;
  safety: { pain_max: number; red_flags: string[] };
  isActive: boolean;
  updatedAt: string;
};

export type LiveScheduledItem = {
  id: string;
  kind: string;
  label: string;
  details: string | null;
  dueAt: string;
  recurrenceSeconds: number | null;
  active: boolean;
};

function rowToLivePlan(row: PlanRow): LivePlan {
  const safety = (row.safety ?? { pain_max: 7, red_flags: [] }) as { pain_max?: number; red_flags?: string[] };
  return {
    id: row.id,
    caseId: row.case_id,
    title: row.title,
    restrictions: Array.isArray(row.restrictions) ? (row.restrictions as LivePlan["restrictions"]) : [],
    medications: Array.isArray(row.medications) ? (row.medications as LivePlan["medications"]) : [],
    exercises: Array.isArray(row.exercises) ? (row.exercises as LivePlan["exercises"]) : [],
    notes: row.notes,
    isActive: row.is_active,
    safety: { pain_max: safety.pain_max ?? 7, red_flags: safety.red_flags ?? [] },
    updatedAt: row.updated_at,
  };
}

// Adapter so the existing ProposedPlanCard renders agent output unchanged.
export function livePlanToProposed(plan: LivePlan): ProposedPlan {
  return {
    injury: plan.title,
    phase: "Recovery",
    weekOf: { current: 1, total: 12 },
    exercises: plan.exercises.map((e) => ({
      name: e.name,
      sets: 3,
      reps: 10,
      load: e.schedule,
    })),
    restrictions: plan.restrictions.map((r) => r.text + (r.until ? ` (until ${r.until})` : "")),
    thingsToWatch: plan.medications.map((m) =>
      `${m.name}${m.dose ? ` ${m.dose}` : ""}${m.schedule ? ` · ${m.schedule}` : ""}`,
    ),
  };
}

// ----- server fns -----

export const getMyPlan = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: planRow, error: planErr } = await supabase
      .from("plans")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (planErr) throw planErr;
    if (!planRow) return { plan: null, scheduledItems: [] as LiveScheduledItem[] };

    const { data: items, error: itemsErr } = await supabase
      .from("scheduled_items")
      .select("*")
      .eq("plan_id", planRow.id)
      .eq("active", true)
      .order("due_at", { ascending: true })
      .limit(20);
    if (itemsErr) throw itemsErr;

    return {
      plan: rowToLivePlan(planRow as PlanRow),
      scheduledItems: (items as ScheduledRow[] | null ?? []).map((r) => ({
        id: r.id,
        kind: r.kind,
        label: r.label,
        details: r.details,
        dueAt: r.due_at,
        recurrenceSeconds: r.recurrence_seconds,
        active: r.active,
      })),
    };
  });

// Full recent plan (most recent regardless of active) — used right after ingest
// to show the proposed plan card before the user confirms it.
export const ingestCase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const data = input as { text?: unknown; isVisit?: unknown };
    if (typeof data?.text !== "string" || data.text.trim().length < 5) {
      throw new Error("text required (min 5 chars)");
    }
    return { text: data.text.trim(), isVisit: Boolean(data?.isVisit) };
  })
  .handler(async ({ data, context }) => {
    const { userId, claims, supabase } = context;
    const recipientEmail = (claims as { email?: string } | null)?.email;
    const { runIngestAgent } = await import("./agent.server");

    // Capture the prior active plan id BEFORE ingest so we can supersede after.
    const { data: priorPlan } = await supabase
      .from("plans")
      .select("id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const priorPlanId = (priorPlan?.id as string | undefined) ?? null;

    const result = await runIngestAgent({
      userId,
      text: data.text,
      recipientEmail,
    });

    // Force the new plan inactive until the user confirms it via chat.
    await supabase.from("plans").update({ is_active: false }).eq("id", result.planId);
    const { data: planRow, error } = await supabase
      .from("plans")
      .select("*")
      .eq("id", result.planId)
      .single();
    if (error || !planRow) throw error ?? new Error("plan row missing after ingest");

    // Visit-loop hooks: structured visit_summary event + durable memories, and
    // (if there was a prior plan) supersede the contradicting facts.
    if (data.isVisit) {
      try {
        const { recordVisitSummary, comparePlansAndSupersede } = await import("./visitloop.server");
        const { sourceEventId } = await recordVisitSummary({
          supabase,
          userId,
          caseId: result.caseId,
          planId: result.planId,
          transcript: data.text,
          plan: {
            title: (planRow as any).title,
            restrictions: (planRow as any).restrictions ?? [],
            medications: (planRow as any).medications ?? [],
            exercises: (planRow as any).exercises ?? [],
          },
        });
        await supabase
          .from("plans")
          .update({ source_case_id: result.caseId, source_event_id: sourceEventId })
          .eq("id", result.planId);
        if (priorPlanId) {
          await comparePlansAndSupersede({
            supabase,
            userId,
            previousPlanId: priorPlanId,
            newPlanId: result.planId,
          });
        }
      } catch (e) {
        console.error("[visitloop] hooks failed:", (e as Error).message);
      }
    }

    return {
      caseId: result.caseId,
      planId: result.planId,
      scheduledCount: result.scheduledCount,
      assistantMessage: result.assistantMessage,
      plan: rowToLivePlan(planRow as PlanRow),
    };
  });

export const activatePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const data = input as { planId?: unknown };
    if (typeof data?.planId !== "string") throw new Error("planId required");
    return { planId: data.planId };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Deactivate other plans owned by this user.
    await supabase
      .from("plans")
      .update({ is_active: false })
      .eq("user_id", userId)
      .neq("id", data.planId);
    const { error } = await supabase
      .from("plans")
      .update({ is_active: true })
      .eq("id", data.planId)
      .eq("user_id", userId);
    if (error) throw error;
    await supabase.from("events").insert({
      user_id: userId,
      kind: "plan_confirmed",
      payload: { plan_id: data.planId },
    });
    return { ok: true };
  });
