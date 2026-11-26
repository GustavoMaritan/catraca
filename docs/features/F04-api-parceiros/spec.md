# F04 — API de parceiros: spec

PRD: F04-C01..C05, X05, X06. Wave 4 (paralela com F05). Consome F02 (`listPublic`, `seats`) e F03 (`purchases.buy`, `tickets.findById`).

## Decisões técnicas

- Router próprio em `/api/partner`, montado antes das rotas HTML. Respostas sempre JSON.
- **Chave:** header `X-Api-Key` comparado com `PARTNER_API_KEY` (padrão de dev `catraca-parceiro-dev`, documentado no README) usando `timingSafeEqual`. Ausente/errada → `401 {"error":"unauthorized"}`. A checagem vem antes de qualquer outra coisa, inclusive do parse do corpo.
- **Corpo:** `express.json()` só neste router; JSON malformado é capturado e vira `422 invalid_request` (a ordem do contrato coloca corpo inválido logo depois da chave).
- **Validação da compra:** `buyerEmail` string com formato de e-mail; `cardNumber` string `^\d{16}$`. Falhou → 422. Depois chama `purchases.buy({ channel: 'partner', buyerEmail, userId: null })` e traduz: `event_not_available` → 404, `sold_out` → 409, ok → 202 `{ticketId, code, status:"pending"}`. Assim a ordem 422 → 404 → 409 sai naturalmente: corpo é validado antes; o serviço checa evento antes de vaga.
- **Listagem:** `listPublic()` com `availableSeats` calculado por evento (uma query agregada, sem N+1). `startsAt` no formato `2026-12-05T21:00:00-03:00`. `priceCents` = preço atual.
- **Ingresso:** `GET /tickets/:id` → `{ticketId, code, eventId, status, checkedIn}`; não existe → `404 ticket_not_found`. O parceiro consulta qualquer ingresso pelo id (o contrato não tem dono; o id é aleatório e não sequencial).
- Compras do parceiro gravam `user_id = null`, `buyer_email` e `channel = 'partner'`: contam para lotação, painel, check-in e cancelamento porque tudo isso olha só `tickets.event_id`.
