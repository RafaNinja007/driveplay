import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });

export const Route = createFileRoute("/api/public/heartbeat")({
  server: {
    handlers: {
      OPTIONS: async () => json({}, 204),
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.replace(/^Bearer\s+/i, "").trim();
        if (!token) return json({ error: "unauthorized" }, 401);

        let body: any = {};
        try { body = await request.json(); } catch { /* empty body ok */ }

        const update: {
          last_seen_at: string;
          battery_level?: number;
          cache_progress?: number;
          app_version?: string;
        } = { last_seen_at: new Date().toISOString() };
        if (typeof body.battery === "number") update.battery_level = Math.max(0, Math.min(100, Math.round(body.battery)));
        if (typeof body.cache_progress === "number") update.cache_progress = Math.max(0, Math.min(100, Math.round(body.cache_progress)));
        if (typeof body.app_version === "string") update.app_version = body.app_version.slice(0, 32);

        const { data, error } = await supabaseAdmin
          .from("tablets")
          .update(update)
          .eq("token", token)
          .select("id")
          .maybeSingle();

        if (error) return json({ error: error.message }, 500);
        if (!data) return json({ error: "tablet not found" }, 404);

        const { data: settings } = await supabaseAdmin.from("app_settings").select("*").eq("id", 1).single();
        return json({
          ok: true,
          sync_interval: settings?.sync_interval_seconds ?? 60,
          heartbeat_interval: settings?.heartbeat_interval_seconds ?? 30,
          kiosk_password: settings?.kiosk_password ?? "1234",
        });
      },
    },
  },
});
