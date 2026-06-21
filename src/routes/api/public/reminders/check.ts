import { createFileRoute } from "@tanstack/react-router";

// Finds active scheduled_items whose due_at <= now(), emails each one,
// advances due_at by recurrence_seconds (or deactivates one-shots),
// logs an event row per send.
async function runCheck() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { sendEmail, reminderEmailHtml } = await import("@/lib/email.server");

  const now = new Date();
  const { data: due, error } = await supabaseAdmin
    .from("scheduled_items")
    .select("*")
    .eq("active", true)
    .lte("due_at", now.toISOString())
    .limit(50);

  if (error) throw error;

  const sends: Array<Record<string, unknown>> = [];
  // Cache profile display_name per user_id within this run.
  const nameCache = new Map<string, string | null>();
  async function nameFor(userId: string): Promise<string | null> {
    if (nameCache.has(userId)) return nameCache.get(userId)!;
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle();
    const n = (data?.display_name as string | null) ?? null;
    nameCache.set(userId, n);
    return n;
  }
  for (const item of due ?? []) {
    const to = (item as any).recipient as string | null;
    const subject = `Mendly · ${(item as any).label}`;
    const recipientName = await nameFor((item as any).user_id as string);
    const html = reminderEmailHtml({
      label: (item as any).label,
      details: (item as any).details,
      kind: (item as any).kind,
      recipientName,
    });


    const result = to
      ? await sendEmail({ to, subject, html })
      : { sent: false, provider: "log" as const, error: "no recipient on item" };

    // Advance schedule
    const recur = (item as any).recurrence_seconds as number | null;
    if (recur && recur > 0) {
      // Roll forward in steps of recur until due_at > now, so we don't
      // re-fire the same slot if the checker was offline for a while.
      let next = new Date((item as any).due_at).getTime();
      while (next <= now.getTime()) next += recur * 1000;
      await supabaseAdmin
        .from("scheduled_items")
        .update({
          due_at: new Date(next).toISOString(),
          last_sent_at: now.toISOString(),
        })
        .eq("id", (item as any).id);
    } else {
      await supabaseAdmin
        .from("scheduled_items")
        .update({ active: false, last_sent_at: now.toISOString() })
        .eq("id", (item as any).id);
    }

    await supabaseAdmin.from("events").insert({
      user_id: (item as any).user_id,
      kind: "reminder_sent",
      payload: {
        item_id: (item as any).id,
        label: (item as any).label,
        kind: (item as any).kind,
        to,
        result,
      },
    });

    // Notify the user in-app so the bell + tap-to-chat-with-context works.
    await supabaseAdmin.from("notifications").insert({
      user_id: (item as any).user_id,
      kind: "reminder",
      title: `Reminder · ${(item as any).label}`,
      body: (item as any).details ?? null,
      chat_context: `Your ${(item as any).kind} reminder for "${(item as any).label}" just fired. How did it go?`,
    });

    sends.push({
      id: (item as any).id,
      label: (item as any).label,
      to,
      result,
    });
  }

  return { checked_at: now.toISOString(), processed: sends.length, sends };
}

export const Route = createFileRoute("/api/public/reminders/check")({
  server: {
    handlers: {
      GET: async () => {
        try {
          return Response.json({ ok: true, ...(await runCheck()) });
        } catch (e) {
          console.error("[/api/public/reminders/check]", e);
          return Response.json(
            { ok: false, error: (e as Error).message },
            { status: 500 },
          );
        }
      },
      POST: async () => {
        try {
          return Response.json({ ok: true, ...(await runCheck()) });
        } catch (e) {
          return Response.json(
            { ok: false, error: (e as Error).message },
            { status: 500 },
          );
        }
      },
    },
  },
});
