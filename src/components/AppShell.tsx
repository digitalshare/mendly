import type { ReactNode } from "react";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  BookHeart,
  CalendarDays,
  FileUp,
  LineChart,
  LogOut,
  MessageCircle,
  Settings as SettingsIcon,
  Stethoscope,
} from "lucide-react";
import { signOut } from "@/lib/auth";
import { useSession } from "@/hooks/useSession";
import { NotificationBell } from "@/components/NotificationBell";

type Props = { children: ReactNode };

const tabs = [
  { to: "/today",       label: "Today",    icon: CalendarDays },
  { to: "/chat",        label: "Chat",     icon: MessageCircle },
  { to: "/my-recovery", label: "Recovery", icon: Activity },
  { to: "/memory",      label: "Memory",   icon: BookHeart },
] as const;

export function AppShell({ children }: Props) {
  const { session } = useSession();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const initial = session?.name?.[0]?.toUpperCase() ?? "S";
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-md items-center justify-between px-5 pt-5">
        <Link to="/today" className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-2xl bg-pine text-oat shadow-[var(--shadow-soft)]">
            <span className="font-companion text-base">M</span>
          </span>
          <span className="font-companion text-lg text-pine">Mendly</span>
        </Link>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={`Signed in as ${session?.name}. Open account menu`}
              aria-expanded={menuOpen}
              className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-clay/15 ring-1 ring-clay/30 transition active:scale-95"
            >
              {session?.avatarUrl ? (
                <img src={session.avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <span className="font-companion text-base text-clay">{initial}</span>
              )}
            </button>

            <AnimatePresence>
              {menuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    onClick={() => setMenuOpen(false)}
                    className="fixed inset-0 z-30 cursor-default"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-12 z-40 w-56 overflow-hidden rounded-2xl bg-card shadow-[var(--shadow-lift)] ring-1 ring-border/60"
                  >
                    <div className="px-4 py-3">
                      <p className="text-sm font-medium text-pine">{session?.name}</p>
                      <p className="truncate text-xs text-pine/55">{session?.email}</p>
                    </div>
                    <MenuItem icon={<FileUp className="h-4 w-4" />} label="Records"
                              onClick={() => { setMenuOpen(false); navigate({ to: "/records" }); }} />
                    <MenuItem icon={<Stethoscope className="h-4 w-4" />} label="Doctor visits"
                              onClick={() => { setMenuOpen(false); navigate({ to: "/visits" }); }} />
                    <MenuItem icon={<LineChart className="h-4 w-4" />} label="Progress"
                              onClick={() => { setMenuOpen(false); navigate({ to: "/progress" }); }} />
                    <MenuItem icon={<SettingsIcon className="h-4 w-4" />} label="Settings"
                              onClick={() => { setMenuOpen(false); navigate({ to: "/settings" }); }} />
                    <div className="border-t border-border/60" />
                    <MenuItem icon={<LogOut className="h-4 w-4" />} label="Log out"
                              onClick={async () => {
                                setMenuOpen(false);
                                await signOut();
                                navigate({ to: "/auth", replace: true });
                              }} />
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-md px-5 pb-32 pt-6">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/80">
        <ul className="mx-auto flex max-w-md items-stretch justify-around px-2 py-2">
          {tabs.map((tab) => {
            const active = pathname === tab.to || (tab.to === "/chat" && pathname.startsWith("/chat"));
            const Icon = tab.icon;
            return (
              <li key={tab.to} className="flex-1">
                <Link
                  to={tab.to}
                  className="flex h-12 min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] transition"
                  style={{ color: active ? "var(--pine)" : "rgb(31 58 52 / 0.5)" }}
                >
                  <Icon className="h-5 w-5" aria-hidden strokeWidth={active ? 2.4 : 1.8} />
                  <span className={active ? "font-semibold" : "font-medium"}>{tab.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function MenuItem({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-pine transition hover:bg-oat"
    >
      <span className="text-clay">{icon}</span>
      {label}
    </button>
  );
}
