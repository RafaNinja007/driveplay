
# Sistema de Propaganda em Tablets — Plano (100% Lovable)

Tudo construído aqui: **painel admin web** + **app player web (PWA)** que roda no navegador do tablet em modo tela cheia, com cache offline dos vídeos.

---

## ⚠️ Sobre o "bloqueio total" do tablet
O navegador não consegue, sozinho, impedir o usuário de sair do app (isso só um APK nativo faria). Para chegar perto disso usando só web, o plano combina:
- **PWA instalada na tela inicial** + **modo tela cheia (Fullscreen API)** + **wake lock** (tela não apaga).
- **Senha para sair**: qualquer tentativa de sair do fullscreen / minimizar dispara um overlay de senha que bloqueia a tela e só libera com a senha correta.
- **Instruções de configuração no Android** (modo "Fixar tela" / Screen Pinning nativo do Android — ativado uma vez nas configs do tablet) que, combinado com a PWA, dá um bloqueio efetivamente equivalente a um kiosk. Vou te entregar um passo a passo.

Esta é a melhor solução possível 100% dentro do Lovable.

---

## Parte 1 — Painel Admin Web

### Autenticação
- Login admin único (Lovable Cloud Auth, email + senha).

### Vídeos
- Upload (MP4 ~30s) para Storage.
- Lista com preview, duração, tamanho, status (ativo/inativo), data.
- Editar título, ativar/desativar, excluir.

### Grupos (playlists)
- Criar grupos (ex: "Zona Sul", "Centro").
- Atribuir vídeos a cada grupo e definir ordem do loop.
- Cada tablet pertence a 1 grupo.

### Tablets
- Lista: nome, grupo, último sync, online/offline, bateria, % do cache baixado.
- **Pareamento por código de 6 dígitos** gerado no painel.
- Renomear, mover de grupo, remover.

### Configurações
- Senha global de desbloqueio do modo kiosk.
- Intervalo de sync e de envio de estatísticas.

### Dashboard de Estatísticas
- KPIs: plays totais, tempo total assistido, tablets online, vídeos ativos.
- **Gráfico de plays por dia** (7/30 dias).
- **Ranking de vídeos** mais tocados.
- **Tempo médio assistido** e **% de conclusão** por vídeo.
- Detalhe por tablet: histórico do que tocou, quando, por quanto tempo.
- Filtros por período, grupo e tablet.
- **Exportação CSV**.

---

## Parte 2 — App Player (PWA, rota separada)

Rota tipo `/player` que roda nos tablets. Ao abrir pela 1ª vez:
1. Pede o **código de pareamento** → recebe token do tablet.
2. Pede para **instalar como PWA** (atalho na tela inicial).
3. Pede permissão de fullscreen e wake lock.

### Funcionamento
- **Loop infinito** dos vídeos do grupo, um após o outro.
- **Download local** dos vídeos via Service Worker + Cache Storage / IndexedDB → reproduz **100% offline**.
- Quando online (em background): baixa vídeos novos, remove os desativados, envia eventos pendentes.
- **Fullscreen + wake lock** sempre ativos.
- **Sair do fullscreen → overlay de senha** cobre a tela inteira; só destrava com a senha definida no painel.
- Heartbeat periódico (bateria, versão, status) → painel mostra online/offline.
- Registra cada play (vídeo, início, segundos assistidos, completou s/n) → envia em lote quando houver internet.

---

## Parte 3 — API interna

Endpoints públicos com token de tablet:
- `POST /api/public/pair` — código → token.
- `GET /api/public/playlist` — lista de vídeos do grupo (id, url, ordem, hash).
- `POST /api/public/heartbeat` — status do tablet.
- `POST /api/public/events` — lote de eventos de visualização.

Vídeos servidos do Storage via URL.

---

## Modelo de dados
- `videos` (id, title, url, duration, size, active)
- `groups` (id, name)
- `group_videos` (group_id, video_id, order)
- `tablets` (id, name, group_id, token, last_seen, battery, cache_progress)
- `pairing_codes` (code, expires_at, used)
- `playback_events` (tablet_id, video_id, started_at, watched_seconds, completed)
- `settings` (kiosk_password, sync_interval)
- Tabela `user_roles` para o admin.

---

## Fases de entrega
1. **Auth + gestão de vídeos, grupos e tablets + pareamento + API**
2. **App Player PWA com cache offline, loop, fullscreen, senha e envio de eventos**
3. **Dashboard de estatísticas com gráficos, filtros e exportação CSV**

Aprovando, começo pela Fase 1.
