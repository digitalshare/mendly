// Authenticated chat: retrieve memories from HydraDB scoped to the user,
// ground the Nebius call in them, then dispatch the Memory Curator to decide
// what (if anything) should be persisted into HydraDB. Curation runs AFTER
// the user response is generated so it never blocks the reply itself.

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
// Server-only modules are loaded lazily inside the handler.

const NEBIUS_URL = "https://api.studio.nebius.com/v1/chat/completions";
const MODEL = "Qwen/Qwen3-235B-A22B-Instruct-2507";

const SYSTEM_PROMPT = `You are Mendly, a warm, plain-spoken recovery companion.
Speak like a careful friend, not a clinician. Keep replies short (1-3 sentences) unless the user asks for a plan, summary, or list — then use bullet points and be as long as needed.
You will be given the user's active plan, any proposed plan from a recent doctor visit, the latest doctor visit transcript, and memory snippets from prior conversations.
Memory lines may start with a "[MEM tier=... importance=... topic=...]" tag — treat that as metadata, not something to repeat.
When the user asks about "the plan", "what the doctor said", or "the visit", ground your answer in the Proposed plan and Latest doctor visit sections — summarize the restrictions, medications, and exercises, and offer practical suggestions for following them.
Ground every factual answer in the supplied context. If the answer is not in the memory, plan, or visit transcript, say so plainly rather than guessing.`;

async function callNebius(messages: Array<{ role: string; content: string }>): Promise<string> {
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) throw new Error("NEBIUS_API_KEY missing");
  const res = await fetch(NEBIUS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, messages, temperature: 0.5 }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Nebius ${res.status}: ${text.slice(0, 500)}`);
  const completion = JSON.parse(text);
  return completion?.choices?.[0]?.message?.content?.trim() ?? "";
}

export const chatTurn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const data = input as { prompt?: unknown };
    if (typeof data?.prompt !== "string" || !data.prompt.trim()) {
      throw new Error("prompt required");
    }
    return { prompt: data.prompt.trim() };
  })
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    const prompt = data.prompt;
    const { queryMemoriesAdaptive, ingestMemory } = await import("./hydra.server");
    const { formulateQueries, curateTurn } = await import("./curator.server");

    // 1. Curator-formulated adaptive retrieval queries.
    const queries = formulateQueries(prompt);
    const memories = await queryMemoriesAdaptive({ userId, queries });

    // 2. Pull the user's active plan AND the most recent plan (which may be a
    //    proposed/unconfirmed plan from a just-ingested visit transcript). The
    //    agent needs both: authoritative active plan, plus any pending plan so
    //    it can discuss/suggest what the doctor proposed before the user
    //    confirms it.
    const { data: activePlan } = await supabase
      .from("plans")
      .select("title, restrictions, medications, exercises, notes, safety, is_active, updated_at")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: latestPlan } = await supabase
      .from("plans")
      .select("title, restrictions, medications, exercises, notes, safety, is_active, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const proposedPlan =
      latestPlan && !latestPlan.is_active ? latestPlan : null;
    const planRow = activePlan ?? latestPlan ?? null;

    const fmtPlan = (p: typeof activePlan, label: string) =>
      `${label}: ${p?.title ?? "(untitled)"}
Restrictions: ${JSON.stringify(p?.restrictions ?? [])}
Medications: ${JSON.stringify(p?.medications ?? [])}
Exercises: ${JSON.stringify(p?.exercises ?? [])}
Notes: ${JSON.stringify(p?.notes ?? null)}
Safety: ${JSON.stringify(p?.safety ?? null)}`;

    // 2b. Pull the most recent visit_summary event so the agent has the raw
    //     doctor transcript / structured summary to ground answers about
    //     "what did the doctor say" or "what's the plan from the visit".
    const { data: lastVisit } = await supabase
      .from("events")
      .select("payload, created_at")
      .eq("user_id", userId)
      .eq("kind", "visit_summary")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const planParts: string[] = [];
    if (activePlan) planParts.push(fmtPlan(activePlan, "Active plan"));
    if (proposedPlan)
      planParts.push(
        fmtPlan(
          proposedPlan,
          "Proposed plan from latest doctor visit (NOT yet confirmed by the user — discuss it, summarize it, answer questions about it, and offer suggestions)",
        ),
      );
    if (!activePlan && !proposedPlan) planParts.push("No plan on file yet.");

    if (lastVisit?.payload) {
      const p = lastVisit.payload as Record<string, unknown>;
      const transcript = typeof p.transcript === "string" ? p.transcript : "";
      planParts.push(
        `Latest doctor visit (recorded ${lastVisit.created_at}):
