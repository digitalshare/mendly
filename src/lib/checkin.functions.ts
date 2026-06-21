// Check-ins + safety routing — auth-gated.

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CheckinKind = "medication" | "workout" | "general";

export const recordCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const data = input as { kind?: unknown; note?: unknown; pain_level?: unknown };
    const kind = (typeof data?.kind === "string" ? data.kind : "general") as CheckinKind;
    if (!["medication", "workout", "general"].includes(kind)) {
      throw new Error("invalid kind");
    }
    const note = typeof data?.note === "string" ? data.note : null;
    const painLevel = typeof data?.pain_level === "number" ? data.pain_level : null;
    if (!note && painLevel == null) throw new Error("note or pain_level required");
    return { kind, note, pain_level: painLevel };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Pull pain_max from active plan, default 7.
    const { data: planRow } = await supabase
      .from("plans")
      .select("safety")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const painMax = (planRow?.safety as { pain_max?: number } | null)?.pain_max ?? 7;

    const redFlag =
      (data.pain_level != null && data.pain_level >= painMax) ||
      (data.note != null && /\b(numb|numbness|can'?t bear|severe swelling|fever|chest pain|fainted)\b/i.test(data.note));

    const eventKind = redFlag ? "safety_alert" : "checkin";
    const { data: evRow, error } = await supabase
      .from("events")
      .insert({
        user_id: userId,
        kind: eventKind,
        payload: { kind: data.kind, note: data.note, pain_level: data.pain_level },
      })
      .select("id")
      .single();
    if (error) throw error;

    // Lazy import hydra to keep .functions.ts client-safe.
    const { ingestMemory } = await import("./hydra.server");
    const summary = `${eventKind === "safety_alert" ? "SAFETY ALERT" : "Check-in"} (${data.kind}): ${
      data.note ?? "(no note)"
    }${data.pain_level != null ? ` · pain ${data.pain_level}/10` : ""}`;
    await ingestMemory({ userId, id: `ck-${evRow.id}`, text: summary, infer: true });

    // Surface safety alerts as notifications too.
    if (redFlag) {
      await supabase.from("notifications").insert({
        user_id: userId,
        kind: "safety_alert",
        title: "Let's pause and check in",
        body: data.note ?? "You reported a concerning symptom — let's talk it through.",
        chat_context: `You told me ${
          data.note ?? `pain at ${data.pain_level}/10`
        }. That's outside the safe range we set — want to walk through what's going on?`,
      });
    }

    return { ok: true, redFlag, eventId: evRow.id };
  });
