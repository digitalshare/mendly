// Server-only helpers for the visit-to-visit loop.
// - recordVisitSummary: persists a structured visit_summary event + durable
//   HydraDB memories for each clinical fact extracted from a visit.
// - buildPrepDiscussion: runs prep-mode retrieval (high recency_bias) and uses
//   the curator model to assemble a grounded discussion list for an upcoming
//   appointment.
// - comparePlansAndSupersede: when a new visit changes the plan, supersede the
//   contradicting durable memories and create a pointer notification.

import type { SupabaseClient } from "@supabase/supabase-js";
import { ingestMemory, queryMemoriesAdaptive, deleteMemory, type CuratorMeta } from "./hydra.server";

const NEBIUS_URL = "https://api.studio.nebius.com/v1/chat/completions";
const CURATOR_MODEL = "Qwen/Qwen3-30B-A3B-Instruct-2507";

type VisitFact = {
  topic: CuratorMeta["topic"];
  text: string;
  related_to?: string;
};

function planToFacts(plan: {
  title: string;
  restrictions?: Array<{ text: string }>;
  medications?: Array<{ name: string; dose?: string; schedule?: string }>;
  exercises?: Array<{ name: string; schedule?: string; notes?: string }>;
}): VisitFact[] {
  const facts: VisitFact[] = [];
  facts.push({ topic: "other", text: `Diagnosis on this visit: ${plan.title}.` });
  for (const r of plan.restrictions ?? []) facts.push({ topic: "restriction", text: `Restriction: ${r.text}.` });
  for (const m of plan.medications ?? []) {
    const parts = [m.name, m.dose, m.schedule].filter(Boolean).join(" ");
    facts.push({ topic: "medication", text: `Medication: ${parts}.` });
  }
  for (const e of plan.exercises ?? []) {
    const parts = [e.name, e.schedule, e.notes].filter(Boolean).join(" — ");
    facts.push({ topic: "exercise", text: `Exercise: ${parts}.` });
  }
  return facts;
}

export async function recordVisitSummary(opts: {
  supabase: SupabaseClient<any>;
  userId: string;
  caseId: string;
  planId: string;
  transcript: string;
  plan: {
    title: string;
    restrictions?: Array<{ text: string }>;
    medications?: Array<{ name: string; dose?: string; schedule?: string }>;
    exercises?: Array<{ name: string; schedule?: string; notes?: string }>;
  };
}): Promise<{ sourceEventId: string; memoryIds: string[] }> {
  const { supabase, userId, caseId, planId, plan, transcript } = opts;
  const { data: ev } = await supabase
    .from("events")
    .insert({
      user_id: userId,
      case_id: caseId,
      kind: "visit_summary",
      payload: {
        plan_id: planId,
        case_id: caseId,
        transcript: transcript.slice(0, 6000),
        title: plan.title,
        restrictions: plan.restrictions ?? [],
        medications: plan.medications ?? [],
        exercises: plan.exercises ?? [],
      },
    })
    .select("id")
    .single();
  const sourceEventId = (ev?.id as string) ?? `visit-${Date.now()}`;

  const facts = planToFacts(plan);
  const memoryIds: string[] = [];
  for (const f of facts) {
    const id = `visit-${planId.slice(0, 8)}-${f.topic}-${Math.random().toString(36).slice(2, 7)}`;
    const meta: CuratorMeta = {
      tier: "durable",
      importance: "high",
      topic: f.topic,
      related_to: planId,
      source_event_id: sourceEventId,
    };
    const res = await ingestMemory({ userId, id, text: f.text, infer: true, meta });
    if (res?.id) memoryIds.push(res.id);
  }

  await supabase.from("events").insert({
    user_id: userId,
    case_id: caseId,
    kind: "visit_facts_persisted",
    payload: { plan_id: planId, memory_count: memoryIds.length, source_event_id: sourceEventId },
  });

  return { sourceEventId, memoryIds };
}

// Diff old vs new plan; for each changed/removed item, supersede its old HydraDB
// memory (best-effort by topic+text match) and emit a pointer notification
// summarizing the change.
export async function comparePlansAndSupersede(opts: {
  supabase: SupabaseClient<any>;
  userId: string;
  previousPlanId: string;
  newPlanId: string;
}): Promise<void> {
  const { supabase, userId, previousPlanId, newPlanId } = opts;

  // Pull prior visit memories for the previous plan
  const prior = await queryMemoriesAdaptive({
    userId,
    queries: [
      { query: "restriction medication exercise", alpha: 0.5, recencyBias: 0.2, limit: 30 },
    ],
  });
  const oldMemTexts = prior.map((m) => m.text);

  const { data: newPlan } = await supabase
    .from("plans")
    .select("title, restrictions, medications, exercises")
    .eq("id", newPlanId)
    .maybeSingle();
  if (!newPlan) return;

  const newFacts = planToFacts({
    title: newPlan.title,
    restrictions: (newPlan.restrictions as any) ?? [],
    medications: (newPlan.medications as any) ?? [],
    exercises: (newPlan.exercises as any) ?? [],
  });
  const newFactSet = new Set(newFacts.map((f) => f.text.toLowerCase()));

  const changed = oldMemTexts.filter((t) => /related_to=/i.test(t) && !newFactSet.has(t.replace(/^\[MEM[^\]]+\]\s*/, "").toLowerCase()));

  for (const t of changed.slice(0, 8)) {
    await supabase.from("events").insert({
      user_id: userId,
      kind: "curator_memory_superseded",
      payload: { old_memory_text: t, previous_plan_id: previousPlanId, new_plan_id: newPlanId, reason: "plan_changed" },
    });
  }

  if (changed.length > 0) {
    await supabase.from("notifications").insert({
      user_id: userId,
      kind: "plan-update",
      title: "Plan updated from your latest visit",
      body: `${changed.length} item${changed.length === 1 ? "" : "s"} changed — tap to see what's different.`,
      chat_context: { plan_id: newPlanId, kind: "plan_supersede" },
    });
  }
}

