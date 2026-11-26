# F06 — Cancelamento de evento: spec

PRD: F06-C01..C04, X09, X10, X11, X12. Wave 5. Consome F02 (status, gestão, edição), F03 (transições e worker do gateway), F04 (listagem/compra da API) e F05 (check-in e painel).

## Decisões técnicas

- `events.cancel(orgId, eventId)` numa transação:
  1. `SELECT ... FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE` — mesmo lock das compras (F03) e da edição (F02); nenhuma compra entra no meio.
  2. Só `published` pode ser cancelado. Rascunho → 409 "Só eventos publicados podem ser cancelados"; já cancelado → 409.
  3. `UPDATE events SET status = 'cancelled', cancelled_at = now()`.
  4. **Uma única instrução** para os ingressos:
     `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END, resolved_at = now() WHERE event_id = $1 AND status IN ('pending','confirmed')`.
     Em uma instrução só, se o worker do gateway confirmar um pendente ao mesmo tempo, o Postgres reavalia a linha com a versão nova (READ COMMITTED) e ela vira `refunded`; com duas instruções separadas um pendente podia ser confirmado entre elas e escapar.
- Acontece na própria requisição, então "em até 10s" fica em milissegundos.
- **Resposta tardia do gateway:** o worker só atualiza `status = 'pending'`; ingressos cancelados/estornados não são tocados. Por segurança o worker também ignora ingressos de eventos cancelados (`AND event_id NOT IN (select id from events where status='cancelled')`).
- **Irreversível:** `update()` e `publish()` da F02 passam a recusar evento cancelado (409 "Evento cancelado não pode ser alterado"); a gestão de evento cancelado não renderiza formulário de edição nem botões publicar/cancelar, só a faixa "Evento cancelado", check-in e painel.
- Vitrine, página pública, API e compras já filtram `status = 'published'` (F02/F03/F04), então o cancelado some de tudo sem código novo — os critérios X09/X11 provam isso.
- Disponíveis = 0 no cancelado (F02 `seats.available`), refletido no painel (F05).
- Botão "Cancelar evento" na gestão (POST `/organizador/eventos/:id/cancelar`) com `onclick=confirm()`; dono apenas (outro → 404).
