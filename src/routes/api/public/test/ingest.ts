import { createFileRoute } from "@tanstack/react-router";
import { testRoutesEnabled, disabledResponse } from "@/lib/test-routes-gate.server";

export const Route = createFileRoute("/api/public/test/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!testRoutesEnabled()) return disabledResponse();
        try {
          const body = (await request.json()) as {
            user_id?: string;
            text?: string;
            email?: string;
          };
          if (!body?.text || typeof body.text !== "string") {
            return Response.json(
              { ok: false, error: "Missing 'text' field." },
              { status: 400 },
            );
          }
          const userId = body.user_id || "test-user";
          const { runIngestAgent } = await import("@/lib/agent.server");
          const result = await runIngestAgent({
            userId,
            text: body.text,
            recipientEmail: body.email,
          });

          // Read back plan + items so the test response is verifiable.
          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );
          const [{ data: plan }, { data: items }] = await Promise.all([
            supabaseAdmin.from("plans").select("*").eq("id", result.planId).single(),
            supabaseAdmin
              .from("scheduled_items")
              .select("*")
              .eq("plan_id", result.planId)
              .order("due_at", { ascending: true }),
          ]);

          return Response.json({
            ok: true,
            user_id: userId,
            case_id: result.caseId,
            plan,
            scheduled_items: items ?? [],
            tool_calls: result.toolCalls,
            assistant_message: result.assistantMessage,
          });
        } catch (e) {
          console.error("[/api/public/test/ingest] error", e);
          return Response.json(
            { ok: false, error: (e as Error).message },
            { status: 500 },
          );
        }
      },
    },
  },
});
