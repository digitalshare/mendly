// Mendly ingestion agent. Single Nebius call with two tools:
//   - create_case_and_plan: persists case + plan to Lovable Cloud
//   - schedule_reminders: persists scheduled_items to Lovable Cloud
//
// Both tool calls are required for a successful ingest. We log every tool
// invocation into the `events` table so a test reader can verify the agent
// actually called both tools (not just claimed to).

import { ingestMemory } from "./hydra.server";

const NEBIUS_URL = "https://api.studio.nebius.com/v1/chat/completions";
const MODEL = "Qwen/Qwen3-235B-A22B-Instruct-2507";

type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

type Restriction = { text: string; until?: string | null };
type Medication = {
  name: string;
  dose?: string;
  schedule?: string; // e.g. "every 12 hours"
  duration_days?: number;
};
type Exercise = {
  name: string;
  schedule?: string; // e.g. "daily"
  notes?: string;
};

type CreateCaseArgs = {
  title: string;
  summary: string;
  restrictions: Restriction[];
  medications: Medication[];
  exercises: Exercise[];
  notes?: string;
};

type ScheduledItemArg = {
  kind: "medication" | "exercise" | "checkin" | "restriction_reminder";
  label: string;
  details?: string;
  first_due_at: string; // ISO
  recurrence_seconds?: number | null; // null/omitted = one-shot
};

type ScheduleArgs = {
  items: ScheduledItemArg[];
};

const TOOLS = [
  {
    type: "function",
    function: {
      name: "create_case_and_plan",
      description:
        "Persist a new injury/condition case and its initial treatment plan. Always call this exactly once before scheduling reminders.",
      parameters: {
        type: "object",
        required: ["title", "summary", "restrictions", "medications", "exercises"],
        properties: {
          title: { type: "string", description: "Short case title, e.g. 'Torn ACL'." },
          summary: { type: "string", description: "1-3 sentence plain-language summary." },
          restrictions: {
            type: "array",
            items: {
              type: "object",
              required: ["text"],
              properties: {
                text: { type: "string" },
                until: {
                  type: "string",
                  description: "ISO date when restriction lifts, or omit.",
                },
              },
            },
          },
          medications: {
            type: "array",
            items: {
              type: "object",
              required: ["name"],
              properties: {
                name: { type: "string" },
                dose: { type: "string" },
                schedule: {
                  type: "string",
                  description: "Human phrase, e.g. 'twice daily' or 'every 12 hours'.",
                },
                duration_days: { type: "number" },
              },
            },
          },
          exercises: {
            type: "array",
            items: {
              type: "object",
              required: ["name"],
              properties: {
                name: { type: "string" },
                schedule: { type: "string" },
                notes: { type: "string" },
              },
            },
          },
          notes: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "schedule_reminders",
      description:
        "Create scheduled reminder items derived from the plan. Always call this exactly once after create_case_and_plan. Use ISO timestamps in UTC for first_due_at. For recurring items use recurrence_seconds (e.g. 43200 for every 12h, 86400 for daily).",
      parameters: {
        type: "object",
        required: ["items"],
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              required: ["kind", "label", "first_due_at"],
              properties: {
                kind: {
                  type: "string",
                  enum: ["medication", "exercise", "checkin", "restriction_reminder"],
                },
                label: { type: "string" },
                details: { type: "string" },
                first_due_at: { type: "string", description: "ISO 8601 UTC timestamp." },
                recurrence_seconds: {
                  type: "number",
                  description: "Seconds between repeats; omit for one-shot.",
                },
              },
            },
          },
        },
      },
    },
  },
];

const SYSTEM_PROMPT = `You are Mendly's intake agent. The user describes an injury or condition in free text. You MUST:
1. Call create_case_and_plan exactly once with a structured plan derived from what the user said.
2. Then call schedule_reminders exactly once with concrete reminders (medications, exercises, restriction check-ins, and a follow-up check-in).
Use ISO 8601 UTC timestamps. Be conservative: don't invent medications or doses the user didn't mention; do extract durations and dosing frequency they did mention. After both tool calls, respond with a short confirmation message for the user.`;

