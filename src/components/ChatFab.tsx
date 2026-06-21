import { Link, useRouterState } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { useStore } from "@/lib/store";

/**
 * Persistent quick-launch FAB. Routes to /chat (the primary chat surface);
 * hidden when already on /chat to avoid duplicating the destination.
 */
export function ChatFab() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const unread = useStore((s) => s.notifications.filter((n) => !n.read).length);
  if (pathname.startsWith("/chat")) return null;

  return (
    <Link
      to="/chat"
      aria-label="Open chat with Mendly"
      className="fixed bottom-24 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-pine text-oat shadow-[var(--shadow-lift)] transition active:scale-95 sm:bottom-8"
    >
      <MessageCircle className="h-6 w-6" aria-hidden />
      {unread > 0 && (
        <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-clay px-1 text-[10px] font-semibold text-white ring-2 ring-pine">
          {unread}
        </span>
      )}
    </Link>
  );
}
