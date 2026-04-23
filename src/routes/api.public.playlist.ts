import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });

async function getTablet(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data } = await supabaseAdmin.from("tablets").select("*").eq("token", token).maybeSingle();
  return data;
}

export const Route = createFileRoute("/api/public/playlist")({
  server: {
    handlers: {
      OPTIONS: async () => json({}, 204),
      GET: async ({ request }) => {
        const tablet = await getTablet(request);
        if (!tablet) return json({ error: "unauthorized" }, 401);
        if (!tablet.group_id) return json({ tablet: { id: tablet.id, name: tablet.name }, videos: [] });

        const { data: gv } = await supabaseAdmin
          .from("group_videos")
          .select("position, videos(id, title, url, duration_seconds, hash, active)")
          .eq("group_id", tablet.group_id)
          .order("position");

        const videos = (gv ?? [])
          .filter((row: any) => row.videos && row.videos.active)
          .map((row: any, i: number) => ({
            id: row.videos.id,
            title: row.videos.title,
            url: row.videos.url,
            duration: row.videos.duration_seconds,
            hash: row.videos.hash,
            position: i,
          }));

        return json({
          tablet: { id: tablet.id, name: tablet.name, group_id: tablet.group_id },
          videos,
        });
      },
    },
  },
});
