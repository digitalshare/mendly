import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Send } from "lucide-react";
import { z } from "zod";
import {
  appendChatMessage,
  confirmPlan,
  getState,
  replaceChatMessage,
  setChatDraft,
  useStore,
  type ChatMessage,
} from "@/lib/store";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { ProposedPlanCard } from "@/components/ProposedPlanCard";
import { DiscussionListCard } from "@/components/DiscussionListCard";
import {
  activatePlan,
  ingestCase,
  livePlanToProposed,
} from "@/lib/agent.functions";
import { chatTurn } from "@/lib/chat.functions";
import { recordCheckin } from "@/lib/checkin.functions";
import { getDraftPlan, startAppointmentPrep } from "@/lib/visitloop.functions";
import { addChatReminder } from "@/lib/chat-actions.functions";

// Deterministic, lightweight intent classifier. Runs on the raw user text
// before we hit the model so we can fire side-effects (check-in logging,
// safety pause) without waiting for the LLM.
function classifyIntent(text: string): {
  kind: "medication" | "workout" | "general" | null;
  painLevel: number | null;
  redFlag: boolean;
} {
  const t = text.toLowerCase();
  const painMatch = t.match(/\b(?:pain|hurt|sore)[^.]{0,40}?\b([0-9]|10)\b(?:\/10)?/);
  const painLevel = painMatch ? Number(painMatch[1]) : null;
  const redFlag = /\b(numb|numbness|can'?t bear|severe swelling|fever|chest pain|fainted|tingling)\b/.test(t)
    || (painLevel != null && painLevel >= 8);
  if (/\b(took|taking|just had|popped|swallowed)\b.*\b(ibuprofen|paracetamol|tylenol|advil|naproxen|aspirin|pill|meds|medication|tablet)\b/.test(t)
      || /\bjust (took|had) my (med|pill|ibuprofen|tablet)/.test(t)) {
    return { kind: "medication", painLevel, redFlag };
  }
  if (painLevel != null || /\b(set|rep|exercise|workout|session|squat|lunge|stretch)\b.*\b(hurt|sore|pain|tight|stiff)\b/.test(t)) {
    return { kind: "workout", painLevel, redFlag };
  }
  return { kind: null, painLevel, redFlag };
}

const search = z.object({ context: z.string().optional() });

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [{ title: "Chat — Mendly" }] }),
  validateSearch: search,
  component: Chat,
});

// Heuristic: looks like a fresh injury/condition description that should be ingested,
// not a back-and-forth conversation turn.
function looksLikeIngestion(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(tore|torn|broke|fractur|sprain|surger|diagnos|injur|hurt my|doctor said|prescrib|put me on|told to take)\b/.test(t)
    && text.split(/\s+/).length >= 6;
}

// "Build me a plan from the doctor visit" intent — pulls the most recent draft plan.
function asksForPlanFromVisit(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(what (should|do) i (plan|do)|build (me )?a plan|based on (what|the) doctor|from (my|the) (visit|doctor)|doctor said.*plan|make a plan)\b/.test(t);
}

// Appointment-prep intent — switches Mendly into discussion-list mode.
function asksForAppointmentPrep(text: string): { match: boolean; label: string } {
  const t = text.toLowerCase();
  const m =
    /\b(follow.?up|appointment|check.?up|seeing (the|my|a) (doctor|dr|physio|therapist|surgeon)|next visit|visit (on|next|coming|tomorrow|today)|planning (a|my|the|another)?\s*(visit|appointment|check.?up|follow.?up)|going (to|in|back) (to )?(see )?(the )?(doctor|dr|physio|clinic|hospital)|scheduled (a|an|my) (visit|appointment|check.?up)|have (a|an|my) (visit|appointment|check.?up|follow.?up))\b/.test(
      t,
    ) ||
    /\b(prep|prepare|get ready|things to ask|questions for) (me )?(for )?(the |my |a |an )?(doctor|visit|appointment|follow.?up|check.?up)\b/.test(
      t,
    );
  if (!m) return { match: false, label: "" };
  const dayMatch = t.match(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|this week|in \d+ days?)\b/);
  return { match: true, label: dayMatch ? `Visit ${dayMatch[0]}` : "Upcoming visit" };
}

