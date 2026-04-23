import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });

export const Route = createFileRoute("/api/public/pair")({
  server: {
    handlers: {
      OPTIONS: async () => json({}, 204),
      POST: async ({ request }) => {
        try {
          const { code } = await request.json();
          if (!code || typeof code !== "string") return json({ error: "code required" }, 400);

          // Look up the pairing code (allow reuse — do not filter by used_at)
          const { data: pc } = await supabaseAdmin
            .from("pairing_codes")
            .select("*")
            .eq("code", code)
            .maybeSingle();

          if (!pc) return json({ error: "Código inválido" }, 404);

          // If already paired with a tablet, just return that tablet (reconnect)
          if (pc.tablet_id) {
            const { data: existing } = await supabaseAdmin
              .from("tablets")
              .select("*")
              .eq("id", pc.tablet_id)
              .maybeSingle();
            if (existing) {
              return json({
                tablet_id: existing.id,
                token: existing.token,
                name: existing.name,
                code: pc.code,
              });
            }
          }

          // First-time pairing — code must not be expired
          if (new Date(pc.expires_at) < new Date()) {
            return json({ error: "Código expirado" }, 404);
          }

          const { data: tablet, error: tErr } = await supabaseAdmin
            .from("tablets")
            .insert({ name: pc.tablet_name, group_id: pc.group_id })
            .select()
            .single();
          if (tErr || !tablet) return json({ error: tErr?.message ?? "fail" }, 500);

          await supabaseAdmin
            .from("pairing_codes")
            .update({ used_at: new Date().toISOString(), tablet_id: tablet.id })
            .eq("id", pc.id);

          return json({
            tablet_id: tablet.id,
            token: tablet.token,
            name: tablet.name,
            code: pc.code,
          });
        } catch (e: any) {
          return json({ error: e.message ?? "bad request" }, 400);
        }
      },
    },
  },
});
