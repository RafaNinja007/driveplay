import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import jsPDF from "jspdf";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Video,
  Tablet,
  Users,
  PlayCircle,
  Clock,
  CheckCircle2,
  Download,
  TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { format, subDays, startOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";

export const Route = createFileRoute("/admin/")({
  component: Overview,
});

interface PlaybackEvent {
  id: string;
  tablet_id: string;
  video_id: string;
  started_at: string;
  watched_seconds: number;
  completed: boolean;
  created_at: string;
}

interface VideoRow { id: string; title: string; duration_seconds: number | null; }
interface TabletRow { id: string; name: string; group_id: string | null; last_seen_at: string | null; }
interface GroupRow { id: string; name: string; }

type Range = 7 | 30 | 90;

function Overview() {
  const [range, setRange] = useState<Range>(7);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);

  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [tablets, setTablets] = useState<TabletRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [events, setEvents] = useState<PlaybackEvent[]>([]);
  const [totalPlays, setTotalPlays] = useState(0);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const since = subDays(new Date(), range).toISOString();
      const [v, t, g, ev, totalCount] = await Promise.all([
        supabase.from("videos").select("id, title, duration_seconds"),
        supabase.from("tablets").select("id, name, group_id, last_seen_at"),
        supabase.from("groups").select("id, name"),
        supabase
          .from("playback_events")
          .select("id, tablet_id, video_id, started_at, watched_seconds, completed, created_at")
          .gte("created_at", since)
          .order("created_at", { ascending: true })
          .limit(10000),
        supabase.from("playback_events").select("*", { count: "exact", head: true }),
      ]);
      setVideos((v.data ?? []) as VideoRow[]);
      setTablets((t.data ?? []) as TabletRow[]);
      setGroups((g.data ?? []) as GroupRow[]);
      setEvents((ev.data ?? []) as PlaybackEvent[]);
      setTotalPlays(totalCount.count ?? 0);
      setLoading(false);
    })();
  }, [range]);

  const videoMap = useMemo(() => Object.fromEntries(videos.map((v) => [v.id, v])), [videos]);
  const tabletMap = useMemo(() => Object.fromEntries(tablets.map((t) => [t.id, t])), [tablets]);
  const groupMap = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, g])), [groups]);

  // KPIs
  const onlineCutoff = Date.now() - 2 * 60 * 1000;
  const onlineTablets = tablets.filter((t) => t.last_seen_at && new Date(t.last_seen_at).getTime() > onlineCutoff).length;
  const playsInRange = events.length;
  const completedPlays = events.filter((e) => e.completed).length;
  const completionRate = playsInRange > 0 ? Math.round((completedPlays / playsInRange) * 100) : 0;
  const totalWatchedSec = events.reduce((s, e) => s + Number(e.watched_seconds || 0), 0);

  // Plays per day
  const playsPerDay = useMemo(() => {
    const map = new Map<string, { date: string; plays: number; completed: number }>();
    for (let i = range - 1; i >= 0; i--) {
      const d = startOfDay(subDays(new Date(), i));
      const key = format(d, "yyyy-MM-dd");
      map.set(key, { date: format(d, "dd/MM", { locale: ptBR }), plays: 0, completed: 0 });
    }
    for (const e of events) {
      const key = format(startOfDay(new Date(e.created_at)), "yyyy-MM-dd");
      const row = map.get(key);
      if (row) {
        row.plays += 1;
        if (e.completed) row.completed += 1;
      }
    }
    return Array.from(map.values());
  }, [events, range]);

  // Top videos
  const topVideos = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of events) counts.set(e.video_id, (counts.get(e.video_id) ?? 0) + 1);
    return Array.from(counts.entries())
      .map(([id, plays]) => ({ id, plays, title: videoMap[id]?.title ?? "(removido)" }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 10);
  }, [events, videoMap]);

  // Top tablets
  const topTablets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of events) counts.set(e.tablet_id, (counts.get(e.tablet_id) ?? 0) + 1);
    return Array.from(counts.entries())
      .map(([id, plays]) => ({ id, plays, name: tabletMap[id]?.name ?? "(removido)" }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 10);
  }, [events, tabletMap]);

  // Plays by group (via tablet -> group)
  const playsByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of events) {
      const t = tabletMap[e.tablet_id];
      const groupName = (t && t.group_id && groupMap[t.group_id]?.name) || "Sem grupo";
      counts.set(groupName, (counts.get(groupName) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [events, tabletMap, groupMap]);

  const PIE_COLORS = ["hsl(var(--primary))", "#22c55e", "#f59e0b", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6"];

  const exportCsv = () => {
    const header = ["data", "tablet", "grupo", "video", "watched_seconds", "completed"];
    const rows = events.map((e) => {
      const t = tabletMap[e.tablet_id];
      const g = t?.group_id ? groupMap[t.group_id]?.name : "";
      return [
        new Date(e.created_at).toISOString(),
        t?.name ?? e.tablet_id,
        g ?? "",
        videoMap[e.video_id]?.title ?? e.video_id,
        e.watched_seconds,
        e.completed ? "sim" : "não",
      ];
    });
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `estatisticas-${range}d-${format(new Date(), "yyyyMMdd-HHmm")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatHours = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const downloadPdf = async () => {
    const node = reportRef.current;
    if (!node) return;
    setDownloadingPdf(true);
    try {
      const dataUrl = await toPng(node, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        cacheBust: true,
        width: node.scrollWidth,
        height: node.scrollHeight,
      });

      const pdf = new jsPDF("p", "mm", "a4");
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      const img = new Image();
      img.src = dataUrl;
      await new Promise((res) => (img.onload = res));

      const imgWidth = pageWidth;
      const imgHeight = (img.height * imgWidth) / img.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(dataUrl, "PNG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(dataUrl, "PNG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(`estatisticas-${range}d-${format(new Date(), "yyyyMMdd-HHmm")}.pdf`);
      toast.success("PDF gerado com sucesso");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao gerar PDF");
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Estatísticas</h1>
          <p className="mt-1 text-muted-foreground">Resumo de execução de vídeos e atividade dos tablets.</p>
        </div>
        <div className="flex items-center gap-2">
          <Tabs value={String(range)} onValueChange={(v) => setRange(Number(v) as Range)}>
            <TabsList>
              <TabsTrigger value="7">7 dias</TabsTrigger>
              <TabsTrigger value="30">30 dias</TabsTrigger>
              <TabsTrigger value="90">90 dias</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={events.length === 0}>
            <Download className="mr-2 h-4 w-4" /> CSV
          </Button>
          <Button size="sm" onClick={downloadPdf} disabled={events.length === 0 || downloadingPdf || loading}>
            <Download className="mr-2 h-4 w-4" /> {downloadingPdf ? "Gerando..." : "PDF"}
          </Button>
        </div>
      </div>

      <div ref={reportRef} className="space-y-8 bg-background p-2">
        {/* KPI Cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Stat icon={<PlayCircle />} label={`Plays (${range}d)`} value={playsInRange.toLocaleString("pt-BR")} />
        <Stat icon={<CheckCircle2 />} label="Taxa de conclusão" value={`${completionRate}%`} />
        <Stat icon={<Clock />} label="Tempo assistido" value={formatHours(totalWatchedSec)} />
        <Stat icon={<TrendingUp />} label="Plays totais (geral)" value={totalPlays.toLocaleString("pt-BR")} />
        <Stat icon={<Tablet />} label="Tablets online" value={`${onlineTablets} / ${tablets.length}`} />
        <Stat icon={<Video />} label="Vídeos cadastrados" value={videos.length} />
        <Stat icon={<Users />} label="Grupos" value={groups.length} />
        <Stat icon={<PlayCircle />} label="Plays concluídos" value={completedPlays.toLocaleString("pt-BR")} />
      </div>

      {/* Plays per day */}
      <Card>
        <CardHeader>
          <CardTitle>Plays por dia</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={playsPerDay}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    color: "hsl(var(--foreground))",
                  }}
                />
                <Area type="monotone" dataKey="plays" stroke="hsl(var(--primary))" fill="url(#g1)" name="Plays" />
                <Area type="monotone" dataKey="completed" stroke="#22c55e" fill="transparent" name="Concluídos" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Top videos */}
        <Card>
          <CardHeader>
            <CardTitle>Vídeos mais tocados</CardTitle>
          </CardHeader>
          <CardContent>
            {topVideos.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Sem dados no período.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, topVideos.length * 32)}>
                <BarChart data={topVideos} layout="vertical" margin={{ left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="title"
                    width={140}
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickFormatter={(s: string) => (s.length > 18 ? s.slice(0, 18) + "…" : s)}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      color: "hsl(var(--foreground))",
                    }}
                  />
                  <Bar dataKey="plays" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Top tablets */}
        <Card>
          <CardHeader>
            <CardTitle>Tablets mais ativos</CardTitle>
          </CardHeader>
          <CardContent>
            {topTablets.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Sem dados no período.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, topTablets.length * 32)}>
                <BarChart data={topTablets} layout="vertical" margin={{ left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={120} stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      color: "hsl(var(--foreground))",
                    }}
                  />
                  <Bar dataKey="plays" fill="#22c55e" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Plays by group */}
      <Card>
        <CardHeader>
          <CardTitle>Distribuição por grupo</CardTitle>
        </CardHeader>
        <CardContent>
          {playsByGroup.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Sem dados no período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={playsByGroup} dataKey="value" nameKey="name" outerRadius={110} label>
                  {playsByGroup.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    color: "hsl(var(--foreground))",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Recent events table */}
      <Card>
        <CardHeader>
          <CardTitle>Últimos eventos</CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Nenhum evento no período.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4">Quando</th>
                    <th className="py-2 pr-4">Tablet</th>
                    <th className="py-2 pr-4">Grupo</th>
                    <th className="py-2 pr-4">Vídeo</th>
                    <th className="py-2 pr-4">Assistido</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {events
                    .slice()
                    .reverse()
                    .slice(0, 20)
                    .map((e) => {
                      const t = tabletMap[e.tablet_id];
                      const g = t?.group_id ? groupMap[t.group_id]?.name : "—";
                      return (
                        <tr key={e.id} className="border-b border-border/50 last:border-0">
                          <td className="py-2 pr-4 text-muted-foreground">
                            {format(new Date(e.created_at), "dd/MM HH:mm", { locale: ptBR })}
                          </td>
                          <td className="py-2 pr-4 text-foreground">{t?.name ?? "—"}</td>
                          <td className="py-2 pr-4 text-muted-foreground">{g ?? "—"}</td>
                          <td className="py-2 pr-4 text-foreground">{videoMap[e.video_id]?.title ?? "—"}</td>
                          <td className="py-2 pr-4 text-muted-foreground">{Math.round(Number(e.watched_seconds))}s</td>
                          <td className="py-2">
                            {e.completed ? (
                              <span className="inline-flex items-center gap-1 rounded bg-green-500/15 px-2 py-0.5 text-xs text-green-600 dark:text-green-400">
                                <CheckCircle2 className="h-3 w-3" /> concluído
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                                parcial
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

type StatProps = { icon: React.ReactNode; label: string; value: string | number };

function Stat(props: StatProps) {
  const { icon, label, value } = props;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <div className="text-muted-foreground [&_svg]:h-5 [&_svg]:w-5">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold text-foreground">{value}</div>
      </CardContent>
    </Card>
  );
}

function Skeleton() {
  return <div className="h-[280px] animate-pulse rounded bg-muted" />;
}
