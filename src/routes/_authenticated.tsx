// Integration-managed protected layout: redirects unauthenticated users to /auth.
// ssr: false because Supabase stores the session in localStorage which the
// server cannot read; gating server-side would loop on hard refresh.

import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { ChatFab } from "@/components/ChatFab";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return (
    <AppShell>
      <Outlet />
      <ChatFab />
    </AppShell>
  );
}
