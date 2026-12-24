# F02 — Eventos do organizador, vitrine e ocupação: spec

PRD: F02-C01..C06, X01. Wave 2. Consome de F01: `db`/`withTx`, `currentUser`, `requireRole('organizer')`, `page()`.

## Decisões técnicas

- **Esquema (002):**
  - `events(id, organizer_id fk users, name, starts_at timestamptz, venue, capacity int check (capacity >= 1), price_cents int check (price_cents > 0), status text check in ('draft','published','cancelled') default 'draft', created_at, published_at, cancelled_at)`.
  - `tickets(id, event_id fk, code text unique, user_id fk null, buyer_email, channel ('web','partner'), price_cents, status check in ('pending','confirmed','declined','cancelled','refunded'), checked_in bool default false, checked_in_at, card_last4, gateway_result ('approve','decline'), gateway_due_at, created_at, resolved_at)` + índice `(event_id, status)`.
  - O esquema de `tickets` nasce aqui como **contrato provisório** com F03/F05/F06: F02 só lê (`seats`), quem escreve é F03.
- **Ocupação (R05):** `seats.occupied(client, eventId)` = `count(*) where status in ('pending','confirmed')`; `seats.available(event, occupied)` = `0` se cancelado, senão `capacity - occupied`. Aceita `client` para rodar dentro de transação (F03 usa sob lock).
- **Fuso:** horário de Brasília fixo (`-03:00`). Formulário usa `datetime-local`; o valor é interpretado como `-03:00`. Exibição e API formatam no mesmo offset.
- **Validação (R01):** nome e local obrigatórios (≤200), lotação inteiro ≥1, preço em reais aceitando `100`, `100,50` ou `100.50` → centavos > 0 e até R$ 21.474.836,47 (limite da coluna `int`), início válido e `> now()`. Vale para criar e editar. Erro → 422 com o formulário e mensagens.
- **Edição (R03):** em transação com `SELECT ... FOR UPDATE` na linha do evento; lotação nova < ocupadas → 422 "Lotação menor que as vagas ocupadas (N)". Preço novo só muda `events.price_cents`; o ingresso guarda o próprio preço (F03), então compras antigas não mudam.
- **Publicação (R02):** `draft → published` com `UPDATE ... WHERE status='draft'`. Outra situação → 409.
- **Posse (R13):** `events.getOwned(orgId, eventId)` busca por `id AND organizer_id`; ausente → 404 "Evento não encontrado" (igual para evento de outro e inexistente, sem vazar existência).
- **Gestão (R04):** `/organizador/eventos/:id` mostra dados, ocupação, formulário de edição, botão publicar. A página é montada por seções (`ManageSection[]`), assim F05 (check-in, painel) e F06 (cancelar) acrescentam blocos sem reescrever a rota.
- **Vitrine (R02):** `events.listPublic()` = `status='published'` (cancelado nunca entra), ordenado por início. `/` lista; `/eventos/:id` mostra o evento público ou 404 se rascunho/cancelado/inexistente. F03 coloca a compra nessa página.

## Rotas

| Método | Rota | Quem |
|---|---|---|
| GET | `/` | todos |
| GET | `/eventos/:id` | todos |
| GET | `/organizador` | organizador — lista os próprios |
| GET | `/organizador/eventos/novo` | organizador |
| POST | `/organizador/eventos` | organizador — cria (rascunho) |
| GET | `/organizador/eventos/:id` | dono |
| POST | `/organizador/eventos/:id` | dono — edita |
| POST | `/organizador/eventos/:id/publicar` | dono |

Campos do formulário: `name`, `startsAt` (`YYYY-MM-DDTHH:mm`), `venue`, `capacity`, `price`.
