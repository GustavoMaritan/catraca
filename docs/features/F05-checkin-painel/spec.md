# F05 — Check-in e painel: spec

PRD: F05-C01..C04, X07, X08. Wave 4 (paralela com F04). Consome F02 (`getOwned`, seções da página de gestão, `seats`) e F03 (status e `price_cents` dos ingressos).

## Decisões técnicas

### Check-in (`checkin.run(eventId, code)`, R10)

- Código normalizado: `trim().toUpperCase()`.
- Transação: `SELECT e.status FROM events WHERE id = $1` e `SELECT ... FROM tickets WHERE code = $2 AND event_id = $1 FOR UPDATE` (o lock evita dois check-ins simultâneos do mesmo código liberarem a entrada duas vezes).
- Ordem fixa, primeira verdadeira vence:
  1. ingresso não encontrado para este evento → `Ingresso inválido para este evento` (código inexistente e código de outro evento caem aqui, sem distinção);
  2. evento `cancelled` → `Evento cancelado`;
  3. status ≠ `confirmed` → `Ingresso não confirmado`;
  4. `checked_in` → `Ingresso já utilizado`;
  5. senão `UPDATE tickets SET checked_in = true, checked_in_at = now()` → `Entrada liberada`.
- Retorna `{ outcome, message }` (`outcome` ∈ `invalid`, `event_cancelled`, `not_confirmed`, `already_used`, `ok`). Status do ingresso nunca muda no check-in.
- O formulário continua visível em evento cancelado (o brief permite trocar o campo pela mensagem; mantive o campo e a resposta é `Evento cancelado` — a regra 1 ainda vale para código inválido).

### Painel (`panel.forEvent(event)`, R12)

Uma query agregada em `tickets` do evento:

| Indicador | Cálculo |
|---|---|
| Confirmados | `count(*) filter (status = 'confirmed')` (inclui check-in) |
| Pendentes | `filter (status = 'pending')` |
| Check-ins | `filter (status = 'confirmed' and checked_in)` |
| Vagas disponíveis | `seats.available` (R05; 0 se cancelado) |
| Receita | `sum(price_cents) filter (status = 'confirmed')` — preço gravado na compra |
| Estornados | `filter (status = 'refunded')` |

Receita formatada `R$ 350,00`. Estornado, recusado, cancelado e pendente nunca entram na receita.

### Página de gestão

Duas seções registradas na lista de seções da gestão (F02): "Check-in" (formulário `code` → `POST /organizador/eventos/:id/checkin`, resultado em `#checkin-resultado`) e "Painel" (`<dl id="painel">` com `data-k` por indicador). Ambas atrás de `requireRole('organizer')` + `getOwned` (R13): outro organizador recebe 404.
