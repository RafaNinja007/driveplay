import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { format, subDays, startOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

interface VideoLite {
  id: string;
  title: string;
  duration_seconds: number | null;
  size_bytes: number | null;
  created_at: string;
  active: boolean;
  url: string;
}

interface PlaybackEvent {
  id: string;
  tablet_id: string;
  started_at: string;
  watched_seconds: number;
  completed: boolean;
}

interface TabletInfo {
  id: string;
  name: string;
  group_id: string | null;
}

interface GroupInfo {
  id: string;
  name: string;
}

const COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#14b8a6"];

export function VideoReportDialog({
  video,
  open,
  onOpenChange,
}: {
  video: VideoLite | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [events, setEvents] = useState<PlaybackEvent[]>([]);
  const [tablets, setTablets] = useState<TabletInfo[]>([]);
  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !video) return;
    (async () => {
      setLoading(true);
      const [evRes, tabRes, grpRes] = await Promise.all([
        supabase
          .from("playback_events")
          .select("id, tablet_id, started_at, watched_seconds, completed")
          .eq("video_id", video.id)
          .order("started_at", { ascending: false }),
        supabase.from("tablets").select("id, name, group_id"),
        supabase.from("groups").select("id, name"),
      ]);
      if (evRes.error) toast.error(evRes.error.message);
      setEvents((evRes.data as any) ?? []);
      setTablets((tabRes.data as any) ?? []);
      setGroups((grpRes.data as any) ?? []);
      setLoading(false);
    })();
  }, [open, video]);

  if (!video) return null;

  const tabletMap = new Map(tablets.map((t) => [t.id, t]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));

  const totalPlays = events.length;
  const completed = events.filter((e) => e.completed).length;
  const completionRate = totalPlays ? Math.round((completed / totalPlays) * 100) : 0;
  const totalSeconds = events.reduce((s, e) => s + Number(e.watched_seconds || 0), 0);
  const avgWatch = totalPlays ? totalSeconds / totalPlays : 0;
  const uniqueTablets = new Set(events.map((e) => e.tablet_id)).size;
  const dur = video.duration_seconds || 0;
  const avgPct = dur ? Math.min(100, Math.round((avgWatch / dur) * 100)) : 0;

  // Daily series last 30 days
  const days: { date: string; label: string; plays: number; completed: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = startOfDay(subDays(new Date(), i));
    days.push({
      date: d.toISOString(),
      label: format(d, "dd/MM"),
      plays: 0,
      completed: 0,
    });
  }
  const dayIdx = new Map(days.map((d, i) => [format(new Date(d.date), "yyyy-MM-dd"), i]));
  events.forEach((e) => {
    const k = format(new Date(e.started_at), "yyyy-MM-dd");
    const i = dayIdx.get(k);
    if (i !== undefined) {
      days[i].plays += 1;
      if (e.completed) days[i].completed += 1;
    }
  });

  // By tablet
  const byTablet = new Map<string, { name: string; plays: number; completed: number }>();
  events.forEach((e) => {
    const t = tabletMap.get(e.tablet_id);
    const name = t?.name ?? "Desconhecido";
    const cur = byTablet.get(e.tablet_id) ?? { name, plays: 0, completed: 0 };
    cur.plays += 1;
    if (e.completed) cur.completed += 1;
    byTablet.set(e.tablet_id, cur);
  });
  const tabletData = Array.from(byTablet.values())
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 10);

  // By group
  const byGroup = new Map<string, number>();
  events.forEach((e) => {
    const t = tabletMap.get(e.tablet_id);
    const gname = t?.group_id ? groupMap.get(t.group_id)?.name ?? "Sem grupo" : "Sem grupo";
    byGroup.set(gname, (byGroup.get(gname) ?? 0) + 1);
  });
  const groupData = Array.from(byGroup.entries()).map(([name, value]) => ({ name, value }));

  // By hour
  const byHour: { hour: string; plays: number }[] = Array.from({ length: 24 }, (_, h) => ({
    hour: `${String(h).padStart(2, "0")}h`,
    plays: 0,
  }));
  events.forEach((e) => {
    const h = new Date(e.started_at).getHours();
    byHour[h].plays += 1;
  });

  const fmtSec = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.round(s % 60);
    return `${m}m ${sec}s`;
  };

  const downloadPDF = async () => {
    if (!reportRef.current) return;
    setGenerating(true);
    try {
      const { toPng } = await import("html-to-image");
      const { default: jsPDF } = await import("jspdf");

      const node = reportRef.current;
      const dataUrl = await toPng(node, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        cacheBust: true,
        width: node.scrollWidth,
        height: node.scrollHeight,
      });

      // Get pixel dimensions
      const img = new Image();
      img.src = dataUrl;
      await new Promise((res) => { img.onload = res; });

      const pdf = new jsPDF("p", "mm", "a4");
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW;
      const imgH = (img.height * imgW) / img.width;

      let heightLeft = imgH;
      let position = 0;
      pdf.addImage(dataUrl, "PNG", 0, position, imgW, imgH);
      heightLeft -= pageH;
      while (heightLeft > 0) {
        position -= pageH;
        pdf.addPage();
        pdf.addImage(dataUrl, "PNG", 0, position, imgW, imgH);
        heightLeft -= pageH;
      }
      pdf.save(`relatorio-${video.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`);
      toast.success("Relatório gerado");
    } catch (e: any) {
      console.error("PDF error:", e);
      toast.error(e.message ?? "Falha ao gerar PDF");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-4">
            <DialogTitle>Relatório do vídeo</DialogTitle>
            <Button onClick={downloadPDF} disabled={generating || loading} size="sm">
              {generating ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Gerando...</>
              ) : (
                <><Download className="mr-2 h-4 w-4" />Baixar PDF (A4)</>
              )}
            </Button>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div
            ref={reportRef}
            style={{ width: "794px", margin: "0 auto", background: "#fff", color: "#0f172a", padding: "32px" }}
          >
            {/* Header */}
            <div style={{ borderBottom: "3px solid #6366f1", paddingBottom: "16px", marginBottom: "24px" }}>
              <div style={{ fontSize: "12px", color: "#64748b", textTransform: "uppercase", letterSpacing: "1px" }}>
                Relatório Estatístico de Vídeo
              </div>
              <h1 style={{ fontSize: "26px", fontWeight: 700, margin: "6px 0 4px" }}>{video.title}</h1>
              <div style={{ fontSize: "12px", color: "#64748b" }}>
                Gerado em {format(new Date(), "dd 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: ptBR })}
              </div>
            </div>

            {/* Meta */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "12px", marginBottom: "24px" }}>
              {[
                { label: "Duração", value: dur ? fmtSec(dur) : "—" },
                { label: "Tamanho", value: video.size_bytes ? `${(video.size_bytes / 1024 / 1024).toFixed(1)} MB` : "—" },
                { label: "Status", value: video.active ? "Ativo" : "Inativo" },
                { label: "Cadastrado", value: format(new Date(video.created_at), "dd/MM/yyyy") },
              ].map((m) => (
                <div key={m.label} style={{ background: "#f1f5f9", padding: "10px 12px", borderRadius: "8px" }}>
                  <div style={{ fontSize: "10px", color: "#64748b", textTransform: "uppercase" }}>{m.label}</div>
                  <div style={{ fontSize: "14px", fontWeight: 600, marginTop: "2px" }}>{m.value}</div>
                </div>
              ))}
            </div>

            {/* KPIs */}
            <h2 style={{ fontSize: "16px", fontWeight: 700, marginBottom: "12px" }}>Indicadores principais</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px", marginBottom: "24px" }}>
              {[
                { label: "Reproduções totais", value: totalPlays, color: "#6366f1" },
                { label: "Reproduções completas", value: completed, color: "#22c55e" },
                { label: "Taxa de conclusão", value: `${completionRate}%`, color: "#f59e0b" },
                { label: "Tempo total assistido", value: fmtSec(totalSeconds), color: "#06b6d4" },
                { label: "Tempo médio por play", value: fmtSec(avgWatch), color: "#a855f7" },
                { label: "Tablets que tocaram", value: uniqueTablets, color: "#ec4899" },
              ].map((k) => (
                <div
                  key={k.label}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderLeft: `4px solid ${k.color}`,
                    padding: "12px 14px",
                    borderRadius: "8px",
                  }}
                >
                  <div style={{ fontSize: "11px", color: "#64748b" }}>{k.label}</div>
                  <div style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>{k.value}</div>
                </div>
              ))}
            </div>

            {/* Engagement bar */}
            <div style={{ marginBottom: "24px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                <span style={{ fontSize: "12px", fontWeight: 600 }}>Engajamento médio</span>
                <span style={{ fontSize: "12px", color: "#64748b" }}>{avgPct}% do vídeo assistido em média</span>
              </div>
              <div style={{ height: "12px", background: "#e2e8f0", borderRadius: "6px", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${avgPct}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #6366f1, #22c55e)",
                  }}
                />
              </div>
            </div>

            {/* Daily chart */}
            <h2 style={{ fontSize: "16px", fontWeight: 700, marginBottom: "12px" }}>Reproduções diárias (30 dias)</h2>
            <div style={{ height: "220px", marginBottom: "24px" }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={days}>
                  <defs>
                    <linearGradient id="gPlays" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={0.6} />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gComp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22c55e" stopOpacity={0.6} />
                      <stop offset="100%" stopColor="#22c55e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={4} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="plays" name="Reproduções" stroke="#6366f1" fill="url(#gPlays)" />
                  <Area type="monotone" dataKey="completed" name="Completas" stroke="#22c55e" fill="url(#gComp)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Hour chart */}
            <h2 style={{ fontSize: "16px", fontWeight: 700, marginBottom: "12px" }}>Distribuição por hora do dia</h2>
            <div style={{ height: "200px", marginBottom: "24px" }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byHour}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="hour" tick={{ fontSize: 9 }} interval={1} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="plays" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Tablets + groups side by side */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "24px" }}>
              <div>
                <h2 style={{ fontSize: "14px", fontWeight: 700, marginBottom: "10px" }}>Top tablets</h2>
                <div style={{ height: "240px" }}>
                  {tabletData.length === 0 ? (
                    <div style={{ fontSize: "12px", color: "#94a3b8", padding: "20px" }}>Sem dados</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={tabletData} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                        <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={80} />
                        <Tooltip />
                        <Bar dataKey="plays" fill="#a855f7" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
              <div>
                <h2 style={{ fontSize: "14px", fontWeight: 700, marginBottom: "10px" }}>Por grupo</h2>
                <div style={{ height: "240px" }}>
                  {groupData.length === 0 ? (
                    <div style={{ fontSize: "12px", color: "#94a3b8", padding: "20px" }}>Sem dados</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={groupData}
                          dataKey="value"
                          nameKey="name"
                          outerRadius={80}
                          label={(e: any) => `${e.name} (${e.value})`}
                          labelLine={false}
                          style={{ fontSize: 10 }}
                        >
                          {groupData.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>

            {/* Recent table */}
            <h2 style={{ fontSize: "16px", fontWeight: 700, marginBottom: "12px" }}>Últimas reproduções</h2>
            {events.length === 0 ? (
              <div
                style={{
                  fontSize: "12px",
                  color: "#94a3b8",
                  padding: "20px",
                  textAlign: "center",
                  border: "1px dashed #cbd5e1",
                  borderRadius: "8px",
                }}
              >
                Nenhuma reprodução registrada para este vídeo.
              </div>
            ) : (
              <table style={{ width: "100%", fontSize: "11px", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f1f5f9", textAlign: "left" }}>
                    <th style={{ padding: "8px" }}>Data</th>
                    <th style={{ padding: "8px" }}>Tablet</th>
                    <th style={{ padding: "8px" }}>Grupo</th>
                    <th style={{ padding: "8px", textAlign: "right" }}>Tempo</th>
                    <th style={{ padding: "8px", textAlign: "center" }}>Completo</th>
                  </tr>
                </thead>
                <tbody>
                  {events.slice(0, 25).map((e) => {
                    const t = tabletMap.get(e.tablet_id);
                    const g = t?.group_id ? groupMap.get(t.group_id)?.name : "—";
                    return (
                      <tr key={e.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "6px 8px" }}>
                          {format(new Date(e.started_at), "dd/MM/yyyy HH:mm")}
                        </td>
                        <td style={{ padding: "6px 8px" }}>{t?.name ?? "—"}</td>
                        <td style={{ padding: "6px 8px" }}>{g ?? "—"}</td>
                        <td style={{ padding: "6px 8px", textAlign: "right" }}>{fmtSec(Number(e.watched_seconds))}</td>
                        <td style={{ padding: "6px 8px", textAlign: "center" }}>
                          {e.completed ? (
                            <span style={{ color: "#16a34a", fontWeight: 600 }}>✓</span>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            <div
              style={{
                marginTop: "24px",
                paddingTop: "12px",
                borderTop: "1px solid #e2e8f0",
                fontSize: "10px",
                color: "#94a3b8",
                textAlign: "center",
              }}
            >
              DrivePlay · Relatório gerado automaticamente
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
