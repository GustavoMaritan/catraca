# F04 — API de parceiros: contrato

## Pré-requisitos de ambiente

- Os de F03, stack em modo padrão. `KEY=catraca-parceiro-dev`; `H="X-Api-Key: $KEY"`.
- Helper: `buy(){ curl -s -o /dev/null -w '%{http_code}\n' -H "$H" -H 'Content-Type: application/json' -X POST $BASE/api/partner/events/$1/purchases -d "{\"buyerEmail\":\"p@ex.com\",\"cardNumber\":\"$2\"}"; }`

## Gates

- **G1** `./scripts/gates.sh` sai 0 (inclui `test/partner.test.ts`).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| K01 | Nas 3 rotas (`GET /api/partner/events`, `POST /api/partner/events/x/purchases`, `GET /api/partner/tickets/x`): sem header e com `X-Api-Key: errada` | `401` e corpo exatamente `{"error":"unauthorized"}` (6 chamadas) |
| K02 | A cria E (rascunho, lotação 2, R$100); `curl -s -H "$H" $BASE/api/partner/events` | E ausente; `buy <E> 4000000000000001` → `404` |
| K03 | A publica E; listar | item `{"id":"evt_…","name":…,"startsAt":"…-03:00","priceCents":10000,"availableSeats":2}`; ids são strings |
| K04 | `curl -s -H "$H" ... -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'` | `202` `{"ticketId":"tkt_…","code":"XXXXXXXX","status":"pending"}` em < 1s |
| K05 | `GET /api/partner/tickets/<ticketId>` após 5s | `200` com `ticketId`, `code`, `eventId`, `status:"confirmed"`, `checkedIn:false`; `$PSQL "select user_id is null, channel from tickets where id='<id>'"` → `t|partner` |
| K06 | Ordem dos erros: `cardNumber:"123"` em evento inexistente → `422`; corpo sem `buyerEmail` → `422`; `buyerEmail:"ana"` → `422`; JSON quebrado → `422`; corpo válido em `evt_naoexiste` → `404 {"error":"event_not_available"}`; corpo válido em evento esgotado → `409 {"error":"sold_out"}` | conforme |
| K07 | Lotação compartilhada: E com 1 vaga; participante compra na vitrine (F03); `buy <E> ...0001` | `409 sold_out`; `/eventos/<E>` mostra `Ingressos esgotados` |
| K08 | Rajada: E4 publicado (lotação 5, R$10); `seq 30 \| xargs -P 30 -I{} curl -s -o /dev/null -w '%{http_code}\n' -H "$H" -H 'Content-Type: application/json' -X POST $BASE/api/partner/events/<E4>/purchases -d '{"buyerEmail":"r@ex.com","cardNumber":"4000000000000001"}' \| sort \| uniq -c` | `5 202` e `25 409`; listagem `availableSeats: 0`; repetir com E5 → mesmo resultado |
| K09 | `GET /api/partner/tickets/tkt_naoexiste` | `404 {"error":"ticket_not_found"}` |
| K11 | Id malformado: `GET /api/partner/tickets/a%00`; compra válida em `/events/evt%00/purchases`; `buyerEmail:"a\u0000@ex.com"` | `404 ticket_not_found`; `404 event_not_available`; `422 invalid_request` |
| K10 | Após a recusa de um `...0004` (≥45s) a listagem devolve a vaga | `availableSeats` sobe 1 |

## Manifesto de cobertura

| Critério | Itens |
|---|---|
| F04-C01 | K01 |
| F04-C02 | K02, K03 |
| F04-C03 | K04, K05 |
| F04-C04 | K06, K07, K08, K11 |
| F04-C05 | K05, K09, K11 |
| X05 (F04→F02) | K02, K03 |
| X06 (F04→F03) | K07, K08, K10 |
