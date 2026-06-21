// Memory Curator — runs AFTER each chat turn on a cheap, fast model.
// Decides what's worth remembering, supersedes contradictions, and drops noise.
// Postgres is the system of record (events); HydraDB is the curated subset.

import type { SupabaseClient } from "@supabase/supabase-js";
import { ingestMemory, deleteMemory, type CuratorMeta } from "./hydra.server";

const NEBIUS_URL = "https://api.studio.nebius.com/v1/chat/completions";
const CURATOR_MODEL = "Qwen/Qwen3-30B-A3B-Instruct-2507";

const CURATOR_SYSTEM = `You are Mendly's Memory Curator. You decide what a long-term memory store should remember about this patient's recovery.

Hard rules:
- Postgres already keeps everything. Only store distilled, high-signal facts.
- Treatment-relevant only: current restrictions, prescribed medications, prescribed exercises, reported symptoms, upcoming appointments, learned patterns (a complaint recurring across turns).
- ALWAYS capture any issue or problem the user reports while following their plan — pain during a specific exercise, missed/skipped sessions, medication side effects, sleep disruption, swelling, mood/energy changes tied to recovery, a restriction they couldn't follow, a flare-up. These are exactly the items the patient needs to raise at their next visit. Mark them topic="symptom" (or "exercise"/"medication"/"restriction" when more specific) with importance="high" if it's new or sharp, "medium" otherwise. Include the trigger context (which exercise/med/activity).
- DROP small talk, generic mood comments unrelated to recovery, routine "ok/done/fine" confirmations.
- Never duplicate a contradictory fact. If new info changes an existing memory, emit "supersedes" with the old id.
- Default to working+low when unsure. Promotion to durable comes from recurrence.
- Each memory text MUST be a single short sentence in third person (about the user).

Respond with ONLY a JSON object of this exact shape, no prose:
{
  "actions": [
    { "type": "upsert", "content": "...", "tier": "working|durable", "importance": "high|medium|low", "topic": "medication|exercise|symptom|restriction|appointment|other", "related_to": "...optional...", "supersedes": "...optional id..." },
    { "type": "drop_noise", "reason": "..." },
    { "type": "reinforce", "id": "...existing memory id..." },
    { "type": "promote", "id": "...existing memory id..." }
  ]
}
If nothing is worth storing, return {"actions":[{"type":"drop_noise","reason":"..."}]}.`;

type CuratorAction =
  | { type: "upsert"; content: string; tier: CuratorMeta["tier"]; importance: CuratorMeta["importance"]; topic: CuratorMeta["topic"]; related_to?: string; supersedes?: string }
  | { type: "drop_noise"; reason?: string }
  | { type: "reinforce"; id: string }
  | { type: "promote"; id: string };

// ─── Retrieval-query formulation (synchronous, runs BEFORE main reply) ──────

