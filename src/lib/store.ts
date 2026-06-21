// Mendly in-memory store. Empty by default — filled by real user activity.

import { useSyncExternalStore } from "react";
import type {
  DoctorVisit,
  MedicalRecord,
  Notification,
  Preferences,
  ProposedPlan,
  RegimenAnchor,
} from "./mockData";

export type ChatRole = "user" | "mendly";

export type ChatCard =
  | { kind: "proposed-plan"; plan: ProposedPlan; recordId?: string; visitId?: string; status: "open" | "confirmed" }
  | { kind: "extracted-record"; recordId: string }
  | { kind: "visit-pointer"; visitId: string }
  | { kind: "discussion-list"; appointmentId: string; label?: string; scheduledFor?: string | null };

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text?: string;
  card?: ChatCard;
  quickActions?: ChatQuickAction[];
  createdAt: string;
  typing?: boolean;
};

export type ChatQuickAction = "upload-record" | "log-visit" | "explain-today" | "new-injury";

export type StoreState = {
  regimen: RegimenAnchor | null;
  records: MedicalRecord[];
  visits: DoctorVisit[];
  notifications: Notification[];
  chatMessages: ChatMessage[];
  chatDraft: string;
  preferences: Preferences;
};

const state: StoreState = {
  regimen: null,
  records: [],
  visits: [],
  notifications: [],
  preferences: {
    emailEnabled: true,
    reminderFrequency: "daily",
  },
  chatMessages: [],
  chatDraft: "",
};

const listeners = new Set<() => void>();
function emit() { listeners.forEach((l) => l()); }
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
function getSnapshot() { return state; }
function getServerSnapshot() { return state; }

// ---------- mutators ----------

let idCounter = 1;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${idCounter++}`;

export function appendChatMessage(msg: Omit<ChatMessage, "id" | "createdAt"> & Partial<Pick<ChatMessage, "id" | "createdAt">>) {
  const full: ChatMessage = {
    id: msg.id ?? nextId("m"),
    createdAt: msg.createdAt ?? new Date().toISOString(),
    ...msg,
  };
  state.chatMessages = [...state.chatMessages, full];
  emit();
  return full;
}

export function replaceChatMessage(id: string, patch: Partial<ChatMessage>) {
  state.chatMessages = state.chatMessages.map((m) => (m.id === id ? { ...m, ...patch } : m));
  emit();
}

export function setChatDraft(text: string) {
  state.chatDraft = text;
  emit();
}

export function addRecord(record: MedicalRecord) {
  state.records = [record, ...state.records];
  emit();
}

export function addVisit(visit: DoctorVisit) {
  state.visits = [visit, ...state.visits];
  emit();
}

export function addNotification(n: Omit<Notification, "id" | "timestamp" | "read"> & Partial<Pick<Notification, "id" | "timestamp" | "read">>) {
  const full: Notification = {
    id: n.id ?? nextId("n"),
    timestamp: n.timestamp ?? new Date().toISOString(),
    read: n.read ?? false,
    ...n,
  };
  state.notifications = [full, ...state.notifications];
  emit();
  return full;
}

export function markNotificationRead(id: string) {
  state.notifications = state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
  emit();
}

export function markAllNotificationsRead() {
  state.notifications = state.notifications.map((n) => ({ ...n, read: true }));
  emit();
}

export function confirmPlan(plan: ProposedPlan, source: string) {
  const prev = state.regimen;
  state.regimen = {
    injury: plan.injury,
    phase: plan.phase,
    recoveryWeek: plan.weekOf.current,
    totalWeeks: plan.weekOf.total,
    activeExercises: plan.exercises.map((e, i) => ({
      id: `pl-${i}-${e.name.toLowerCase().replace(/\s+/g, "-")}`,
      name: e.name,
      cadence: i < 2 ? "daily" : "3× / week",
      target: `${e.sets} × ${e.reps}${e.load ? ` · ${e.load}` : ""}`,
      doneToday: false,
    })),
    restrictions: plan.restrictions,
    thingsToWatch: plan.thingsToWatch,
    adherencePct: prev?.adherencePct ?? 0,
    lastUpdatedBy: source,
    lastUpdatedAt: new Date().toISOString(),
  };
  emit();
}

export function toggleRegimenItemDone(id: string) {
  if (!state.regimen) return;
  state.regimen = {
    ...state.regimen,
    activeExercises: state.regimen.activeExercises.map((e) =>
      e.id === id ? { ...e, doneToday: !e.doneToday } : e
    ),
  };
  emit();
}

export function setPreferences(patch: Partial<Preferences>) {
  state.preferences = { ...state.preferences, ...patch };
  emit();
}

// ---------- selectors / hooks ----------

export function useStore<T>(selector: (s: StoreState) => T): T {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return selector(snap);
}

export function getState(): StoreState {
  return state;
}

export function unreadCount(): number {
  return state.notifications.filter((n) => !n.read).length;
}
