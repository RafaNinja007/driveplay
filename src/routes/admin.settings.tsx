import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const [kioskPassword, setKioskPassword] = useState("");
  const [syncInterval, setSyncInterval] = useState(60);
  const [heartbeatInterval, setHeartbeatInterval] = useState(30);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from("app_settings").select("*").eq("id", 1).single().then(({ data }) => {
      if (data) {
        setKioskPassword(data.kiosk_password);
        setSyncInterval(data.sync_interval_seconds);
        setHeartbeatInterval(data.heartbeat_interval_seconds);
      }
      setLoading(false);
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from("app_settings").update({
      kiosk_password: kioskPassword,
      sync_interval_seconds: syncInterval,
      heartbeat_interval_seconds: heartbeatInterval,
    }).eq("id", 1);
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Configurações salvas");
  };

  if (loading) return <p className="text-muted-foreground">Carregando...</p>;

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-foreground">Configurações</h1>
      <p className="mt-1 text-muted-foreground">Parâmetros globais do sistema.</p>

      <Card className="mt-8 p-6">
        <form onSubmit={save} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="kpwd">Senha de desbloqueio do kiosk</Label>
            <Input id="kpwd" value={kioskPassword} onChange={(e) => setKioskPassword(e.target.value)} required />
            <p className="text-xs text-muted-foreground">
              Senha exigida no tablet para sair do modo tela cheia.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sync">Intervalo de sincronização (segundos)</Label>
            <Input id="sync" type="number" min={10} value={syncInterval} onChange={(e) => setSyncInterval(+e.target.value)} required />
            <p className="text-xs text-muted-foreground">Frequência com que cada tablet checa por novos vídeos quando online.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="hb">Intervalo de heartbeat (segundos)</Label>
            <Input id="hb" type="number" min={10} value={heartbeatInterval} onChange={(e) => setHeartbeatInterval(+e.target.value)} required />
            <p className="text-xs text-muted-foreground">Frequência do "estou vivo" enviado pelos tablets.</p>
          </div>

          <Button type="submit" disabled={busy}>{busy ? "Salvando..." : "Salvar"}</Button>
        </form>
      </Card>
    </div>
  );
}