async function callNebius(
  messages: Array<{ role: string; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string; name?: string }>,
): Promise<any> {
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) throw new Error("NEBIUS_API_KEY missing");
  const res = await fetch(NEBIUS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      tools: TOOLS,
      tool_choice: "auto",
      temperature: 0.2,
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Nebius ${res.status}: ${text.slice(0, 500)}`);
  }
  return JSON.parse(text);
}

type AgentResult = {
  caseId: string;
  planId: string;
  scheduledCount: number;
  assistantMessage: string;
  toolCalls: Array<{ name: string; ok: boolean; error?: string }>;
};

function splitClinicalLines(text: string): string[] {
  return text
    .split(/[\n.;]+/)
    .map((line) => line.replace(/^[-*•\s]+/, "").trim())
    .filter((line) => line.length > 3)
    .slice(0, 80);
}

function inferFallbackPlan(text: string): CreateCaseArgs {
  const lines = splitClinicalLines(text);
  const lower = text.toLowerCase();
  const diagnosisMatch = text.match(/(?:diagnosis|diagnosed with|assessment|impression)\s*:?\s*([^\n.;]+)/i);
  const title = (diagnosisMatch?.[1]?.trim() || lines.find((line) => /injury|pain|sprain|strain|fracture|tear|surgery|visit|follow.?up/i.test(line)) || "Doctor visit recovery plan").slice(0, 90);
  const restrictions = lines
    .filter((line) => /\b(no|avoid|limit|restricted|restriction|do not|don't|non[-\s]?weight|weight[-\s]?bearing|brace|crutches|driv|run|jump|lift|sport)\b/i.test(line))
    .map((line) => ({ text: line }))
    .slice(0, 8);
  const medications = lines
    .filter((line) => /\b(take|medication|medicine|mg|dose|tablet|pill|ibuprofen|tylenol|acetaminophen|naproxen|aspirin|opioid|antibiotic|anti[-\s]?inflammatory)\b/i.test(line))
    .map((line) => {
      const med = line.match(/\b(ibuprofen|tylenol|acetaminophen|naproxen|aspirin|amoxicillin|cephalexin|tramadol|oxycodone|hydrocodone|gabapentin|meloxicam)\b/i)?.[1];
      const dose = line.match(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|tablet|tablets|pill|pills)\b/i)?.[0];
      const schedule = line.match(/\b(?:every\s+\d+\s*(?:hours?|hrs?)|twice daily|once daily|daily|as needed|with meals|before bed)\b/i)?.[0];
      return { name: med ?? line.slice(0, 80), dose, schedule };
    })
    .slice(0, 6);
  const exercises = lines
    .filter((line) => /\b(exercise|physical therapy|physio|pt\b|stretch|range of motion|rom\b|walk|heel slide|quad set|straight leg|strengthen|mobility)\b/i.test(line))
    .map((line) => ({ name: line.slice(0, 90), schedule: line.match(/\b(?:daily|twice daily|\d+\s*(?:times|x)\s*(?:a|per)\s*day|every day)\b/i)?.[0], notes: line }))
    .slice(0, 8);

  if (restrictions.length === 0 && /rest|ice|elevat|brace|crutch|activity/i.test(lower)) {
    restrictions.push({ text: "Follow the activity limits and precautions described in the visit transcript." });
  }

  return {
    title,
    summary: (lines.slice(0, 3).join(". ") || text.slice(0, 280)).slice(0, 500),
    restrictions,
    medications,
    exercises,
    notes: "Fallback plan created from the uploaded doctor transcript because the intake model did not return required tool calls.",
  };
}

function recurrenceFromSchedule(schedule?: string): number | null {
  if (!schedule) return null;
  const normalized = schedule.toLowerCase();
  const everyHours = normalized.match(/every\s+(\d+)\s*(?:hours?|hrs?)/);
  if (everyHours) return Number(everyHours[1]) * 3600;
  if (/twice daily|2\s*(?:times|x)/.test(normalized)) return 12 * 3600;
  if (/daily|once daily|every day/.test(normalized)) return 24 * 3600;
  return null;
}

async function createFallbackCaseAndPlan(opts: {
  supabaseAdmin: any;
  userId: string;
  text: string;
  recipientEmail?: string;
}): Promise<AgentResult> {
  const { supabaseAdmin, userId, text } = opts;
  const plan = inferFallbackPlan(text);
  const { data: caseRow, error: caseErr } = await supabaseAdmin
    .from("cases")
    .insert({ user_id: userId, title: plan.title, summary: plan.summary })
    .select("id")
    .single();
  if (caseErr || !caseRow) throw caseErr ?? new Error("fallback case insert failed");

  const { data: planRow, error: planErr } = await supabaseAdmin
    .from("plans")
    .insert({
      case_id: caseRow.id,
      user_id: userId,
      title: plan.title,
      restrictions: plan.restrictions,
      medications: plan.medications,
      exercises: plan.exercises,
      notes: plan.notes ?? null,
    })
    .select("id")
    .single();
  if (planErr || !planRow) throw planErr ?? new Error("fallback plan insert failed");

  const now = Date.now();
  const reminderRows = [
    ...plan.medications.map((med) => ({
      plan_id: planRow.id,
      user_id: userId,
      kind: "medication",
      label: med.name,
      details: [med.dose, med.schedule].filter(Boolean).join(" · ") || null,
      due_at: new Date(now + 24 * 3600_000).toISOString(),
      recurrence_seconds: recurrenceFromSchedule(med.schedule),
      recurrence: recurrenceFromSchedule(med.schedule) ? `every_${recurrenceFromSchedule(med.schedule)}s` : "once",
      recipient: opts.recipientEmail ?? null,
    })),
    ...plan.exercises.map((exercise) => ({
      plan_id: planRow.id,
      user_id: userId,
      kind: "exercise",
      label: exercise.name,
      details: exercise.notes ?? null,
      due_at: new Date(now + 24 * 3600_000).toISOString(),
      recurrence_seconds: recurrenceFromSchedule(exercise.schedule) ?? 24 * 3600,
      recurrence: `every_${recurrenceFromSchedule(exercise.schedule) ?? 24 * 3600}s`,
      recipient: opts.recipientEmail ?? null,
    })),
    {
      plan_id: planRow.id,
      user_id: userId,
      kind: "checkin",
      label: "Recovery check-in",
      details: "Review pain, symptoms, medication use, and whether the plan is working.",
      due_at: new Date(now + 3 * 24 * 3600_000).toISOString(),
      recurrence_seconds: 3 * 24 * 3600,
      recurrence: `every_${3 * 24 * 3600}s`,
      recipient: opts.recipientEmail ?? null,
    },
  ];
  const { error: schedErr } = await supabaseAdmin.from("scheduled_items").insert(reminderRows);
  if (schedErr) throw schedErr;

  await supabaseAdmin.from("events").insert({
    user_id: userId,
    case_id: caseRow.id,
    kind: "tool_call",
    payload: { tool: "fallback_create_case_and_plan", case_id: caseRow.id, plan_id: planRow.id, reason: "model_missing_required_tools" },
  });
  await ingestMemory({ userId, id: `case-${caseRow.id}`, text: `Case: ${text}\n\nPlan saved as ${planRow.id}.` });

  return {
    caseId: caseRow.id,
    planId: planRow.id,
    scheduledCount: reminderRows.length,
    assistantMessage: "I saved the visit transcript and created a recovery plan from it.",
    toolCalls: [{ name: "fallback_create_case_and_plan", ok: true }, { name: "fallback_schedule_reminders", ok: true }],
  };
}

export async function runIngestAgent(opts: {
  userId: string;
  text: string;
  recipientEmail?: string;
}): Promise<AgentResult> {
  const { userId, text } = opts;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const messages: any[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: text },
  ];

  let caseId: string | null = null;
  let planId: string | null = null;
  let scheduledCount = 0;
  const toolCalls: AgentResult["toolCalls"] = [];

  // Up to 4 turns (give the model room to recover from a tool error).
  for (let turn = 0; turn < 4; turn++) {
    const completion = await callNebius(messages);
    const choice = completion.choices?.[0];
    const msg = choice?.message;
    if (!msg) throw new Error("Nebius returned no message");

    const tcs: ToolCall[] | undefined = msg.tool_calls;
    if (!tcs || tcs.length === 0) {
      // No tool calls this turn. If the required tools still haven't run,
      // nudge the model and try again instead of failing the whole ingest.
      if (!caseId || !planId) {
        if (turn < 3) {
          messages.push({ role: "assistant", content: msg.content ?? "" });
          const missing = !caseId && !planId
            ? "save_case and save_plan"
            : !caseId
            ? "save_case"
            : "save_plan";
          messages.push({
            role: "system",
            content: `You did not call the required tool(s): ${missing}. Do not reply in prose. Call the missing tool(s) now with the structured arguments derived from the transcript.`,
          });
          continue;
        }
        console.warn("[ingest] model skipped required tools; using deterministic transcript fallback");
        return createFallbackCaseAndPlan({
          supabaseAdmin,
          userId,
          text,
          recipientEmail: opts.recipientEmail,
        });
      }
      // Persist a case summary into HydraDB for future context retrieval.
      await ingestMemory({
        userId,
        id: `case-${caseId}`,
        text: `Case: ${text}\n\nPlan saved as ${planId}.`,
      });
      return {
        caseId,
        planId,
        scheduledCount,
        assistantMessage: msg.content ?? "",
        toolCalls,
      };
    }

    // Echo the assistant turn (with its tool_calls) back into the message list
    messages.push({
      role: "assistant",
      content: msg.content ?? "",
      tool_calls: tcs,
    });

    for (const tc of tcs) {
      const name = tc.function.name;
      let args: any = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}");
      } catch (e) {
        toolCalls.push({ name, ok: false, error: "bad json args" });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name,
          content: JSON.stringify({ ok: false, error: "Invalid JSON arguments" }),
        });
        continue;
      }

      if (name === "create_case_and_plan") {
        const a = args as CreateCaseArgs;
        const { data: caseRow, error: caseErr } = await supabaseAdmin
          .from("cases")
          .insert({
            user_id: userId,
            title: a.title,
            summary: a.summary,
          })
          .select("id")
          .single();
        if (caseErr || !caseRow) {
          toolCalls.push({ name, ok: false, error: caseErr?.message });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name,
            content: JSON.stringify({ ok: false, error: caseErr?.message }),
          });
          continue;
        }
        caseId = caseRow.id;
        const { data: planRow, error: planErr } = await supabaseAdmin
          .from("plans")
          .insert({
            case_id: caseId,
            user_id: userId,
            title: a.title,
            restrictions: a.restrictions ?? [],
            medications: a.medications ?? [],
            exercises: a.exercises ?? [],
            notes: a.notes ?? null,
          })
          .select("id")
          .single();
        if (planErr || !planRow) {
          toolCalls.push({ name, ok: false, error: planErr?.message });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name,
            content: JSON.stringify({ ok: false, error: planErr?.message }),
          });
          continue;
        }
        planId = planRow.id;
        toolCalls.push({ name, ok: true });
        await supabaseAdmin.from("events").insert({
          user_id: userId,
          case_id: caseId,
          kind: "tool_call",
          payload: { tool: name, case_id: caseId, plan_id: planId, args: a },
        });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name,
          content: JSON.stringify({ ok: true, case_id: caseId, plan_id: planId }),
        });
      } else if (name === "schedule_reminders") {
        if (!planId) {
          toolCalls.push({
            name,
            ok: false,
            error: "must call create_case_and_plan first",
          });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name,
            content: JSON.stringify({
              ok: false,
              error: "Call create_case_and_plan before scheduling reminders.",
            }),
          });
          continue;
        }
        const a = args as ScheduleArgs;
        const rows = (a.items ?? []).map((it) => ({
          plan_id: planId!,
          user_id: userId,
          kind: it.kind,
          label: it.label,
          details: it.details ?? null,
          due_at: it.first_due_at,
          recurrence_seconds: it.recurrence_seconds ?? null,
          recurrence: it.recurrence_seconds ? `every_${it.recurrence_seconds}s` : "once",
          recipient: opts.recipientEmail ?? null,
        }));
        if (rows.length === 0) {
          toolCalls.push({ name, ok: false, error: "no items" });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name,
            content: JSON.stringify({ ok: false, error: "Provide at least one item." }),
          });
          continue;
        }
        const { error: schedErr } = await supabaseAdmin
          .from("scheduled_items")
          .insert(rows);
        if (schedErr) {
          toolCalls.push({ name, ok: false, error: schedErr.message });
          messages.push({
            role: "tool",
            tool_call_id: tc.id,
            name,
            content: JSON.stringify({ ok: false, error: schedErr.message }),
          });
          continue;
        }
        scheduledCount = rows.length;
        toolCalls.push({ name, ok: true });
        await supabaseAdmin.from("events").insert({
          user_id: userId,
          case_id: caseId,
          kind: "tool_call",
          payload: { tool: name, count: rows.length },
        });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name,
          content: JSON.stringify({ ok: true, scheduled: rows.length }),
        });
      } else {
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name,
          content: JSON.stringify({ ok: false, error: `Unknown tool: ${name}` }),
        });
      }
    }
  }

  console.warn("[ingest] model did not finish within turn budget; using deterministic transcript fallback");
  return createFallbackCaseAndPlan({
    supabaseAdmin,
    userId,
    text,
    recipientEmail: opts.recipientEmail,
  });
}
