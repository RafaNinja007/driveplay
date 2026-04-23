import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Upload, Trash2, Pencil, BarChart3 } from "lucide-react";
import { format } from "date-fns";
import { VideoReportDialog } from "@/components/VideoReportDialog";

export const Route = createFileRoute("/admin/videos")({
  component: VideosPage,
});

interface VideoRow {
  id: string;
  title: string;
  storage_path: string;
  url: string;
  duration_seconds: number | null;
  size_bytes: number | null;
  active: boolean;
  created_at: string;
}

function VideosPage() {
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("videos")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) toast.error(error.message);
    else setVideos(data ?? []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Vídeos</h1>
          <p className="mt-1 text-muted-foreground">Faça upload e gerencie os vídeos de propaganda.</p>
        </div>
        <UploadDialog onDone={load} />
      </div>

      <div className="mt-8 space-y-3">
        {loading && <p className="text-muted-foreground">Carregando...</p>}
        {!loading && videos.length === 0 && (
          <Card className="p-12 text-center text-muted-foreground">
            Nenhum vídeo cadastrado. Faça o primeiro upload acima.
          </Card>
        )}
        {videos.map((v) => (
          <VideoCard key={v.id} video={v} onChange={load} />
        ))}
      </div>
    </div>
  );
}

function VideoCard({ video, onChange }: { video: VideoRow; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(video.title);
  const [reportOpen, setReportOpen] = useState(false);

  const toggleActive = async () => {
    const { error } = await supabase.from("videos").update({ active: !video.active }).eq("id", video.id);
    if (error) toast.error(error.message);
    else { toast.success("Status atualizado"); onChange(); }
  };

  const saveTitle = async () => {
    const { error } = await supabase.from("videos").update({ title }).eq("id", video.id);
    if (error) toast.error(error.message);
    else { toast.success("Título atualizado"); setEditing(false); onChange(); }
  };

  const remove = async () => {
    if (!confirm(`Excluir "${video.title}"?`)) return;
    await supabase.storage.from("videos").remove([video.storage_path]);
    const { error } = await supabase.from("videos").delete().eq("id", video.id);
    if (error) toast.error(error.message);
    else { toast.success("Vídeo excluído"); onChange(); }
  };

  return (
    <>
      <Card className="flex items-center gap-4 p-4 transition-colors hover:bg-accent/30">
        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="group relative h-20 w-32 flex-none overflow-hidden rounded bg-muted"
          title="Ver relatório do vídeo"
        >
          <video src={video.url} className="h-full w-full object-cover" muted />
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            <BarChart3 className="h-6 w-6 text-white" />
          </div>
        </button>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex gap-2">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} className="max-w-md" />
              <Button size="sm" onClick={saveTitle}>Salvar</Button>
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setTitle(video.title); }}>Cancelar</Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="truncate font-medium text-foreground hover:underline"
              >
                {video.title}
              </button>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(true)}>
                <Pencil className="h-3 w-3" />
              </Button>
            </div>
          )}
          <div className="mt-1 text-sm text-muted-foreground">
            {video.duration_seconds ? `${Math.round(video.duration_seconds)}s` : "—"}
            {" · "}
            {video.size_bytes ? `${(video.size_bytes / 1024 / 1024).toFixed(1)} MB` : "—"}
            {" · "}
            {format(new Date(video.created_at), "dd/MM/yyyy HH:mm")}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" onClick={() => setReportOpen(true)}>
            <BarChart3 className="mr-2 h-4 w-4" />Relatório
          </Button>
          <div className="flex items-center gap-2">
            <Switch checked={video.active} onCheckedChange={toggleActive} id={`act-${video.id}`} />
            <Label htmlFor={`act-${video.id}`} className="text-sm">{video.active ? "Ativo" : "Inativo"}</Label>
          </div>
          <Button size="icon" variant="ghost" onClick={remove}>
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </Card>
      <VideoReportDialog video={video} open={reportOpen} onOpenChange={setReportOpen} />
    </>
  );
}

function UploadDialog({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const getDuration = (f: File): Promise<number> =>
    new Promise((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => { resolve(v.duration); URL.revokeObjectURL(v.src); };
      v.onerror = () => resolve(0);
      v.src = URL.createObjectURL(f);
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const duration = await getDuration(file);
      const ext = file.name.split(".").pop() ?? "mp4";
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("videos").upload(path, file, {
        contentType: file.type || "video/mp4",
      });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("videos").getPublicUrl(path);
      const { error: insErr } = await supabase.from("videos").insert({
        title: title || file.name.replace(/\.[^.]+$/, ""),
        storage_path: path,
        url: pub.publicUrl,
        duration_seconds: duration,
        size_bytes: file.size,
      });
      if (insErr) throw insErr;
      toast.success("Vídeo enviado");
      setOpen(false);
      setTitle(""); setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      onDone();
    } catch (e: any) {
      toast.error(e.message ?? "Falha no upload");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Upload className="mr-2 h-4 w-4" />Novo vídeo</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar vídeo</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Título</Label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Promo Verão 30s" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="file">Arquivo MP4</Label>
            <Input
              ref={fileRef}
              id="file"
              type="file"
              accept="video/mp4,video/*"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {file && <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(1)} MB</p>}
          </div>
          <Button type="submit" className="w-full" disabled={busy || !file}>
            {busy ? "Enviando..." : "Enviar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
