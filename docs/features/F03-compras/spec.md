# F03 — Compra na vitrine, gateway simulado e "Meus ingressos": spec

PRD: F03-C01..C07, X02, X03, X04. Wave 3. Consome F01 (sessão de participante, `requireRole`) e F02 (`events`, `tickets`, `seats`, `listPublic`, página `/eventos/:id`).

## Decisões técnicas

### Serviço de compra (`purchases.buy`)

Assinatura: `buy({ eventId, cardNumber, channel: 'web'|'partner', userId?, buyerEmail })` → `{ ok: true, ticket }` ou `{ ok: false, error: 'invalid_card' | 'event_not_available' | 'sold_out' }`. É a mesma função que F04 usa, então vitrine e API dividem lotação e regras.

1. `cardNumber` precisa casar `^\d{16}$`, senão `invalid_card` (nada é gravado).
2. Transação `READ COMMITTED`:
   - `SELECT * FROM events WHERE id = $1 FOR UPDATE` — trava a linha do evento; compras concorrentes do mesmo evento entram em fila aqui.
   - não existe ou `status <> 'published'` → `event_not_available`;
   - `occupied = count(pending + confirmed)` **dentro do lock**; `occupied >= capacity` → `sold_out`;
   - `gateway.charge(card)` decide resultado e atraso; insere ingresso `pending` com `price_cents` do evento naquele momento, `gateway_result` e `gateway_due_at = now() + atraso`.
   - Código único: 8 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`; colisão na `unique(code)` → nova tentativa (savepoint).
3. Responde na hora com o ingresso pendente (não espera o gateway — R06).

**Por que o lock resolve R07:** a contagem e o insert acontecem com a linha do evento travada; a próxima compra só lê a contagem depois do commit da anterior. Sem o lock, duas transações leem "4 ocupadas" ao mesmo tempo e ambas inserem. O mesmo lock é usado pela edição de lotação (F02) e pelo cancelamento (F06), então essas operações também ficam serializadas com as compras.

**Como provar:** `test/purchases.test.ts` dispara 30 compras com `Promise.all` em evento de lotação 5 (cada uma no seu cliente do pool, pool com 30 conexões) e confere 5 ok + 25 `sold_out` e `count = 5` no banco, repetindo 5 vezes. F04 repete o teste por HTTP com `xargs -P 30`.

### Gateway simulado

- `gateway.charge(card)` olha os 4 últimos dígitos: `0001` aprova 2–5s; `0002` recusa 2–5s; `0003` aprova 30–40s; `0004` recusa 30–40s; outros recusam 2–5s. Atraso sorteado no intervalo, deixando 0,3s de margem no fim para o worker aplicar a resposta ainda dentro dele (o fluxo do avaliador confere "confirmado em ≤5s").
- `GATEWAY_DELAY_FACTOR` (padrão `1`) multiplica o atraso. Só os testes usam valores menores (ex.: `0.01`).
- A resposta é assíncrona: um worker no processo (`setInterval`, `GATEWAY_POLL_MS`, padrão 100ms, com índice parcial nos pendentes) roda
  `UPDATE tickets SET status = CASE gateway_result WHEN 'approve' THEN 'confirmed' ELSE 'declined' END, resolved_at = now() WHERE status = 'pending' AND gateway_due_at <= now()`.
  É uma instrução atômica e só mexe em ingresso **pendente**: se o ingresso já foi cancelado (F06), a resposta tardia simplesmente não encontra a linha. Como o prazo está no banco, um restart do app não perde respostas.
- Recusado sai de `pending`, então a vaga volta automaticamente (R05/R08).

### Vitrine

- `/eventos/:id`: com vagas → formulário "Comprar" (campo `cardNumber`) para participante; visitante vê link para entrar; sem vagas → **Ingressos esgotados** no lugar do formulário.
- `POST /eventos/:id/comprar` (participante): `invalid_card` → 422 "Cartão inválido: informe 16 dígitos"; `sold_out` → 409 com a página mostrando **Ingressos esgotados**; `event_not_available` → 404; ok → 303 para `/meus-ingressos`.
- Organizador comprando → 403 (só participante compra).

### Meus ingressos (R09)

`/meus-ingressos` lista ingressos com `user_id` do logado: evento, data, status em português (pendente, confirmado, recusado, cancelado, estornado) e código.