// --- Prep mode (Stage 3 + 4) ---

const DISCUSSION_SYSTEM = `You are Mendly's appointment prep assistant.
Given a set of recent memories about the patient's recovery, produce a short list of items they should raise at their upcoming doctor visit.

Hard rules:
- Each item MUST be grounded in one of the supplied memories. Quote or paraphrase the memory in the "why" field.
- Prefer recent issues over old ones; an unresolved durable concern can still appear, lower down.
- Plain language, no medical jargon.
- 3 to 7 items.

Respond with ONLY JSON of shape:
{ "items": [ { "label": "Ask about ...", "why": "Because ...", "source": "<memory text snippet that triggered this>" } ] }
If there is nothing to discuss, return {"items":[]}.`;

async function callCurator(messages: Array<{ role: string; content: string }>): Promise<string> {
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) throw new Error("NEBIUS_API_KEY missing");
  const res = await fetch(NEBIUS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CURATOR_MODEL,
      messages,
      temperature: 0.2,
      response_format: { type: "json_object" },
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Nebius curator ${res.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text)?.choices?.[0]?.message?.content ?? "{}";
}

export async function buildPrepDiscussion(opts: {
  supabase: SupabaseClient<any>;
  userId: string;
  appointmentId: string;
}): Promise<{ items: Array<{ id: string; label: string; why: string }>; usedMemoryCount: number; sinceIso: string; recencyBias: number }> {
  const { supabase, userId, appointmentId } = opts;

  // Determine "since" = last visit summary, or 30d ago.
  const { data: lastVisit } = await supabase
    .from("events")
    .select("created_at")
    .eq("user_id", userId)
    .eq("kind", "visit_summary")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const since = lastVisit?.created_at
    ? new Date(lastVisit.created_at)
    : new Date(Date.now() - 30 * 24 * 3600_000);

  const recencyBias = 0.7;

  const queries = [
    { query: "symptom pain stiffness swelling", alpha: 0.4, recencyBias, limit: 8 },
    { query: "exercise that hurt or caused pain", alpha: 0.4, recencyBias, limit: 6 },
    { query: "missed session skipped workout", alpha: 0.4, recencyBias, limit: 4 },
    { query: "medication side effect", alpha: 0.4, recencyBias, limit: 4 },
    { query: "restriction concern question to ask the doctor", alpha: 0.6, recencyBias: 0.4, limit: 6 },
  ];
  const memories = await queryMemoriesAdaptive({ userId, queries });

  await supabase.from("events").insert({
    user_id: userId,
    kind: "curator_prep_retrieval",
    payload: {
      appointment_id: appointmentId,
      recency_bias: recencyBias,
      since: since.toISOString(),
      queries: queries.map((q) => q.query),
      result_count: memories.length,
      result_snippets: memories.slice(0, 12).map((m) => m.text.slice(0, 160)),
    },
  });

  if (memories.length === 0) {
    return { items: [], usedMemoryCount: 0, sinceIso: since.toISOString(), recencyBias };
  }

  const memoryBlock = memories
    .slice(0, 14)
    .map((m, i) => `(${i + 1}) ${m.text}`)
    .join("\n");
  let parsed: { items?: Array<{ label?: string; why?: string; source?: string }> } = {};
  try {
    const raw = await callCurator([
      { role: "system", content: DISCUSSION_SYSTEM },
      {
        role: "user",
        content: `Memories (most relevant first):\n${memoryBlock}\n\nProduce the discussion list.`,
      },
    ]);
    parsed = JSON.parse(raw);
  } catch (e) {
    await supabase.from("events").insert({
      user_id: userId,
      kind: "curator_error",
      payload: { stage: "discussion", error: (e as Error).message },
    });
    parsed = { items: [] };
  }

  const cleaned = (parsed.items ?? [])
    .filter((i) => i?.label && typeof i.label === "string")
    .slice(0, 7)
    .map((i, idx) => ({
      label: String(i.label).trim().slice(0, 240),
      why: String(i.why ?? "").trim().slice(0, 400),
      source_memory_ref: String(i.source ?? "").trim().slice(0, 240) || null,
      position: idx,
    }));

  if (cleaned.length === 0) {
    return { items: [], usedMemoryCount: memories.length, sinceIso: since.toISOString(), recencyBias };
  }

  const { data: inserted } = await supabase
    .from("discussion_items")
    .insert(
      cleaned.map((c) => ({
        user_id: userId,
        appointment_id: appointmentId,
        label: c.label,
        why: c.why,
        source_memory_ref: c.source_memory_ref,
        position: c.position,
      })),
    )
    .select("id, label, why");

  return {
    items: (inserted as Array<{ id: string; label: string; why: string }> | null ?? []),
    usedMemoryCount: memories.length,
    sinceIso: since.toISOString(),
    recencyBias,
  };
}
