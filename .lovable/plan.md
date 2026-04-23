
# Implementar "Modo Tablet" funcional em `/player`

Hoje `/player` é só um placeholder. Vou transformá-lo no app player real, que pede o código de pareamento e já começa a tocar os vídeos do grupo em loop, com sync automático.

## O que será construído

### 1. Tela de pareamento (primeiro acesso)
- Formulário grande com input para o código de 6 dígitos.
- Botão "Conectar tablet" → chama `POST /api/public/pair` (já existe).
- Em sucesso: salva `tablet_id` + `token` em `localStorage` e entra no modo player.
- Mensagens de erro claras (código inválido/expirado).

### 2. Modo player (após pareado)
- Busca a playlist via `GET /api/public/playlist` usando o token salvo.
- Baixa a lista de vídeos e toca **um após o outro em loop infinito** (`<video autoPlay muted playsInline>` + `onEnded` avança para o próximo, volta ao 0 ao fim).
- Botão "Entrar em tela cheia" (Fullscreen API) — exigido pelo navegador, precisa de gesto do usuário.
- **Wake Lock** para impedir a tela de apagar.
- **Atualização automática**: a cada X segundos (intervalo de `app_settings.sync_interval_seconds`) refaz `GET /playlist` e, se a lista mudou, atualiza sem interromper o vídeo atual.
- **Heartbeat** periódico (`POST /api/public/heartbeat`) com bateria (Battery API quando disponível) e versão do app, para o painel mostrar online.
- **Eventos de play**: ao terminar cada vídeo, enfileira evento (`video_id`, `started_at`, `watched_seconds`, `completed`) e envia em lote via `POST /api/public/events`. Se offline, mantém na fila e tenta de novo no próximo ciclo.

### 3. Cabeçalho discreto no player
- Pequeno indicador no canto (nome do tablet + status online/offline + botão "Trocar tablet" que limpa o `localStorage` e volta para a tela de pareamento). Só aparece ao mover o mouse / tocar a tela; some sozinho.

### 4. Ajustes nos endpoints existentes (somente se necessário)
- `GET /api/public/playlist` precisa aceitar o token do tablet no header `Authorization: Bearer <token>` e devolver a playlist do grupo daquele tablet. Vou conferir o código atual e ajustar para ler o token corretamente e atualizar `last_seen_at`.
- `POST /api/public/heartbeat` e `POST /api/public/events` idem (autenticação por token).

### 5. Botão "Modo Tablet" no menu admin
- Adicionar item no `AdminLayout` (sidebar) com link para `/player`, abrindo em **nova aba** (`target="_blank"`), para o admin testar/configurar um tablet sem perder a sessão.

## O que NÃO entra agora (Fase 2 completa)
- Cache offline real dos vídeos (Service Worker + IndexedDB) — fica para o passo seguinte; nesta entrega o player toca direto da URL e atualiza ao reconectar.
- Overlay de senha de kiosk — fica para o passo seguinte.
- PWA installable (manifest + SW) — passo seguinte.

Esta entrega já cumpre o pedido: **clicar em "Modo Tablet" → digitar o código → começar a tocar e atualizar automaticamente quando o admin mudar a playlist.**

## Arquivos
- `src/routes/player.tsx` — substituído pela implementação real (pareamento + player + sync + heartbeat + eventos).
- `src/routes/api.public.playlist.ts`, `api.public.heartbeat.ts`, `api.public.events.ts` — revisão da autenticação por token (ajustes mínimos se preciso).
- `src/components/AdminLayout.tsx` — novo item "Modo Tablet" abrindo `/player` em nova aba.
