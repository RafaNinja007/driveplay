import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback, FormEvent } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Maximize, RefreshCw, LogOut, Wifi, WifiOff } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/player")({
  component: PlayerPage,
});

const APP_VERSION = "1.0.0";
const TOKEN_KEY = "tablet_token";
const NAME_KEY = "tablet_name";

interface PlaylistVideo {
  id: string;
  title: string;
  url: string;
  duration: number | null;
  hash: string | null;
  position: number;
}

interface QueuedEvent {
  video_id: string;
  started_at: string;
  watched_seconds: number;
  completed: boolean;
}

function PlayerPage() {
  const [token, setToken] = useState<string | null>(null);
  const [tabletName, setTabletName] = useState<string | null>(null);

  useEffect(() => {
    setToken(localStorage.getItem(TOKEN_KEY));
    setTabletName(localStorage.getItem(NAME_KEY));
  }, []);

  const handlePaired = (t: string, name: string) => {
    localStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(NAME_KEY, name);
    setToken(t);
    setTabletName(name);
  };

  const handleUnpair = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(NAME_KEY);
    setToken(null);
    setTabletName(null);
  };

  if (!token) return <PairingScreen onPaired={handlePaired} />;
  return <Player token={token} tabletName={tabletName ?? "Tablet"} onUnpair={handleUnpair} />;
}

function PairingScreen({ onPaired }: { onPaired: (token: string, name: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      toast.error("Digite o código de 6 dígitos");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/public/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Falha ao parear");
        return;
      }
      toast.success(`Tablet "${data.name}" conectado!`);
      onPaired(data.token, data.name);
    } catch (err: any) {
      toast.error(err.message ?? "Erro de conexão");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md p-8">
        <h1 className="text-3xl font-bold text-foreground">Modo Tablet</h1>
        <p className="mt-2 text-muted-foreground">
          Digite o código de 6 dígitos gerado no painel admin para conectar este tablet.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            maxLength={6}
            inputMode="numeric"
            autoFocus
            className="text-center text-3xl tracking-widest font-mono h-16"
          />
          <Button type="submit" className="w-full h-12 text-base" disabled={busy || code.length !== 6}>
            {busy ? "Conectando..." : "Conectar tablet"}
          </Button>
        </form>
      </Card>
    </div>
  );
}

