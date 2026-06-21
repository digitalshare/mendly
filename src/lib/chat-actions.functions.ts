// Chat-driven side actions: add a reminder to the active plan, and apply a
// small plan update (add/replace an exercise or medication) when the user
// explicitly asks Mendly to do it from chat.

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function recurrenceFromText(text: string): { seconds: number | null; label: string } {
  const t = text.toLowerCase();
  const every = t.match(/every\s+(\d+)\s*(hour|hr|day)s?/);
  if (every) {
    const n = Number(every[1]);
    const unit = every[2].startsWith("d") ? 86400 : 3600;
    return { seconds: n * unit, label: `every_${n * unit}s` };
  }
  if (/twice (a )?day|2x daily|two times a day/.test(t)) return { seconds: 12 * 3600, label: "every_43200s" };
  if (/daily|every day|once a day/.test(t)) return { seconds: 86400, label: "every_86400s" };
  if (/weekly|every week/.test(t)) return { seconds: 7 * 86400, label: "every_604800s" };
  return { seconds: null, label: "once" };
}

function nextDueFromText(text: string): string {
  const t = text.toLowerCase();
  const inMatch = t.match(/in\s+(\d+)\s*(minute|min|hour|hr|day)s?/);
  if (inMatch) {
    const n = Number(inMatch[1]);
    const u = inMatch[2];
    const ms = u.startsWith("d") ? n * 86400_000 : u.startsWith("h") ? n * 3600_000 : n * 60_000;
    return new Date(Date.now() + ms).toISOString();
  }
  const at = t.match(/at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (at) {
    const d = new Date();
    let h = Number(at[1]);
    const m = at[2] ? Number(at[2]) : 0;
    const ap = at[3];
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    d.setHours(h, m, 0, 0);
    if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1);
    return d.toISOString();
  }
  // default: 1h from now
  return new Date(Date.now() + 3600_000).toISOString();
}

export const addChatReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const d = input as { label?: unknown; kind?: unknown; details?: unknown; freeText?: unknown };
    if (typeof d?.label !== "string" || !d.label.trim()) throw new Error("label required");
    return {
      label: d.label.trim().slice(0, 120),
      kind: typeof d.kind === "string" ? d.kind : "general",
      details: typeof d.details === "string" ? d.details : null,
      freeText: typeof d.freeText === "string" ? d.freeText : "",
    };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;

    // Need a plan_id for FK. Prefer the active plan; otherwise create a
    // lightweight "Personal reminders" plan so users without a recovery plan
    // can still set reminders from chat.
    const { data: active } = await supabase
      .from("plans")
      .select("id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let planId = active?.id as string | undefined;
    if (!planId) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: caseRow, error: caseErr } = await supabaseAdmin
        .from("cases")
        .insert({ user_id: userId, title: "Personal reminders", summary: "Reminders you've asked Mendly to keep." })
        .select("id")
        .single();
      if (caseErr || !caseRow) throw caseErr ?? new Error("could not create case");
      const { data: planRow, error: planErr } = await supabaseAdmin
        .from("plans")
        .insert({
          case_id: caseRow.id,
          user_id: userId,
          title: "Personal reminders",
          restrictions: [],
          medications: [],
          exercises: [],
          notes: "Lightweight container for chat-set reminders.",
          is_active: true,
        })
        .select("id")
        .single();
      if (planErr || !planRow) throw planErr ?? new Error("could not create plan");
      planId = planRow.id as string;
    }

    const { seconds, label: recLabel } = recurrenceFromText(data.freeText || data.label);
    const dueAt = nextDueFromText(data.freeText || "");
    const recipient = (claims as { email?: string } | null)?.email ?? null;

    const { data: itemRow, error: itemErr } = await supabase
      .from("scheduled_items")
      .insert({
        plan_id: planId,
        user_id: userId,
        kind: data.kind,
        label: data.label,
        details: data.details,
        due_at: dueAt,
        recurrence_seconds: seconds,
        recurrence: recLabel,
        recipient,
      })
      .select("id, due_at, recurrence")
      .single();
    if (itemErr) throw itemErr;

    await supabase.from("events").insert({
      user_id: userId,
      kind: "tool_call",
      payload: { tool: "chat_reminder_added", item_id: itemRow?.id, label: data.label },
    });

    return {
      ok: true,
      itemId: itemRow?.id as string,
      dueAt: itemRow?.due_at as string,
      recurrence: (itemRow?.recurrence as string) ?? "once",
    };
  });
