import { createFileRoute } from "@tanstack/react-router";
import { testRoutesEnabled, disabledResponse } from "@/lib/test-routes-gate.server";
import { chatWithMemory } from "@/lib/nebius-chat.server";

export const Route = createFileRoute("/api/public/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!testRoutesEnabled()) return disabledResponse();
        try {
          const body = (await request.json()) as {
            user_id?: string;
            prompt?: string;
          };
          if (!body.user_id || !body.prompt) {
            return Response.json(
              { ok: false, error: "user_id and prompt required" },
              { status: 400 },
            );
          }
          const out = await chatWithMemory({
            userId: body.user_id,
            prompt: body.prompt,
          });
          return Response.json({ ok: true, ...out });
        } catch (e) {
          const msg = (e as Error).message;
          console.error("[api/public/chat]", msg);
          return Response.json({ ok: false, error: msg }, { status: 500 });
        }
      },
    },
  },
});
