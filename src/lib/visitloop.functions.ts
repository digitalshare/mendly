// Server functions for the visit-to-visit recovery loop.

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type DiscussionItem = {
  id: string;
  appointmentId: string | null;
  label: string;
  why: string | null;
  sourceMemoryRef: string | null;
  checked: boolean;
  position: number;
};

// Most recent inactive plan (a draft awaiting confirmation), within last 24h.
export const getDraftPlan = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data } = await supabase
      .from("plans")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return { plan: null };
    return {
      plan: {
        id: data.id as string,
        caseId: data.case_id as string,
        title: data.title as string,
        restrictions: (data.restrictions as Array<{ text: string }>) ?? [],
        medications: (data.medications as Array<{ name: string; dose?: string; schedule?: string }>) ?? [],
        exercises: (data.exercises as Array<{ name: string; schedule?: string; notes?: string }>) ?? [],
        notes: (data.notes as string | null) ?? null,
      },
    };
  });

// Start appointment prep: create appointment, run prep retrieval, return items.
export const startAppointmentPrep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const d = input as { label?: string; scheduledFor?: string | null };
    return {
      label: typeof d?.label === "string" && d.label.trim() ? d.label.trim() : "Upcoming visit",
      scheduledFor: typeof d?.scheduledFor === "string" ? d.scheduledFor : null,
    };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: appt, error } = await supabase
      .from("appointments")
      .insert({
        user_id: userId,
        label: data.label,
        scheduled_for: data.scheduledFor,
        status: "upcoming",
      })
      .select("id, label, scheduled_for")
      .single();
    if (error || !appt) throw error ?? new Error("appointment insert failed");

    const { buildPrepDiscussion } = await import("./visitloop.server");
    const result = await buildPrepDiscussion({ supabase, userId, appointmentId: appt.id as string });

    await supabase.from("notifications").insert({
      user_id: userId,
      kind: "reminder",
      title: "Discussion list ready",
      body: `${result.items.length} thing${result.items.length === 1 ? "" : "s"} to raise at your next visit.`,
      chat_context: { kind: "discussion_list", appointment_id: appt.id },
    });

    return {
      appointmentId: appt.id as string,
      label: appt.label as string,
      scheduledFor: appt.scheduled_for as string | null,
      items: result.items,
      usedMemoryCount: result.usedMemoryCount,
      recencyBias: result.recencyBias,
    };
  });

export const getDiscussionItems = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const d = input as { appointmentId?: unknown };
    if (typeof d?.appointmentId !== "string") throw new Error("appointmentId required");
    return { appointmentId: d.appointmentId };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: appt } = await supabase
      .from("appointments")
      .select("id, label, scheduled_for")
      .eq("id", data.appointmentId)
      .eq("user_id", userId)
      .maybeSingle();
    const { data: rows } = await supabase
      .from("discussion_items")
      .select("*")
      .eq("appointment_id", data.appointmentId)
      .eq("user_id", userId)
      .order("position", { ascending: true });
    const items: DiscussionItem[] = (rows ?? []).map((r: any) => ({
      id: r.id,
      appointmentId: r.appointment_id,
      label: r.label,
      why: r.why,
      sourceMemoryRef: r.source_memory_ref,
      checked: r.checked,
      position: r.position,
    }));
    return { appointment: appt ?? null, items };
  });

export const addDiscussionItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const d = input as { appointmentId?: unknown; label?: unknown; why?: unknown };
    if (typeof d?.appointmentId !== "string") throw new Error("appointmentId required");
    if (typeof d?.label !== "string" || !d.label.trim()) throw new Error("label required");
    return {
      appointmentId: d.appointmentId,
      label: d.label.trim(),
      why: typeof d?.why === "string" ? d.why.trim() : null,
    };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { count } = await supabase
      .from("discussion_items")
      .select("id", { count: "exact", head: true })
      .eq("appointment_id", data.appointmentId)
      .eq("user_id", userId);
    const { data: row, error } = await supabase
      .from("discussion_items")
      .insert({
        user_id: userId,
        appointment_id: data.appointmentId,
        label: data.label,
        why: data.why,
        position: count ?? 999,
      })
      .select("id")
      .single();
    if (error || !row) throw error ?? new Error("insert failed");
    return { id: row.id as string };
  });

export const toggleDiscussionItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const d = input as { id?: unknown; checked?: unknown };
    if (typeof d?.id !== "string") throw new Error("id required");
    return { id: d.id, checked: Boolean(d?.checked) };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("discussion_items")
      .update({ checked: data.checked })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw error;
    return { ok: true };
  });

export const deleteDiscussionItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const d = input as { id?: unknown };
    if (typeof d?.id !== "string") throw new Error("id required");
    return { id: d.id };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("discussion_items")
      .delete()
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw error;
    return { ok: true };
  });

export const getUpcomingAppointment = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from("appointments")
      .select("id, label, scheduled_for, status")
      .eq("user_id", userId)
      .eq("status", "upcoming")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return { appointment: data ?? null };
  });

// All persisted doctor visits for the signed-in user, derived from the
// visit_summary events log so it survives reloads.
export const listVisitSummaries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("events")
      .select("id, created_at, payload")
      .eq("user_id", userId)
      .eq("kind", "visit_summary")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    const visits = (data ?? []).map((row) => {
      const p = (row.payload as Record<string, unknown>) ?? {};
      const title = (p.title as string) ?? "Doctor visit";
      const restrictions = (p.restrictions as Array<{ text: string }>) ?? [];
      const meds = (p.medications as Array<{ name: string }>) ?? [];
      const exercises = (p.exercises as Array<{ name: string }>) ?? [];
      const bits: string[] = [title];
      if (restrictions.length) bits.push(`${restrictions.length} restriction${restrictions.length === 1 ? "" : "s"}`);
      if (meds.length) bits.push(`${meds.length} med${meds.length === 1 ? "" : "s"}`);
      if (exercises.length) bits.push(`${exercises.length} exercise${exercises.length === 1 ? "" : "s"}`);
      return {
        id: row.id as string,
        date: row.created_at as string,
        title,
        pointer: bits.join(" · "),
        restrictions,
        medications: meds,
        exercises,
        transcriptExcerpt: typeof p.transcript === "string" ? (p.transcript as string).slice(0, 400) : "",
      };
    });
    return { visits };
  });
