import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, Mail, X } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  listNotifications,
  markAllRead,
  markNotificationRead,
  type LiveNotification,
} from "@/lib/notifications.functions";

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const list = useServerFn(listNotifications);
  const markOne = useServerFn(markNotificationRead);
  const markAll = useServerFn(markAllRead);

  const { data: notifications = [] } = useQuery<LiveNotification[]>({
    queryKey: ["notifications"],
    queryFn: () => list(),
    refetchInterval: open ? 5_000 : 30_000,
    staleTime: 5_000,
  });

  const unread = notifications.filter((n) => !n.read).length;

  async function openWith(n: LiveNotification) {
    await markOne({ data: { id: n.id } });
    qc.invalidateQueries({ queryKey: ["notifications"] });
    setOpen(false);
    navigate({ to: "/chat", search: { context: n.id } });
  }

  async function handleMarkAll() {
    await markAll();
    qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        className="relative grid h-9 w-9 place-items-center rounded-full text-pine/70 hover:bg-card hover:text-pine"
      >
        <Bell className="h-4 w-4" aria-hidden />
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-clay px-1 text-[10px] font-semibold text-white ring-2 ring-paper">
            {unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-pine/30 backdrop-blur-[2px]"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-label="Notifications"
              className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85vh] max-w-md flex-col rounded-t-3xl bg-card shadow-[var(--shadow-lift)] ring-1 ring-border/60 sm:bottom-6 sm:right-6 sm:left-auto sm:mx-0 sm:max-w-sm sm:rounded-3xl"
              initial={reduced ? { opacity: 0 } : { y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { y: 60, opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              <header className="flex items-center justify-between px-5 pb-2 pt-4">
                <div>
                  <p className="font-companion text-lg text-pine">What I'm tracking for you</p>
                  <p className="text-xs text-pine/55">Tap any item to talk it through.</p>
                </div>
                <button
                  type="button"
                  aria-label="Close notifications"
                  onClick={() => setOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-full text-pine/60 hover:bg-oat"
                >
                  <X className="h-4 w-4" />
                </button>
              </header>

              <div className="flex items-center justify-between px-5 pb-2">
                <Link
                  to="/email-preview"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-pine/60 underline-offset-4 hover:text-pine hover:underline"
                >
                  <Mail className="h-3 w-3" /> See email version
                </Link>
                {unread > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAll}
                    className="inline-flex items-center gap-1 text-xs font-medium text-pine/60 hover:text-pine"
                  >
                    <Check className="h-3 w-3" /> Mark all read
                  </button>
                )}
              </div>

              <ul className="flex-1 overflow-y-auto px-3 pb-3">
                {notifications.length === 0 && (
                  <li className="p-6 text-center text-sm text-pine/55">All caught up.</li>
                )}
                {notifications.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openWith(n)}
                      className="group flex w-full gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-oat"
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          n.read ? "bg-transparent ring-1 ring-border" : "bg-clay"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className={`truncate text-sm ${n.read ? "text-pine/75" : "font-semibold text-pine"}`}>
                            {n.title}
                          </p>
                          <span className="shrink-0 text-[11px] text-pine/45">{relativeTime(n.createdAt)}</span>
                        </div>
                        {n.body && (
                          <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-pine/65">{n.body}</p>
                        )}
                        <p className="mt-1 text-[11px] uppercase tracking-wider text-clay/80">
                          {n.kind === "safety_alert" ? "Safety alert"
                            : n.kind === "visit_pointer" || n.kind === "visit-pointer" ? "From a visit"
                            : n.kind === "plan_updated" || n.kind === "plan-update" ? "Plan update"
                            : n.kind === "reminder" ? "Reminder"
                            : "Update"}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
