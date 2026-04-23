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

interface IncomingEvent {
  video_id: string;
  started_at: string;
  watched_seconds: number;
  completed: boolean;
}

export const Route = createFileRoute("/api/public/events")({
  server: {
    handlers: {
      OPTIONS: async () => json({}, 204),
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.replace(/^Bearer\s+/i, "").trim();
        if (!token) return json({ error: "unauthorized" }, 401);

        const { data: tablet } = await supabaseAdmin
          .from("tablets")
          .select("id")
          .eq("token", token)
          .maybeSingle();
        if (!tablet) return json({ error: "tablet not found" }, 404);

        let body: any;
        try { body = await request.json(); } catch { return json({ error: "invalid json" }, 400); }
        const events: IncomingEvent[] = Array.isArray(body?.events) ? body.events : [];
        if (events.length === 0) return json({ ok: true, inserted: 0 });
        if (events.length > 500) return json({ error: "too many events" }, 400);

        const rows = events
          .filter((e) => e && typeof e.video_id === "string" && typeof e.started_at === "string")
          .map((e) => ({
            tablet_id: tablet.id,
            video_id: e.video_id,
            started_at: e.started_at,
            watched_seconds: Math.max(0, Number(e.watched_seconds) || 0),
            completed: !!e.completed,
          }));

        const { error } = await supabaseAdmin.from("playback_events").insert(rows);
        if (error) return json({ error: error.message }, 500);

        await supabaseAdmin
          .from("tablets")
          .update({ last_seen_at: new Date().toISOString() })
          .eq("id", tablet.id);

        return json({ ok: true, inserted: rows.length });
      },
    },
  },
});
