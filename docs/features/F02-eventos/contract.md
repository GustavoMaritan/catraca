# F02 — Eventos: contrato

## Pré-requisitos de ambiente

- Os de F01 e a stack no ar (`./scripts/up.sh`). `BASE=http://localhost:${CATRACA_PORT:-3100}`.
- Sessões: `curl -s -c a.txt -X POST $BASE/entrar -d 'email=org.a@catraca.dev&password=catraca123'` (A), idem `b.txt` com `org.b@catraca.dev`, `p.txt` com `participante@catraca.dev`.
- `FUT=$(date -d '+30 days' +%Y-%m-%dT20:00)` (no macOS: `date -v+30d +%Y-%m-%dT20:00`); `ONTEM=$(date -d '-1 day' +%Y-%m-%dT20:00)`.
- `PSQL='docker compose exec -T db psql -U catraca -d catraca -tAc'`.

## Gates

- **G1** `./scripts/gates.sh` sai 0 (inclui `test/events.test.ts`).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| K01 | A: `curl -s -b a.txt -D - -o /dev/null -X POST $BASE/organizador/eventos -d "name=E1&startsAt=$FUT&venue=Porao&capacity=2&price=100"` | `303`, `Location: /organizador/eventos/evt_...` |
| K02 | `$PSQL "select status, capacity, price_cents from events where name='E1'"` | `draft|2|10000` |
| K03 | Criar com `startsAt=$ONTEM` | `422` com mensagem de data no futuro; nenhum evento criado |
| K04 | Criar com `capacity=0`, `capacity=1.5`, `price=0`, `price=-1`, `name=` (um por vez) | `422` em todos |
| K05 | Deslogado: `curl -s $BASE/ \| grep -c E1` e `curl -s -o /dev/null -w '%{http_code}' $BASE/eventos/<id E1>` | `0` e `404` |
| K06 | `GET /organizador/eventos/<id>` como A | `200`; HTML com formulário de edição (`name="capacity"`), botão Publicar e seções da gestão |
| K07 | `POST /organizador/eventos/<id>/publicar` como A, depois vitrine deslogado | `303`; vitrine contém E1 e "2 vagas disponíveis" (ou similar com o número 2) |
| K08 | Como B: `GET /organizador` não contém E1; `GET /organizador/eventos/<id E1>`; `POST /organizador/eventos/<id E1>` com dados válidos; `POST .../publicar` | sem E1; `404`, `404`, `404`; corpo sem o nome E1 |
| K09 | Editar com `startsAt=$ONTEM` | `422` |
| K10 | Inserir 2 ingressos pendentes em E1 direto no banco (`insert into tickets ... status 'pending'`) e editar com `capacity=1` | `422` "Lotação menor que as vagas ocupadas"; `capacity` continua 2 |
| K11 | Editar `price=150&capacity=3` | `303`; `events.price_cents=15000`, `capacity=3`; os ingressos já inseridos mantêm `price_cents=10000` |
| K12 | Vagas: E1 com capacidade 3 e 2 pendentes → vitrine mostra 1 vaga; marcar `status='cancelled'` num evento de teste → disponíveis 0 (`test/events.test.ts` "available is zero for cancelled") | conforme |
| K14 | Criar com `price=30000000` e com `price=21474836,47` | `422` "Preço máximo" e `303` |
| K15 | `GET /eventos/evt%00` e, como A, `GET /organizador/eventos/a%00` | `404` nas duas |
| K13 | Participante da seed: `GET /organizador/eventos/novo` → `403`; visitante → `303` para `/entrar` (X01) | conforme |

## Manifesto de cobertura

| Critério | Itens |
|---|---|
| F02-C01 | K01, K02, K03, K04, K09, K14 |
| F02-C02 | K02, K05, K07 |
| F02-C03 | K06 |
| F02-C04 | K08, K15 |
| F02-C05 | K07, K12 |
| F02-C06 | K10, K11 |
| X01 (F02→F01) | K01, K13 |
