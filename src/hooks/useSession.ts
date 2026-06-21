import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type Session = {
  userId: string;
  email: string;
  name: string;
  avatarUrl?: string;
};

function fromSupabaseUser(user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> } | null | undefined): Session | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
  const email = user.email ?? "";
  const name =
    meta.display_name ||
    meta.full_name ||
    meta.name ||
    (email ? email.split("@")[0] : "Friend");
  const avatarUrl = meta.avatar_url || meta.picture;
  return { userId: user.id, email, name, avatarUrl };
}

export function useSession(): { session: Session | null; ready: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(fromSupabaseUser(data.session?.user));
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(fromSupabaseUser(s?.user));
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { session, ready };
}