const SAFETY = /\b(hurt|pain|sore|swell|numb|restrict|safe|can i|should i|tingling|fever|sharp|locked)\b/i;
const SPECIFIC = /\b\d+(\.\d+)?\b|\b(ibuprofen|paracetamol|acetaminophen|naproxen|aspirin|gabapentin|tramadol|amoxicillin|metformin|squat|lunge|deadlift|plank|knee|shoulder|hip|ankle|elbow|wrist)\b/i;
const TOPICS: Array<{ rx: RegExp; topic: CuratorMeta["topic"] }> = [
  { rx: /\b(med|medication|pill|dose|mg|tablet|prescription|ibuprofen|paracetamol|acetaminophen|naproxen|aspirin|gabapentin|tramadol|amoxicillin|metformin)\b/i, topic: "medication" },
  { rx: /\b(exercise|workout|squat|lunge|deadlift|plank|stretch|rep|set|physio)\b/i, topic: "exercise" },
  { rx: /\b(pain|sore|swell|numb|tingling|stiff|click|locked|sharp|ache)\b/i, topic: "symptom" },
  { rx: /\b(restrict|avoid|no\s+\w+|cant|can't|cleared)\b/i, topic: "restriction" },
  { rx: /\b(appointment|visit|follow.?up|see\s+(my|the)\s+(doctor|surgeon|physio))\b/i, topic: "appointment" },
];

export type FormulatedQuery = { query: string; alpha: number; recencyBias?: number; topic?: CuratorMeta["topic"]; limit?: number };

export function formulateQueries(userMsg: string): FormulatedQuery[] {
  const out: FormulatedQuery[] = [];
  const isSpecific = SPECIFIC.test(userMsg);
  const isSafety = SAFETY.test(userMsg);

  // Primary query — adaptive alpha + recency.
  out.push({
    query: userMsg,
    alpha: isSpecific ? 0.3 : 0.8,
    recencyBias: isSafety ? 0.5 : 0.35,
    limit: 6,
  });

  // Secondary topic-scoped query if we can detect one.
  for (const { rx, topic } of TOPICS) {
    if (rx.test(userMsg)) {
      out.push({
        query: `${topic}: ${userMsg}`,
        alpha: 0.4,
        recencyBias: 0.4,
        topic,
        limit: 4,
      });
      break;
    }
  }
  return out;
}

// ─── Curation (asynchronous, runs AFTER the user reply is returned) ─────────

async function callCuratorModel(messages: Array<{ role: string; content: string }>): Promise<string> {
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) throw new Error("NEBIUS_API_KEY missing");
  const res = await fetch(NEBIUS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CURATOR_MODEL,
      messages,
      temperature: 0.1,
      response_format: { type: "json_object" },
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Nebius curator ${res.status}: ${text.slice(0, 400)}`);
  const completion = JSON.parse(text);
  return completion?.choices?.[0]?.message?.content?.trim() ?? "{}";
}

function parseActions(raw: string): CuratorAction[] {
  try {
    const obj = JSON.parse(raw);
    const acts = Array.isArray(obj?.actions) ? obj.actions : [];
    return acts.filter((a: any) => typeof a?.type === "string");
  } catch {
    return [];
  }
}

export async function curateTurn(opts: {
  userId: string;
  userMsg: string;
  assistantMsg: string;
  sourceEventId: string;
  activePlanSummary: string;
  recentMemories: Array<{ text: string }>;
  supabase: SupabaseClient<any>;
}): Promise<void> {
  const { userId, userMsg, assistantMsg, sourceEventId, activePlanSummary, recentMemories, supabase } = opts;

  const context = [
    `Active plan summary: ${activePlanSummary}`,
    `Recent memory snapshot (${recentMemories.length}):`,
    ...recentMemories.slice(0, 6).map((m, i) => `  (${i + 1}) ${m.text}`),
    "",
    `New turn:`,
    `USER: ${userMsg}`,
    `MENDLY: ${assistantMsg}`,
  ].join("\n");

  let actions: CuratorAction[] = [];
  try {
    const raw = await callCuratorModel([
      { role: "system", content: CURATOR_SYSTEM },
      { role: "user", content: context },
    ]);
    actions = parseActions(raw);
  } catch (e) {
    await supabase.from("events").insert({
      user_id: userId,
      kind: "curator_error",
      payload: { stage: "model", error: (e as Error).message, source_event_id: sourceEventId },
    });
    return;
  }

  if (!actions.length) return;

  for (const action of actions) {
    try {
      if (action.type === "drop_noise") {
        await supabase.from("events").insert({
          user_id: userId,
          kind: "curator_memory_dropped_noise",
          payload: { reason: action.reason ?? null, source_event_id: sourceEventId },
        });
        continue;
      }

      if (action.type === "upsert") {
        const memId = `cur-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const meta: CuratorMeta = {
          tier: action.tier,
          importance: action.importance,
          topic: action.topic,
          related_to: action.related_to,
          source_event_id: sourceEventId,
          supersedes: action.supersedes,
        };

        // Supersede before insert so the old fact is gone before the new one lands.
        if (action.supersedes) {
          await deleteMemory({ userId, id: action.supersedes });
          await supabase.from("events").insert({
            user_id: userId,
            kind: "curator_memory_superseded",
            payload: { old_id: action.supersedes, new_id: memId, source_event_id: sourceEventId },
          });
        }

        const result = await ingestMemory({
          userId,
          id: memId,
          text: action.content,
          infer: meta.tier === "durable",
          meta,
        });

        await supabase.from("events").insert({
          user_id: userId,
          kind: "curator_memory_upserted",
          payload: {
            memory_id: result?.id ?? memId,
            content: action.content,
            tier: meta.tier,
            importance: meta.importance,
            topic: meta.topic,
            related_to: meta.related_to ?? null,
            source_event_id: sourceEventId,
          },
        });
        continue;
      }

      if (action.type === "reinforce" || action.type === "promote") {
        await supabase.from("events").insert({
          user_id: userId,
          kind: action.type === "promote" ? "curator_promoted" : "curator_reinforced",
          payload: { memory_id: action.id, source_event_id: sourceEventId },
        });
        continue;
      }
    } catch (e) {
      await supabase.from("events").insert({
        user_id: userId,
        kind: "curator_error",
        payload: { stage: "action", action, error: (e as Error).message, source_event_id: sourceEventId },
      });
    }
  }
}
