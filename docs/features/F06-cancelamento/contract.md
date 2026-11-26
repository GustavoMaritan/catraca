# F06 — Cancelamento: contrato

## Pré-requisitos de ambiente

- Os de F04 e F05 (sessões, `KEY`, `H`, helpers `buy`, `ci`, `painel`), stack em modo padrão.
- Cenário: A cria/publica E3 (lotação 5, R$50). `T5`: compra API `...0003` (aprova em 30–40s). `T6`: compra API `...0001` (C6), esperar `confirmed`. Antes de 30s de T5, A cancela E3.

## Gates

- **G1** `./scripts/gates.sh` sai 0 (inclui `test/cancel.test.ts`).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| K01 | `curl -s -b a.txt -o /dev/null -w '%{http_code}' -X POST $BASE/organizador/eventos/<E3>/cancelar` | `303` |
| K02 | Em ≤10s: `GET /api/partner/tickets/<T6>` e `<T5>` | `refunded` e `cancelled` |
| K03 | Deslogado: vitrine sem E3; `GET /eventos/<E3>` → `404`; `curl -s -H "$H" $BASE/api/partner/events` sem E3 | conforme |
| K04 | `buy <E3> 4000000000000001` | `404 {"error":"event_not_available"}` |
| K05 | Participante: `POST /eventos/<E3>/comprar` | `404`, nada gravado |
| K06 | Gestão de E3 como A | sem `name="capacity"` (sem edição), sem botão Publicar/Cancelar, com "Evento cancelado" |
| K07 | `POST /organizador/eventos/<E3>` (editar) e `POST .../publicar` como A | `409`; `status` continua `cancelled` |
| K08 | Após 45s de T5: `GET /api/partner/tickets/<T5>` | ainda `cancelled` |
| K09 | `ci <E3> <C6>` | `Evento cancelado` |
| K10 | `painel <E3>` | Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita `R$ 0,00`, Estornados 1 |
| K11 | B: `POST /organizador/eventos/<E3>/cancelar` (ou em evento publicado de A) | `404`; evento de A segue publicado |
| K12 | Cancelar rascunho → `409`; cancelar de novo E3 → `409` | conforme |
| K13 | Corrida worker × cancelamento: `test/cancel.test.ts` "resposta tardia não muda status" e "cancelamento concorrente com confirmação" (G1) | nenhum ingresso fica `confirmed`/`declined` em evento cancelado |

## Manifesto de cobertura

| Critério | Itens |
|---|---|
| F06-C01 | K01, K06, K07, K12 |
| F06-C02 | K02 |
| F06-C03 | K08, K13 |
| F06-C04 | K11 |
| X09 (F06→F02) | K03, K06, K07 |
| X10 (F06→F03) | K02, K05, K08, K13 |
| X11 (F06→F04) | K02, K03, K04 |
| X12 (F06→F05) | K09, K10 |
