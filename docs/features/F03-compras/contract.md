# F03 — Compras: contrato

## Pré-requisitos de ambiente

- Os de F02 (sessões A, participante, `FUT`, `PSQL`) com a stack no ar em **modo padrão** (`GATEWAY_DELAY_FACTOR` não definido).
- Participante novo: `curl -s -c n.txt -X POST $BASE/cadastro -d "name=Novo&email=novo$RANDOM@ex.com&password=segredo1"`.
- Evento publicado por A com lotação 2 e preço 100 (`EV`), via rotas da F02.

## Gates

- **G1** `./scripts/gates.sh` sai 0 (inclui `test/purchases.test.ts` com a rajada de 30 × 5 repetições).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| K01 | Novo participante: `curl -s -b n.txt -o /dev/null -w '%{http_code} %{time_total}' -X POST $BASE/eventos/$EV/comprar -d cardNumber=4000000000000001` | `303` em < 1s |
| K02 | Logo depois: `curl -s -b n.txt $BASE/meus-ingressos` | E1 com `pendente` e um código de 8 caracteres |
| K03 | Recarregar em ≤5s | `confirmado` |
| K04 | `cardNumber=123` e `cardNumber=40000000000000011` | `422` "Cartão inválido"; `$PSQL "select count(*) from tickets where event_id='$EV'"` não muda |
| K05 | Compra com `...0002` em evento com vaga; ver ocupação na vitrine logo após e depois de 6s | vitrine mostra 1 vaga a menos; após recusa (`recusado` em meus ingressos) a vaga volta |
| K06 | Esgotar o evento (2 compras `...0001`) e abrir `/eventos/$EV` como participante | HTML contém `Ingressos esgotados` e não contém o formulário `cardNumber` |
| K07 | `POST /eventos/$EV/comprar` com o evento esgotado | `409`, corpo com `Ingressos esgotados`, nenhum ingresso novo |
| K08 | Gateway lento: `...0003` → `pendente` por > 25s e `confirmado` até 40s; `...0004` → `recusado` até 40s | conforme |
| K09 | `$PSQL "select count(*), count(distinct code) from tickets"` | números iguais (códigos únicos) |
| K10 | Outro participante (seed) em `/meus-ingressos` | não vê os ingressos do participante novo |
| K11 | Visitante: `POST /eventos/$EV/comprar` | `303` para `/entrar`; nenhum ingresso criado |
| K12 | Evento rascunho: `POST /eventos/<rascunho>/comprar` como participante | `404`; nada gravado |
| K13 | Rajada: `test/purchases.test.ts` "30 compras simultâneas em lotação 5" (rodado pelo G1) | 5 ok, 25 `sold_out`, 5 linhas no banco, nas 5 repetições |
| K14 | Preço: comprar a R$100, A muda preço para 150 (F02), comprar de novo; `$PSQL "select price_cents from tickets where event_id='$EV' order by created_at"` | `10000` e depois `15000`; edição de lotação abaixo das ocupadas → `422` |

## Manifesto de cobertura

| Critério | Itens |
|---|---|
| F03-C01 | K01, K02 |
| F03-C02 | K04 |
| F03-C03 | K03, K05, K08 |
| F03-C04 | K06, K07 |
| F03-C05 | K13 |
| F03-C06 | K02, K09, K10 |
| F03-C07 | K11 |
| X02 (F03→F01) | K01, K02, K10 |
| X03 (F03→F02) | K05, K12 |
| X04 (F03→F02) | K14 |
