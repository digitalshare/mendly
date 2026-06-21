// Sign-out helper — performs the canonical 4-step teardown.
// Sign-in is no longer handled here; see src/routes/auth.tsx for real Supabase auth.

import { supabase } from "@/integrations/supabase/client";

export async function signOut() {
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.error("[auth] signOut error:", e);
  }
  // Listeners on `onAuthStateChange` will react; the auth gate redirects.
}

// Retained for backward-compat with components that imported the old shape.
export type Session = { userId: string; email: string; name: string };
