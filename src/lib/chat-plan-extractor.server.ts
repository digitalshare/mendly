// Extracts a concrete recovery plan from a chat assistant reply and persists
// it into Lovable Cloud (cases, plans, scheduled_items) so the user can track
// it from My Recovery. Conservative: only triggers when the reply contains
// actionable, structured recovery guidance (restrictions / meds / exercises).

import type { SupabaseClient } from "@supabase/supabase-js";

const NEBIUS_URL = "https://api.studio.nebius.com/v1/chat/completions";
const EXTRACT_MODEL = "Qwen/Qwen3-30B-A3B-Instruct-2507";

const EXTRACT_SYSTEM = `You extract a structured recovery plan from a Mendly assistant reply.

Return ONLY a JSON object of this exact shape:
{
  "is_plan": true | false,
  "title": "short title (<=80 chars)",
  "summary": "1-2 sentence summary",
  "restrictions": [{ "text": "...", "until": null }],
  "medications": [{ "name": "...", "dose": "...", "schedule": "..." }],
  "exercises":   [{ "name": "...", "schedule": "...", "notes": "..." }],
  "notes": "optional"
}

Rules:
- Set "is_plan": true ONLY when the reply contains 2+ concrete, trackable items
  (restrictions, scheduled meds, or prescribed exercises) the user should follow.
- Generic encouragement, single tips, clarifying questions, or chitchat → is_plan=false and return empty arrays.
- Pull only items explicitly present in the reply. Do NOT invent dosages, schedules, or durations.
- Keep each item to a short imperative phrase.`;

type Restriction = { text: string; until?: string | null };
type Medication = { name: string; dose?: string; schedule?: string };
type Exercise = { name: string; schedule?: string; notes?: string };
type ExtractedPlan = {
  is_plan: boolean;
  title: string;
  summary: string;
  restrictions: Restriction[];
  medications: Medication[];
  exercises: Exercise[];
  notes?: string;
};

function recurrenceFromSchedule(schedule?: string): number | null {
  if (!schedule) return null;
  const s = schedule.toLowerCase();
  const everyHours = s.match(/every\s+(\d+)\s*(?:hours?|hrs?)/);
  if (everyHours) return Number(everyHours[1]) * 3600;
  if (/twice daily|2\s*(?:times|x)/.test(s)) return 12 * 3600;
  if (/daily|once daily|every day/.test(s)) return 24 * 3600;
  return null;
}

async function callExtractor(prompt: string, reply: string): Promise<ExtractedPlan | null> {
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) return null;
  const res = await fetch(NEBIUS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: EXTRACT_MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: EXTRACT_SYSTEM },
        { role: "user", content: `User asked:\n${prompt}\n\nAssistant replied:\n${reply}` },
      ],
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const raw = json?.choices?.[0]?.message?.content?.trim() ?? "{}";
  try {
    const obj = JSON.parse(raw) as ExtractedPlan;
    return obj;
  } catch {
    return null;
  }
}

export async function trackChatPlan(opts: {
  userId: string;
  prompt: string;
  reply: string;
  sourceEventId: string;
  recipientEmail?: string;
  supabase: SupabaseClient;
}): Promise<{ planId: string | null; reason: string }> {
  const extracted = await callExtractor(opts.prompt, opts.reply);
  if (!extracted || !extracted.is_plan) {
    return { planId: null, reason: "no_plan_detected" };
  }
  const totalItems =
    (extracted.restrictions?.length ?? 0) +
    (extracted.medications?.length ?? 0) +
    (extracted.exercises?.length ?? 0);
  if (totalItems < 2) {
    return { planId: null, reason: "too_few_items" };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { userId, supabase } = opts;

  // If the user already has an active plan, do NOT auto-supersede it from a
  // conversational reply — that wipes their tracked reminders. Save the
  // suggestion as an inactive draft instead; the user can promote it via the
  // proposed-plan flow if they want.
  const { data: priorPlan } = await supabase
    .from("plans")
    .select("id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const hasActivePlan = !!priorPlan?.id;

  const title = (extracted.title || "Plan from chat").slice(0, 90);

  const { data: caseRow, error: caseErr } = await supabaseAdmin
    .from("cases")
    .insert({ user_id: userId, title, summary: extracted.summary ?? null })
    .select("id")
    .single();
  if (caseErr || !caseRow) throw caseErr ?? new Error("chat plan: case insert failed");

  const { data: planRow, error: planErr } = await supabaseAdmin
    .from("plans")
    .insert({
      case_id: caseRow.id,
      user_id: userId,
      title,
      restrictions: extracted.restrictions ?? [],
      medications: extracted.medications ?? [],
      exercises: extracted.exercises ?? [],
      notes: extracted.notes ?? "Plan tracked from a chat suggestion.",
      is_active: !hasActivePlan,
    })
    .select("id")
    .single();
  if (planErr || !planRow) throw planErr ?? new Error("chat plan: plan insert failed");

  // Only create scheduled reminders when this plan is actually being tracked.
  if (hasActivePlan) {
    return { planId: planRow.id, reason: "saved_as_draft_active_exists" };
  }


  const now = Date.now();
  const reminderRows = [
    ...(extracted.medications ?? []).map((med) => ({
      plan_id: planRow.id,
      user_id: userId,
      kind: "medication",
      label: med.name,
      details: [med.dose, med.schedule].filter(Boolean).join(" · ") || null,
      due_at: new Date(now + 12 * 3600_000).toISOString(),
      recurrence_seconds: recurrenceFromSchedule(med.schedule),
      recurrence: recurrenceFromSchedule(med.schedule)
        ? `every_${recurrenceFromSchedule(med.schedule)}s`
        : "once",
      recipient: opts.recipientEmail ?? null,
    })),
    ...(extracted.exercises ?? []).map((ex) => ({
      plan_id: planRow.id,
      user_id: userId,
      kind: "exercise",
      label: ex.name,
      details: ex.notes ?? null,
      due_at: new Date(now + 24 * 3600_000).toISOString(),
      recurrence_seconds: recurrenceFromSchedule(ex.schedule) ?? 24 * 3600,
      recurrence: `every_${recurrenceFromSchedule(ex.schedule) ?? 24 * 3600}s`,
      recipient: opts.recipientEmail ?? null,
    })),
  ];
  if (reminderRows.length > 0) {
    const { error: schedErr } = await supabaseAdmin.from("scheduled_items").insert(reminderRows);
    if (schedErr) throw schedErr;
  }

  await supabaseAdmin.from("events").insert({
    user_id: userId,
    case_id: caseRow.id,
    kind: "tool_call",
    payload: {
      tool: "chat_plan_tracked",
      plan_id: planRow.id,
      case_id: caseRow.id,
      source_event_id: opts.sourceEventId,
      scheduled_count: reminderRows.length,
    },
  });

  return { planId: planRow.id, reason: "tracked" };
}
