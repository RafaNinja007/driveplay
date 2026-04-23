import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/player")({
  component: PlayerPlaceholder,
});

function PlayerPlaceholder() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-foreground">App Player</h1>
        <p className="mt-3 text-muted-foreground">
          O app player do tablet (PWA com cache offline, loop, fullscreen e senha de kiosk)
          chega na <strong>Fase 2</strong>.
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Por enquanto, gere um código de pareamento no painel admin para ter os primeiros tablets prontos.
        </p>
      </Card>
    </div>
  );
}