Title: ${p.title ?? "(untitled)"}
Restrictions: ${JSON.stringify(p.restrictions ?? [])}
Medications: ${JSON.stringify(p.medications ?? [])}
Exercises: ${JSON.stringify(p.exercises ?? [])}
Transcript excerpt: ${transcript.slice(0, 2000)}`,
      );
    }

    const planBlock = planParts.join("\n\n");

    const memoryBlock = memories.length
      ? `## Retrieved memory (${memories.length})\n${memories.map((m, i) => `(${i + 1}) ${m.text}`).join("\n")}`
      : "## Retrieved memory\n(none for this turn)";

    // 3. Audit the retrieval BEFORE generation — proof recall happened.
    await supabase.from("events").insert({
      user_id: userId,
      kind: "curator_query_formulated",
      payload: { prompt, queries, chunk_count: memories.length },
    });

    // 4. Generate the user-facing reply, addressing the user by name when known.
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle();
    const displayName = (profile?.display_name as string | null) ?? null;
    const firstName = displayName ? displayName.split(" ")[0] : null;
    const identityBlock = firstName
      ? `The user's name is ${firstName}. Address them by their first name when natural.`
      : `You don't know the user's name yet.`;
    const reply = await callNebius([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "system", content: identityBlock },
      { role: "system", content: planBlock },
      { role: "system", content: memoryBlock },
      { role: "user", content: prompt },
    ]);
    if (!reply) throw new Error("Empty reply from model");


    // 5. Persist the raw turn into Postgres — system of record.
    const { data: turnEvent } = await supabase
      .from("events")
      .insert({
        user_id: userId,
        kind: "chat_turn",
        payload: { prompt, reply, used_memories: memories.length },
      })
      .select("id")
      .single();

    const sourceEventId = (turnEvent?.id as string | undefined) ?? "unknown";

    // 5b. Verbatim turn ingest into HydraDB. The curator distills high-signal
    //     facts, but the user also wants the full conversation searchable for
    //     future RAG retrieval — so we store every turn as a low-importance
    //     working memory tagged as a raw chat transcript. Retrieval scoring
    //     keeps these from dominating, but they remain semantically searchable.
    try {
      const rawId = `chat-${sourceEventId}`;
      await ingestMemory({
        userId,
        id: rawId,
        text: `Chat turn — user said: "${prompt}" | Mendly replied: "${reply}"`,
        infer: false,
        meta: {
          tier: "working",
          importance: "low",
          topic: "other",
          source_event_id: sourceEventId,
          related_to: "chat_transcript",
        },
      });
      await supabase.from("events").insert({
        user_id: userId,
        kind: "chat_turn_ingested",
        payload: { memory_id: rawId, source_event_id: sourceEventId },
      });
    } catch (e) {
      console.error("[chat] raw turn ingest failed:", (e as Error).message);
    }

    // 6. Dispatch the Curator. We await so the run completes in this request
    //    (serverless workers may kill detached promises), but it uses the cheap
    //    Qwen3-30B model and the user reply is already computed — no extra
    //    perceived chat latency for the model's main response.
    try {
      await curateTurn({
        userId,
        userMsg: prompt,
        assistantMsg: reply,
        sourceEventId,
        activePlanSummary: planRow ? `${planRow.title}` : "none",
        recentMemories: memories,
        supabase,
      });
    } catch (e) {
      console.error("[curator] dispatch failed:", (e as Error).message);
    }

    // 7. Plan tracker: if the reply contains a concrete plan, persist it into
    //    cases/plans/scheduled_items so it shows up in My Recovery.
    let trackedPlanId: string | null = null;
    try {
      const { trackChatPlan } = await import("./chat-plan-extractor.server");
      const recipientEmail = (context.claims as { email?: string } | null)?.email;
      const result = await trackChatPlan({
        userId,
        prompt,
        reply,
        sourceEventId,
        recipientEmail,
        supabase,
      });
      trackedPlanId = result.reason === "tracked" ? result.planId : null;
      await supabase.from("events").insert({
        user_id: userId,
        kind: "chat_plan_extractor",
        payload: { source_event_id: sourceEventId, plan_id: result.planId, reason: result.reason },
      });
    } catch (e) {
      console.error("[chat plan extractor] failed:", (e as Error).message);
    }

    return { reply, usedMemories: memories.length, queries, trackedPlanId };
  });