function Player({ token, tabletName, onUnpair }: { token: string; tabletName: string; onUnpair: () => void }) {
  const [videos, setVideos] = useState<PlaylistVideo[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [showOverlay, setShowOverlay] = useState(true);
  const [intervals, setIntervals] = useState({ sync: 60, heartbeat: 30 });
  const [loading, setLoading] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const eventQueueRef = useRef<QueuedEvent[]>([]);
  const startedAtRef = useRef<string | null>(null);
  const overlayTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<any>(null);
  const playlistHashRef = useRef<string>("");

  // Auth header helper
  const authHeaders = useCallback(
    (extra: Record<string, string> = {}) => ({
      Authorization: `Bearer ${token}`,
      ...extra,
    }),
    [token]
  );

  // Fetch playlist
  const fetchPlaylist = useCallback(async () => {
    try {
      const res = await fetch("/api/public/playlist", { headers: authHeaders() });
      if (res.status === 401 || res.status === 404) {
        toast.error("Tablet desconectado. Pareie novamente.");
        onUnpair();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      const newVideos: PlaylistVideo[] = data.videos ?? [];
      const hash = newVideos.map((v) => `${v.id}:${v.hash ?? v.url}`).join("|");
      if (hash !== playlistHashRef.current) {
        playlistHashRef.current = hash;
        setVideos(newVideos);
        // If current index out of bounds, reset
        setCurrentIdx((idx) => (idx >= newVideos.length ? 0 : idx));
      }
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      setLoading(false);
    }
  }, [authHeaders, onUnpair]);

  // Heartbeat
  const sendHeartbeat = useCallback(async () => {
    try {
      let battery: number | undefined;
      const nav = navigator as any;
      if (nav.getBattery) {
        const b = await nav.getBattery();
        battery = Math.round(b.level * 100);
      }
      const res = await fetch("/api/public/heartbeat", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ battery, app_version: APP_VERSION }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.sync_interval && data.heartbeat_interval) {
          setIntervals({ sync: data.sync_interval, heartbeat: data.heartbeat_interval });
        }
        setOnline(true);
      }
    } catch {
      setOnline(false);
    }
  }, [authHeaders]);

  // Flush events
  const flushEvents = useCallback(async () => {
    if (eventQueueRef.current.length === 0) return;
    const batch = eventQueueRef.current.slice(0, 100);
    try {
      const res = await fetch("/api/public/events", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ events: batch }),
      });
      if (res.ok) {
        eventQueueRef.current = eventQueueRef.current.slice(batch.length);
      }
    } catch {
      /* keep in queue */
    }
  }, [authHeaders]);

  // Initial load + intervals
  useEffect(() => {
    fetchPlaylist();
    sendHeartbeat();
  }, [fetchPlaylist, sendHeartbeat]);

  useEffect(() => {
    const sync = window.setInterval(fetchPlaylist, intervals.sync * 1000);
    const hb = window.setInterval(() => {
      sendHeartbeat();
      flushEvents();
    }, intervals.heartbeat * 1000);
    return () => {
      window.clearInterval(sync);
      window.clearInterval(hb);
    };
  }, [intervals, fetchPlaylist, sendHeartbeat, flushEvents]);

  // Online/offline
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Wake lock
  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as any;
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request("screen");
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    requestWakeLock();
    const onVis = () => {
      if (document.visibilityState === "visible") requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [requestWakeLock]);

  // Track started_at for current video
  useEffect(() => {
    startedAtRef.current = new Date().toISOString();
  }, [currentIdx, videos]);

  // Overlay auto-hide
  const showAndHideOverlay = useCallback(() => {
    setShowOverlay(true);
    if (overlayTimerRef.current) window.clearTimeout(overlayTimerRef.current);
    overlayTimerRef.current = window.setTimeout(() => setShowOverlay(false), 3000);
  }, []);

  useEffect(() => {
    showAndHideOverlay();
    const events = ["mousemove", "touchstart", "keydown"];
    events.forEach((e) => window.addEventListener(e, showAndHideOverlay));
    return () => {
      events.forEach((e) => window.removeEventListener(e, showAndHideOverlay));
      if (overlayTimerRef.current) window.clearTimeout(overlayTimerRef.current);
    };
  }, [showAndHideOverlay]);

  // Video ended handler
  const handleEnded = () => {
    const v = videos[currentIdx];
    const vid = videoRef.current;
    if (v && startedAtRef.current) {
      eventQueueRef.current.push({
        video_id: v.id,
        started_at: startedAtRef.current,
        watched_seconds: vid?.duration ? Math.round(vid.duration) : 0,
        completed: true,
      });
    }
    setCurrentIdx((idx) => (videos.length === 0 ? 0 : (idx + 1) % videos.length));
  };

  const enterFullscreen = async () => {
    const el = document.documentElement as any;
    const req =
      el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.webkitRequestFullScreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen;

    if (!req) {
      // Provavelmente rodando dentro de um iframe sem permissão (preview).
      // Abre em uma aba nova onde o fullscreen funciona normalmente.
      if (window.self !== window.top) {
        window.open(window.location.href, "_blank", "noopener");
        toast.info("Abra em nova aba para usar tela cheia (preview bloqueia).");
      } else {
        toast.error("Este navegador não suporta tela cheia.");
      }
      return;
    }

    try {
      await req.call(el);
    } catch (err: any) {
      // Em iframes sem allow="fullscreen" o navegador rejeita aqui.
      if (window.self !== window.top) {
        window.open(window.location.href, "_blank", "noopener");
        toast.info("Abra em nova aba para usar tela cheia (preview bloqueia).");
      } else {
        toast.error(`Tela cheia falhou: ${err?.message ?? "permissão negada"}`);
      }
    }
  };

  const current = videos[currentIdx];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black">
      {loading ? (
        <div className="flex h-full items-center justify-center text-white">Carregando playlist...</div>
      ) : videos.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center text-white gap-2">
          <p className="text-xl">Nenhum vídeo na playlist deste tablet.</p>
          <p className="text-sm text-white/60">Atribua um grupo no painel admin.</p>
        </div>
      ) : (
        <video
          ref={videoRef}
          key={current?.id}
          src={current?.url}
          autoPlay
          muted
          playsInline
          onEnded={handleEnded}
          onError={handleEnded}
          className="h-full w-full object-contain"
        />
      )}

      {/* Overlay controls */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
          showOverlay ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="pointer-events-auto absolute top-4 left-4 right-4 flex items-center justify-between">
          <div className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-sm text-white backdrop-blur">
            {online ? <Wifi className="h-4 w-4 text-green-400" /> : <WifiOff className="h-4 w-4 text-red-400" />}
            <span className="font-medium">{tabletName}</span>
            {videos.length > 0 && (
              <span className="text-white/60">
                · {currentIdx + 1}/{videos.length}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={fetchPlaylist}>
              <RefreshCw className="h-4 w-4 mr-1" /> Atualizar
            </Button>
            <Button size="sm" variant="secondary" onClick={enterFullscreen}>
              <Maximize className="h-4 w-4 mr-1" /> Tela cheia
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (confirm("Desconectar este tablet?")) onUnpair();
              }}
            >
              <LogOut className="h-4 w-4 mr-1" /> Trocar
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
