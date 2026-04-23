import { ReactNode, useEffect } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Monitor, Video, Users, Tablet, Settings, BarChart3, LogOut, Play } from "lucide-react";
import { cn } from "@/lib/utils";

const nav = [
  { to: "/admin", label: "Visão geral", icon: BarChart3 },
  { to: "/admin/videos", label: "Vídeos", icon: Video },
  { to: "/admin/groups", label: "Grupos", icon: Users },
  { to: "/admin/tablets", label: "Tablets", icon: Tablet },
  { to: "/admin/settings", label: "Configurações", icon: Settings },
] as const;

export function AdminLayout({ children }: { children: ReactNode }) {
  const { session, isAdmin, loading, signOut, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/auth" });
  }, [session, loading, navigate]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Carregando...</div>;
  }
  if (!session) return null;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold text-foreground">Acesso negado</h1>
          <p className="mt-2 text-muted-foreground">
            Sua conta não tem permissão de administrador.
          </p>
          <Button className="mt-4" onClick={() => signOut().then(() => navigate({ to: "/auth" }))}>
            Sair
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="flex w-64 flex-col border-r border-border bg-card">
        <div className="flex h-16 items-center gap-2 border-b border-border px-6">
          <Monitor className="h-6 w-6 text-primary" />
          <span className="font-semibold text-foreground">TabletAds</span>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to ||
              (item.to !== "/admin" && location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-muted"
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
          <a
            href="/player"
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex items-center gap-3 rounded-md border border-dashed border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            <Play className="h-4 w-4" />
            Modo Tablet
          </a>
        </nav>
        <div className="border-t border-border p-3">
          <div className="mb-2 truncate px-3 text-xs text-muted-foreground">{user?.email}</div>
          <Button
            variant="ghost"
            className="w-full justify-start gap-2"
            onClick={() => signOut().then(() => navigate({ to: "/auth" }))}
          >
            <LogOut className="h-4 w-4" />
            Sair
          </Button>
        </div>
      </aside>
      <main className="flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl p-8">{children}</div>
      </main>
    </div>
  );
}
