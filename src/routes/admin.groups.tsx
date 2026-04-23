import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Plus, Trash2, ChevronUp, ChevronDown, Users } from "lucide-react";

export const Route = createFileRoute("/admin/groups")({
  component: GroupsPage,
});

interface Group { id: string; name: string; }
interface Video { id: string; title: string; active: boolean; }
interface GroupVideo { id: string; group_id: string; video_id: string; position: number; }

function GroupsPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [groupVideos, setGroupVideos] = useState<GroupVideo[]>([]);

  const loadAll = async () => {
    const [g, v] = await Promise.all([
      supabase.from("groups").select("*").order("name"),
      supabase.from("videos").select("id,title,active").order("created_at", { ascending: false }),
    ]);
    setGroups(g.data ?? []);
    setVideos(v.data ?? []);
    if (!selected && g.data?.[0]) setSelected(g.data[0].id);
  };

  const loadGroupVideos = async (gid: string) => {
    const { data } = await supabase
      .from("group_videos")
      .select("*")
      .eq("group_id", gid)
      .order("position");
    setGroupVideos(data ?? []);
  };

  useEffect(() => { loadAll(); }, []);
  useEffect(() => { if (selected) loadGroupVideos(selected); }, [selected]);

  const createGroup = async (name: string) => {
    const { data, error } = await supabase.from("groups").insert({ name }).select().single();
    if (error) toast.error(error.message);
    else { toast.success("Grupo criado"); setSelected(data.id); loadAll(); }
  };

  const deleteGroup = async (id: string) => {
    if (!confirm("Excluir este grupo? Os tablets ficarão sem grupo.")) return;
    const { error } = await supabase.from("groups").delete().eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Grupo excluído"); if (selected === id) setSelected(null); loadAll(); }
  };

  const toggleVideoInGroup = async (videoId: string, checked: boolean) => {
    if (!selected) return;
    if (checked) {
      const nextPos = (groupVideos[groupVideos.length - 1]?.position ?? -1) + 1;
      const { error } = await supabase.from("group_videos").insert({
        group_id: selected, video_id: videoId, position: nextPos,
      });
      if (error) toast.error(error.message);
    } else {
      const { error } = await supabase.from("group_videos").delete().eq("group_id", selected).eq("video_id", videoId);
      if (error) toast.error(error.message);
    }
    loadGroupVideos(selected);
  };

  const move = async (idx: number, dir: -1 | 1) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= groupVideos.length) return;
    const a = groupVideos[idx], b = groupVideos[newIdx];
    await supabase.from("group_videos").update({ position: b.position }).eq("id", a.id);
    await supabase.from("group_videos").update({ position: a.position }).eq("id", b.id);
    if (selected) loadGroupVideos(selected);
  };

  const inGroup = new Set(groupVideos.map((gv) => gv.video_id));
  const orderedGroupVideos = groupVideos
    .map((gv) => ({ ...gv, video: videos.find((v) => v.id === gv.video_id) }))
    .filter((x) => x.video);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Grupos</h1>
          <p className="mt-1 text-muted-foreground">Organize tablets por região e defina a playlist de cada grupo.</p>
        </div>
        <NewGroupDialog onCreate={createGroup} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[280px,1fr]">
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Grupos</h2>
          {groups.length === 0 && <p className="text-sm text-muted-foreground">Nenhum grupo ainda.</p>}
          <div className="space-y-1">
            {groups.map((g) => (
              <div key={g.id} className={`group flex items-center justify-between rounded px-3 py-2 text-sm ${selected === g.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                <button onClick={() => setSelected(g.id)} className="flex flex-1 items-center gap-2 text-left">
                  <Users className="h-4 w-4" />
                  {g.name}
                </button>
                <button
                  onClick={() => deleteGroup(g.id)}
                  className="opacity-0 group-hover:opacity-100"
                >
                  <Trash2 className={`h-3 w-3 ${selected === g.id ? "text-primary-foreground" : "text-destructive"}`} />
                </button>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-6">
          {!selected ? (
            <p className="text-center text-muted-foreground">Selecione ou crie um grupo.</p>
          ) : (
            <>
              <h2 className="mb-2 font-semibold text-foreground">Playlist do grupo</h2>
              <p className="mb-4 text-sm text-muted-foreground">Ordem em que os vídeos rodam no loop.</p>

              <div className="mb-6 space-y-2">
                {orderedGroupVideos.length === 0 && (
                  <p className="text-sm text-muted-foreground">Nenhum vídeo neste grupo ainda.</p>
                )}
                {orderedGroupVideos.map((gv, idx) => (
                  <div key={gv.id} className="flex items-center gap-3 rounded border border-border p-3">
                    <span className="w-6 text-sm text-muted-foreground">{idx + 1}</span>
                    <span className="flex-1 truncate text-sm text-foreground">{gv.video!.title}</span>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => move(idx, -1)} disabled={idx === 0}>
                      <ChevronUp className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => move(idx, 1)} disabled={idx === orderedGroupVideos.length - 1}>
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Adicionar / remover vídeos</h3>
              <div className="space-y-1">
                {videos.map((v) => (
                  <label key={v.id} className="flex cursor-pointer items-center gap-3 rounded p-2 hover:bg-muted">
                    <Checkbox
                      checked={inGroup.has(v.id)}
                      onCheckedChange={(c) => toggleVideoInGroup(v.id, !!c)}
                    />
                    <span className="flex-1 truncate text-sm">{v.title}</span>
                    {!v.active && <span className="text-xs text-muted-foreground">inativo</span>}
                  </label>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function NewGroupDialog({ onCreate }: { onCreate: (n: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus className="mr-2 h-4 w-4" />Novo grupo</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Criar grupo</DialogTitle></DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onCreate(name.trim()); setName(""); setOpen(false); } }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="gname">Nome do grupo</Label>
            <Input id="gname" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Zona Sul" required />
          </div>
          <Button type="submit" className="w-full">Criar</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
