import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Monitor, Tablet, BarChart3, Lock } from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <Monitor className="h-6 w-6 text-primary" />
            <span className="text-lg font-semibold text-foreground">TabletAds</span>
          </div>
          <div className="flex gap-2">
            <Link to="/auth">
              <Button variant="outline" size="sm">Entrar</Button>
            </Link>
            <Link to="/player">
              <Button size="sm">Modo Tablet</Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-20">
        <section className="text-center">
          <h1 className="text-5xl font-bold tracking-tight text-foreground">
            Propaganda em tablets, sem complicação
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
            Faça upload dos seus vídeos, organize por grupos de tablets e acompanhe estatísticas
            de visualização em tempo real. Funciona 100% offline nos tablets.
          </p>
          <div className="mt-10 flex justify-center gap-4">
            <Link to="/auth">
              <Button size="lg">Acessar painel</Button>
            </Link>
            <Link to="/player">
              <Button size="lg" variant="outline">Configurar um tablet</Button>
            </Link>
          </div>
        </section>

        <section className="mt-24 grid gap-6 md:grid-cols-3">
          <Feature
            icon={<Tablet className="h-6 w-6" />}
            title="Funciona offline"
            text="Os tablets baixam os vídeos e tocam em loop infinito mesmo sem internet."
          />
          <Feature
            icon={<Lock className="h-6 w-6" />}
            title="Modo kiosk com senha"
            text="Tela cheia + senha para sair. Combine com o Screen Pinning do Android."
          />
          <Feature
            icon={<BarChart3 className="h-6 w-6" />}
            title="Estatísticas em tempo real"
            text="Acompanhe plays, tempo assistido e ranking de vídeos por tablet ou grupo."
          />
        </section>
      </main>
    </div>
  );
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
        {icon}
      </div>
      <h3 className="mt-4 font-semibold text-foreground">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
