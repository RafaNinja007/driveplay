import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback, FormEvent } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Maximize, RefreshCw, LogOut, Wifi, WifiOff, Download } from "lucide-react";
import { toast } from "sonner";
import { getCached, saveVideo, pruneExcept, listCachedIds } from "@/lib/videoCache";

export const Route = createFileRoute("/player")({
  component: PlayerPage,
});

const APP_VERSION = "1.0.0";
const TOKEN_KEY = "tablet_token";
const NAME_KEY = "tablet_name";
const CODE_KEY = "tablet_code";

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
  const [tabletCode, setTabletCode] = useState<string | null>(null);

  useEffect(() => {
    setToken(localStorage.getItem(TOKEN_KEY));
    setTabletName(localStorage.getItem(NAME_KEY));
    setTabletCode(localStorage.getItem(CODE_KEY));
  }, []);

  const handlePaired = (t: string, name: string, code: string) => {
    localStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(NAME_KEY, name);
    localStorage.setItem(CODE_KEY, code);
    setToken(t);
    setTabletName(name);
    setTabletCode(code);
  };

  const handleUnpair = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(NAME_KEY);
    localStorage.removeItem(CODE_KEY);
    setToken(null);
    setTabletName(null);
    setTabletCode(null);
  };

  if (!token) return <PairingScreen onPaired={handlePaired} />;
  return (
    <Player
      token={token}
      tabletName={tabletName ?? "Tablet"}
      tabletCode={tabletCode ?? ""}
      onUnpair={handleUnpair}
    />
  );
}