// Reminder intent — user explicitly asks Mendly to set/add a reminder.
function asksForReminder(text: string): { match: boolean; label: string; kind: string } {
  const t = text.toLowerCase();
  const m = /\b(remind me( to)?|set (a )?reminder( to| for)?|add (a )?reminder( to| for)?|reminder to|don'?t let me forget to)\s+(.{3,120})/i.exec(text);
  if (!m) return { match: false, label: "", kind: "general" };
  const label = m[m.length - 1].trim().replace(/[.?!]+$/, "");
  let kind = "general";
  if (/\b(pill|med|ibuprofen|paracetamol|tablet|dose|antibiotic)\b/i.test(label)) kind = "medication";
  else if (/\b(stretch|exercise|walk|squat|workout|physio|set|reps)\b/i.test(label)) kind = "exercise";
  return { match: true, label, kind };
}

function Chat() {
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const { context } = Route.useSearch();
  const messages = useStore((s) => s.chatMessages);
  const draft = useStore((s) => s.chatDraft);
  const [input, setInputLocal] = useState(draft);
  const setInput = (v: string) => { setInputLocal(v); setChatDraft(v); };
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  const ingest = useServerFn(ingestCase);
  const activate = useServerFn(activatePlan);
  const chat = useServerFn(chatTurn);
  const checkin = useServerFn(recordCheckin);
  const fetchDraft = useServerFn(getDraftPlan);
  const startPrep = useServerFn(startAppointmentPrep);
  const addReminder = useServerFn(addChatReminder);

  useEffect(() => {
    if (!context) return;
    const live = getState();
    const n = live.notifications.find((x) => x.id === context);
    if (!n) return;
    if (live.chatMessages.some((m) => m.id === `n-ctx-${context}`)) {
      navigate({ to: "/chat", search: {}, replace: true });
      return;
    }
    appendChatMessage({
      id: `n-ctx-${context}`,
      role: "mendly",
      text: n.chatContext,
    });
    navigate({ to: "/chat", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    appendChatMessage({ role: "user", text: trimmed });
    setInput("");
    const typingId = appendChatMessage({ role: "mendly", typing: true }).id;

    try {
      const reminderIntent = asksForReminder(trimmed);
      if (reminderIntent.match) {
        try {
          const r = await addReminder({
            data: { label: reminderIntent.label, kind: reminderIntent.kind, freeText: trimmed },
          });
          const when = new Date(r.dueAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
          replaceChatMessage(typingId, {
            typing: false,
            text: `Got it — I'll remind you to ${reminderIntent.label} at ${when}${r.recurrence !== "once" ? ` and on repeat after that` : ""}.`,
          });
          await qc.invalidateQueries({ queryKey: ["my-plan"] });
        } catch (e) {
          replaceChatMessage(typingId, {
            typing: false,
            text: `I couldn't save that reminder: ${(e as Error).message}`,
          });
        }
        return;
      }

      const apptIntent = asksForAppointmentPrep(trimmed);
      if (apptIntent.match) {
        const result = await startPrep({ data: { label: apptIntent.label, scheduledFor: null } });
        replaceChatMessage(typingId, {
          typing: false,
          text:
            result.items.length > 0
              ? `Here's what I'd raise at your ${apptIntent.label.toLowerCase()}. Tick what you've covered, add anything I missed.`
              : "I couldn't find enough in your recent notes to suggest things yet — add the first one and I'll keep track.",
          card: {
            kind: "discussion-list",
            appointmentId: result.appointmentId,
            label: result.label,
            scheduledFor: result.scheduledFor,
          },
        });
        return;
      }

      if (asksForPlanFromVisit(trimmed)) {
        const draft = await fetchDraft();
        if (draft.plan) {
          const proposed = livePlanToProposed({
            id: draft.plan.id,
            caseId: draft.plan.caseId,
            title: draft.plan.title,
            restrictions: draft.plan.restrictions,
            medications: draft.plan.medications,
            exercises: draft.plan.exercises,
            notes: draft.plan.notes,
            safety: { pain_max: 7, red_flags: [] },
            isActive: false,
            updatedAt: new Date().toISOString(),
          });
          replaceChatMessage(typingId, {
            typing: false,
            text:
              "Based on what your doctor said, here's the plan I'd suggest. Have a look and confirm if it lines up.",
            card: { kind: "proposed-plan", plan: proposed, status: "open" },
          });
          planIdByMessage.set(typingId, draft.plan.id);
          return;
        }
        // No draft → fall through to normal chat reply.
      }

      if (looksLikeIngestion(trimmed)) {
        const result = await ingest({ data: { text: trimmed } });
        replaceChatMessage(typingId, {
          typing: false,
          text: result.assistantMessage || "I've drafted a plan from what you told me — take a look.",
          card: {
            kind: "proposed-plan",
            plan: livePlanToProposed(result.plan),
            status: "open",
          },
        });
        planIdByMessage.set(typingId, result.planId);
      } else {
        const intent = classifyIntent(trimmed);
        // Safety-first: red-flag → calm safety pause, no normal model call.
        if (intent.redFlag) {
          await checkin({
            data: {
              kind: intent.kind ?? "general",
              note: trimmed,
              pain_level: intent.painLevel ?? undefined,
            },
          });
          replaceChatMessage(typingId, {
            typing: false,
            text:
              "Let's pause for a second. What you're describing is outside the safe range we set — I think it's worth checking with your clinician before you do more. Want me to put a reminder to message them?",
          });
        } else {
          // Fire the model + (optionally) check-in in parallel.
          const checkinPromise =
            intent.kind && intent.kind !== "general"
              ? checkin({
                  data: {
                    kind: intent.kind,
                    note: trimmed,
                    pain_level: intent.painLevel ?? undefined,
                  },
                }).catch((e) => {
                  console.warn("[checkin] failed:", (e as Error).message);
                  return null;
                })
              : Promise.resolve(null);
          const result = await chat({ data: { prompt: trimmed } });
          await checkinPromise;
          replaceChatMessage(typingId, {
            typing: false,
            text: result.reply,
          });
          if (result.trackedPlanId) {
            await qc.invalidateQueries({ queryKey: ["my-plan"] });
            appendChatMessage({
              role: "mendly",
              text: "Added this plan to your recovery tracker — open My Recovery to see it.",
            });
          }
          if (intent.kind && intent.kind !== "general") {
            // Tiny inline "noted" chip — appended as a separate Mendly bubble.
            appendChatMessage({
              role: "mendly",
              text: `Noted: ${intent.kind === "medication" ? "medication taken" : "how that felt"}.`,
            });
          }
        }
      }
    } catch (e) {
      replaceChatMessage(typingId, {
        typing: false,
        text: `Something went wrong: ${(e as Error).message}`,
      });
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  async function handleConfirmPlan(messageId: string) {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg?.card || msg.card.kind !== "proposed-plan") return;
    const planId = planIdByMessage.get(messageId);
    if (!planId) {
      appendChatMessage({ role: "mendly", text: "I lost track of that plan — could you say it again?" });
      return;
    }
    try {
      await activate({ data: { planId } });
      confirmPlan(msg.card.plan, "our chat");
      replaceChatMessage(messageId, { card: { ...msg.card, status: "confirmed" } });
      appendChatMessage({
        role: "mendly",
        text: "This is now what I'll track for you on My Recovery.",
      });
      await qc.invalidateQueries({ queryKey: ["my-plan"] });
    } catch (e) {
      appendChatMessage({ role: "mendly", text: `Couldn't activate the plan: ${(e as Error).message}` });
    }
  }

  return (
    <div className="-mx-5 -mt-6 flex h-[calc(100vh-9rem)] flex-col">
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-5 pb-3 pt-4">
        {messages.map((m) => (
          <MessageRow
            key={m.id}
            message={m}
            onConfirmPlan={() => handleConfirmPlan(m.id)}
          />
        ))}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(input); }}
        className="flex items-center gap-2 border-t border-border/60 bg-paper px-5 py-3"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Talk to Mendly…"
          className="h-12 flex-1 rounded-full bg-card px-4 text-sm text-pine ring-1 ring-border focus:outline-none focus:ring-clay"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={sending || !input.trim()}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-clay text-white shadow-[var(--shadow-soft)] active:scale-95 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden />
        </button>
      </form>
    </div>
  );
}

// Per-message stash mapping a Mendly message id -> real backend planId.
// Plain Map is fine because it survives re-renders inside the module scope and
// the message ids are unique within the session.
const planIdByMessage = new Map<string, string>();

function MessageRow({
  message,
  onConfirmPlan,
}: {
  message: ChatMessage;
  onConfirmPlan: () => void;
}) {
  const reduced = useReducedMotion();
  const isUser = message.role === "user";
  const card = message.card;
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`flex flex-col gap-2 ${isUser ? "items-end" : "items-start"}`}
    >
      {message.text && (
        <div
          className={`max-w-[85%] rounded-2xl px-4 py-3 ${
            isUser
              ? "rounded-tr-md bg-pine text-oat"
              : "rounded-tl-md bg-card text-pine ring-1 ring-border/60"
          }`}
        >
          <p className={`text-[15px] leading-snug ${isUser ? "font-sans" : "font-companion"}`}>
            {message.text}
          </p>
        </div>
      )}

      {message.typing && <TypingDots />}

      {card?.kind === "proposed-plan" && (
        <ProposedPlanCard
          plan={card.plan}
          status={card.status}
          onConfirm={onConfirmPlan}
        />
      )}

      {card?.kind === "discussion-list" && (
        <DiscussionListCard
          appointmentId={card.appointmentId}
          label={card.label}
          scheduledFor={card.scheduledFor}
        />
      )}
    </motion.div>
  );
}

function TypingDots() {
  return (
    <div className="rounded-2xl rounded-tl-md bg-card px-4 py-3 ring-1 ring-border/60">
      <div className="flex items-center gap-1">
        {[0, 150, 300].map((d) => (
          <span
            key={d}
            className="h-2 w-2 animate-bounce rounded-full bg-pine/40"
            style={{ animationDelay: `${d}ms`, animationDuration: "900ms" }}
          />
        ))}
      </div>
    </div>
  );
}
