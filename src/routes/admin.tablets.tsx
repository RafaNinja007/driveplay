import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Trash2, Tablet as TabletIcon } from "lucide-react";
import { format } from "date-fns";

export const Route = createFileRoute("/admin/tablets")({
  component: TabletsPage,
});

interface Tablet {
  id: string;
  name: string;
  group_id: string | null;
  last_seen_at: string | null;
  battery_level: number | null;
  cache_progress: number | null;
  app_version: string | null;
}
interface Group { id: string; name: string; }

function TabletsPage() {
  const [tablets, setTablets] = useState<Tablet[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [codesByTablet, setCodesByTablet] = useState<Record<string, string>>({});
  const [, setTick] = useState(0);

  const load = async () => {
    const [t, g, c] = await Promise.all([
      supabase.from("tablets").select("*").order("name"),
      supabase.from("groups").select("*").order("name"),
      supabase.from("pairing_codes").select("code, tablet_id").not("tablet_id", "is", null),
    ]);
    setTablets(t.data ?? []);
    setGroups(g.data ?? []);
    const map: Record<string, string> = {};
    (c.data ?? []).forEach((row: any) => {
      if (row.tablet_id) map[row.tablet_id] = row.code;
    });
    setCodesByTablet(map);
  };

  useEffect(() => {
    load();
    const i = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(i);
  }, []);

  const remove = async (id: string) => {
    if (!confirm("Remover este tablet?")) return;
    const { error } = await supabase.from("tablets").delete().eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Tablet removido"); load(); }
  };

  const updateGroup = async (id: string, group_id: string) => {
    const { error } = await supabase.from("tablets").update({ group_id: group_id || null }).eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Grupo atualizado"); load(); }
  };

  const rename = async (id: string, name: string) => {
    const { error } = await supabase.from("tablets").update({ name }).eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Renomeado"); load(); }
  };

  const isOnline = (last: string | null) =>
    !!last && Date.now() - new Date(last).getTime() < 2 * 60 * 1000;

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Tablets</h1>
          <p className="mt-1 text-muted-foreground">Pareie e gerencie os tablets que tocam os vídeos.</p>
        </div>
        <PairDialog groups={groups} onDone={load} />
      </div>

      <div className="mt-8 space-y-3">
        {tablets.length === 0 && (
          <Card className="p-12 text-center text-muted-foreground">
            Nenhum tablet pareado. Gere um código de pareamento para começar.
          </Card>
        )}
        {tablets.map((t) => (
          <Card key={t.id} className="flex flex-wrap items-center gap-4 p-4">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-muted">
              <TabletIcon className="h-5 w-5 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Input
                  defaultValue={t.name}
                  onBlur={(e) => e.target.value !== t.name && rename(t.id, e.target.value)}
                  className="h-8 w-full max-w-xs border-transparent bg-transparent px-2 font-medium hover:border-input"
                />
                {codesByTablet[t.id] && (
                  <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-foreground">
                    {codesByTablet[t.id]}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 px-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${isOnline(t.last_seen_at) ? "bg-green-500" : "bg-muted-foreground/40"}`} />
                  {isOnline(t.last_seen_at) ? "online" : "offline"}
                </span>
                {t.last_seen_at && <span>último sync: {format(new Date(t.last_seen_at), "dd/MM HH:mm")}</span>}
                {t.battery_level !== null && <span>bateria: {t.battery_level}%</span>}
                {t.cache_progress !== null && <span>cache: {t.cache_progress}%</span>}
                {t.app_version && <span>v{t.app_version}</span>}
              </div>
            </div>
            <Select value={t.group_id ?? ""} onValueChange={(v) => updateGroup(t.id, v)}>
              <SelectTrigger className="w-48"><SelectValue placeholder="Sem grupo" /></SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="icon" variant="ghost" onClick={() => remove(t.id)}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}

function PairDialog({ groups, onDone }: { groups: Group[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState<string>("");
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data: codeData, error: codeErr } = await supabase.rpc("generate_pairing_code");
    if (codeErr) { toast.error(codeErr.message); setBusy(false); return; }
    const { error } = await supabase.from("pairing_codes").insert({
      code: codeData as string,
      tablet_name: name,
      group_id: groupId || null,
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else { setCode(codeData as string); onDone(); }
  };

  const reset = () => { setOpen(false); setName(""); setGroupId(""); setCode(null); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); else setOpen(o); }}>
      <DialogTrigger asChild>
        <Button><Plus className="mr-2 h-4 w-4" />Parear tablet</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Parear novo tablet</DialogTitle>
          <DialogDescription>
            Gere um código e digite-o no tablet em <code className="rounded bg-muted px-1 text-xs">/player</code>.
          </DialogDescription>
        </DialogHeader>
        {code ? (
          <div className="py-6 text-center">
            <p className="text-sm text-muted-foreground">Código de pareamento (válido 15 min):</p>
            <p className="mt-3 text-5xl font-mono font-bold tracking-widest text-foreground">{code}</p>
            <Button className="mt-6" onClick={reset}>Fechar</Button>
          </div>
        ) : (
          <form onSubmit={generate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tname">Nome do tablet</Label>
              <Input id="tname" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Carro 12" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tgroup">Grupo</Label>
              <Select value={groupId} onValueChange={setGroupId}>
                <SelectTrigger><SelectValue placeholder="Selecione um grupo" /></SelectTrigger>
                <SelectContent>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Gerando..." : "Gerar código"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
