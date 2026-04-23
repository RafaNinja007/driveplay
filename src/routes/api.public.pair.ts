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

          const { data: pc } = await supabaseAdmin
            .from("pairing_codes")
            .select("*")
            .eq("code", code)
            .is("used_at", null)
            .gt("expires_at", new Date().toISOString())
            .maybeSingle();

          if (!pc) return json({ error: "Código inválido ou expirado" }, 404);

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

          return json({ tablet_id: tablet.id, token: tablet.token, name: tablet.name });
        } catch (e: any) {
          return json({ error: e.message ?? "bad request" }, 400);
        }
      },
    },
  },
});
