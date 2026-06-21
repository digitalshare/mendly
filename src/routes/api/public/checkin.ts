import { createFileRoute } from "@tanstack/react-router";
import { testRoutesEnabled, disabledResponse } from "@/lib/test-routes-gate.server";

// User reports how they're feeling against an active plan.
// Logs the check-in as an event and stores a memory in HydraDB so future
// agent turns can retrieve it as context.
export const Route = createFileRoute("/api/public/checkin")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!testRoutesEnabled()) return disabledResponse();
        try {
          const body = (await request.json()) as {
            user_id?: string;
            case_id?: string | null;
            pain_level?: number | null;
            note?: string;
          };
          if (!body?.user_id) {
            return Response.json(
              { ok: false, error: "Missing 'user_id'." },
              { status: 400 },
            );
          }
          if (!body.note && body.pain_level == null) {
            return Response.json(
              { ok: false, error: "Provide 'note' or 'pain_level'." },
              { status: 400 },
            );
          }

          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );
          const { ingestMemory } = await import("@/lib/hydra.server");

          const payload = {
            pain_level: body.pain_level ?? null,
            note: body.note ?? null,
            at: new Date().toISOString(),
          };

          const { data: ev, error } = await supabaseAdmin
            .from("events")
            .insert({
              user_id: body.user_id,
              case_id: body.case_id ?? null,
              kind: "checkin",
              payload,
            })
            .select("id, created_at")
            .single();
          if (error) throw error;

          const memText = `Check-in ${payload.at}: pain=${payload.pain_level ?? "n/a"}; note=${payload.note ?? ""}`;
          await ingestMemory({
            userId: body.user_id,
            id: `checkin-${ev!.id}`,
            text: memText,
          });

          return Response.json({ ok: true, checkin: ev });
        } catch (e) {
          console.error("[/api/public/checkin]", e);
          return Response.json(
            { ok: false, error: (e as Error).message },
            { status: 500 },
          );
        }
      },
    },
  },
});