function PairingScreen({ onPaired }: { onPaired: (token: string, name: string, code: string) => void }) {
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
      onPaired(data.token, data.name, data.code ?? code);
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

function Player({ token, tabletName, tabletCode, onUnpair }: { token: string; tabletName: string; tabletCode: string; onUnpair: () => void }) {
  const [videos, setVideos] = useState<PlaylistVideo[]>([]);
  const [localUrls, setLocalUrls] = useState<Record<string, string>>({});
  const [downloading, setDownloading] = useState<{ id: string; pct: number } | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [showOverlay, setShowOverlay] = useState(true);
  const [intervals, setIntervals] = useState({ sync: 60, heartbeat: 30 });
  const [loading, setLoading] = useState(true);
  const [kioskPassword, setKioskPassword] = useState<string>("1234");
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState<"exit_fullscreen" | "unpair">("exit_fullscreen");
  const [pwInput, setPwInput] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const eventQueueRef = useRef<QueuedEvent[]>([]);
  const startedAtRef = useRef<string | null>(null);
  const overlayTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<any>(null);
  const playlistHashRef = useRef<string>("");
  const wantFullscreenRef = useRef(false);
  const unlockOpenRef = useRef(false);
  const localUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => { unlockOpenRef.current = unlockOpen; }, [unlockOpen]);
  useEffect(() => { localUrlsRef.current = localUrls; }, [localUrls]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(localUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}) => ({
      Authorization: `Bearer ${token}`,
      ...extra,
    }),
    [token]
  );

  // Hydrate cached blob URLs for the given playlist (no network)
  const hydrateLocalUrls = useCallback(async (list: PlaylistVideo[]) => {
    const next: Record<string, string> = { ...localUrlsRef.current };
    for (const v of list) {
      if (next[v.id]) continue;
      const cached = await getCached(v.id);
      if (cached) next[v.id] = URL.createObjectURL(cached.blob);
    }
    setLocalUrls(next);
  }, []);

  // Download anything missing or changed; prune removed
  const syncCache = useCallback(async (list: PlaylistVideo[]) => {
    if (!navigator.onLine) return;
    for (const v of list) {
      const cached = await getCached(v.id);
      const stale = cached && v.hash && cached.hash && cached.hash !== v.hash;
      if (cached && !stale) continue;
      try {
        setDownloading({ id: v.id, pct: 0 });
        const saved = await saveVideo(v.id, v.url, v.hash, (loaded, total) => {
          setDownloading({ id: v.id, pct: Math.round((loaded / total) * 100) });
        });
        // Refresh blob URL for this video
        setLocalUrls((prev) => {
          if (prev[v.id]) URL.revokeObjectURL(prev[v.id]);
          return { ...prev, [v.id]: URL.createObjectURL(saved.blob) };
        });
      } catch (err) {
        console.warn("Falha ao baixar vídeo", v.id, err);
      }
    }
    setDownloading(null);
    // Remove videos no longer in playlist
    await pruneExcept(list.map((v) => v.id));
    setLocalUrls((prev) => {
      const keep = new Set(list.map((v) => v.id));
      const next: Record<string, string> = {};
      for (const [id, url] of Object.entries(prev)) {
        if (keep.has(id)) next[id] = url;
        else URL.revokeObjectURL(url);
      }
      return next;
    });
  }, []);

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
        setCurrentIdx((idx) => (idx >= newVideos.length ? 0 : idx));
        await hydrateLocalUrls(newVideos);
        // fire-and-forget: download missing files
        syncCache(newVideos);
      }
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      setLoading(false);
    }
  }, [authHeaders, onUnpair, hydrateLocalUrls, syncCache]);

  // Offline bootstrap: load playlist from cache when API is unreachable
  const bootstrapFromCache = useCallback(async () => {
    const ids = await listCachedIds();
    if (ids.length === 0) return;
    const list: PlaylistVideo[] = [];
    for (let i = 0; i < ids.length; i++) {
      const c = await getCached(ids[i]);
      if (c) list.push({ id: c.id, title: "", url: c.url, duration: null, hash: c.hash, position: i });
    }
    setVideos(list);
    await hydrateLocalUrls(list);
    setLoading(false);
  }, [hydrateLocalUrls]);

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
        if (typeof data.kiosk_password === "string" && data.kiosk_password.length > 0) {
          setKioskPassword(data.kiosk_password);
        }
        setOnline(true);
      }
    } catch {
      setOnline(false);
    }
  }, [authHeaders]);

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

  useEffect(() => {
    // Boot from cache first (offline-friendly), then try network
    (async () => {
      await bootstrapFromCache();
      fetchPlaylist();
      sendHeartbeat();
    })();
  }, [bootstrapFromCache, fetchPlaylist, sendHeartbeat]);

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

  useEffect(() => {
    startedAtRef.current = new Date().toISOString();
  }, [currentIdx, videos]);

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

  // ---- Fullscreen + kiosk lock ----
  const isFullscreen = () => !!(document.fullscreenElement || (document as any).webkitFullscreenElement);

  const enterFullscreen = useCallback(async () => {
    const inIframe = window.self !== window.top;

    const tryRequest = async (el: any): Promise<boolean> => {
      const req =
        el?.requestFullscreen ||
        el?.webkitRequestFullscreen ||
        el?.webkitRequestFullScreen ||
        el?.webkitEnterFullscreen ||
        el?.mozRequestFullScreen ||
        el?.msRequestFullscreen;
      if (!req) return false;
      try {
        wantFullscreenRef.current = true;
        await req.call(el);
        return true;
      } catch {
        return false;
      }
    };

    // 1) Try root element
    if (await tryRequest(document.documentElement)) return;
    // 2) Try the <video> element (works on iOS / some iframe contexts)
    if (await tryRequest(videoRef.current)) return;

    // 3) Fallback: open in a new tab where fullscreen is allowed
    wantFullscreenRef.current = false;
    if (inIframe) {
      window.open(window.location.href, "_blank", "noopener");
      toast.info("Abrindo em nova aba — o preview bloqueia tela cheia.");
    } else {
      toast.error("Tela cheia não permitida pelo navegador.");
    }
  }, []);

  // Detect fullscreen exit -> require password
  useEffect(() => {
    const onFsChange = () => {
      if (!isFullscreen() && wantFullscreenRef.current && !unlockOpenRef.current) {
        setUnlockReason("exit_fullscreen");
        setPwInput("");
        setUnlockOpen(true);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  const requestUnpair = () => {
    setUnlockReason("unpair");
    setPwInput("");
    setUnlockOpen(true);
  };

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    if (pwInput !== kioskPassword) {
      toast.error("Senha incorreta");
      setPwInput("");
      return;
    }
    setUnlockOpen(false);
    if (unlockReason === "unpair") {
      wantFullscreenRef.current = false;
      if (isFullscreen()) document.exitFullscreen?.().catch(() => {});
      onUnpair();
    } else {
      // user authorized leaving fullscreen — disable auto re-enter
      wantFullscreenRef.current = false;
      toast.success("Tela cheia desbloqueada");
    }
  };

  const handleUnlockCancel = () => {
    setUnlockOpen(false);
    setPwInput("");
    // If they were trying to exit fullscreen without password, force back in
    if (unlockReason === "exit_fullscreen" && wantFullscreenRef.current && !isFullscreen()) {
      enterFullscreen();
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
          src={current ? (localUrls[current.id] ?? current.url) : undefined}
          autoPlay
          muted
          playsInline
          onEnded={handleEnded}
          onError={handleEnded}
          className="h-full w-full object-contain"
        />
      )}

      {/* Download progress indicator */}
      {downloading && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm text-white backdrop-blur">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 animate-pulse" />
            <span>Baixando vídeo para uso offline… {downloading.pct}%</span>
          </div>
        </div>
      )}
      {!downloading && false && null}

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
            {tabletCode && (
              <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-xs tracking-wider">
                {tabletCode}
              </span>
            )}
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
            <Button size="sm" variant="destructive" onClick={requestUnpair}>
              <LogOut className="h-4 w-4 mr-1" /> Sair
            </Button>
          </div>
        </div>
      </div>

      {/* Kiosk unlock modal */}
      {unlockOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <Card className="w-full max-w-sm p-6">
            <h2 className="text-xl font-semibold text-foreground">Desbloqueio do tablet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {unlockReason === "unpair"
                ? "Digite a senha para desconectar este tablet."
                : "Digite a senha para sair da tela cheia."}
            </p>
            <form onSubmit={handleUnlock} className="mt-4 space-y-3">
              <Input
                type="password"
                value={pwInput}
                onChange={(e) => setPwInput(e.target.value)}
                placeholder="Senha"
                autoFocus
                inputMode="numeric"
                className="text-center text-lg tracking-widest"
              />
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={handleUnlockCancel}>
                  Cancelar
                </Button>
                <Button type="submit" className="flex-1" disabled={pwInput.length === 0}>
                  Desbloquear
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
