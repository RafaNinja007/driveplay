import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Video, Tablet, Users, PlayCircle } from "lucide-react";

export const Route = createFileRoute("/admin/")({
  component: Overview,
});

function Overview() {
  const [stats, setStats] = useState({ videos: 0, tablets: 0, groups: 0, plays: 0, online: 0 });

  useEffect(() => {
    (async () => {
      const [videos, tablets, groups, plays] = await Promise.all([
        supabase.from("videos").select("*", { count: "exact", head: true }).eq("active", true),
        supabase.from("tablets").select("last_seen_at"),
        supabase.from("groups").select("*", { count: "exact", head: true }),
        supabase.from("playback_events").select("*", { count: "exact", head: true }),
      ]);
      const onlineCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const online = (tablets.data ?? []).filter((t) => t.last_seen_at && t.last_seen_at > onlineCutoff).length;
      setStats({
        videos: videos.count ?? 0,
        tablets: tablets.data?.length ?? 0,
        groups: groups.count ?? 0,
        plays: plays.count ?? 0,
        online,
      });
    })();
  }, []);

  return (
    <div>
      <h1 className="text-3xl font-bold text-foreground">Visão geral</h1>
      <p className="mt-1 text-muted-foreground">Resumo do sistema.</p>

      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Stat icon={<Video className="h-5 w-5" />} label="Vídeos ativos" value={stats.videos} />
        <Stat icon={<Tablet className="h-5 w-5" />} label="Tablets online" value={`${stats.online} / ${stats.tablets}`} />
        <Stat icon={<Users className="h-5 w-5" />} label="Grupos" value={stats.groups} />
        <Stat icon={<PlayCircle className="h-5 w-5" />} label="Plays totais" value={stats.plays} />
      </div>

      <div className="mt-10 rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
        Estatísticas detalhadas (gráficos, ranking, exportação CSV) chegam na Fase 3.
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <div className="text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold text-foreground">{value}</div>
      </CardContent>
    </Card>
  );
}
