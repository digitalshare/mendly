import { createFileRoute } from "@tanstack/react-router";
import { testRoutesEnabled, disabledResponse } from "@/lib/test-routes-gate.server";

// Returns the active plan(s) + upcoming reminders for a user.
export const Route = createFileRoute("/api/public/plan/$userId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!testRoutesEnabled()) return disabledResponse();
        try {
          const userId = params.userId;
          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );

          const { data: cases } = await supabaseAdmin
            .from("cases")
            .select("*")
            .eq("user_id", userId)
            .order("created_at", { ascending: false });

          const { data: plans } = await supabaseAdmin
            .from("plans")
            .select("*")
            .eq("user_id", userId)
            .eq("is_active", true)
            .order("created_at", { ascending: false });

          const { data: upcoming } = await supabaseAdmin
            .from("scheduled_items")
            .select("*")
            .eq("user_id", userId)
            .eq("active", true)
            .order("due_at", { ascending: true })
            .limit(50);

          return Response.json({
            ok: true,
            user_id: userId,
            cases: cases ?? [],
            active_plans: plans ?? [],
            upcoming_reminders: upcoming ?? [],
          });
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
