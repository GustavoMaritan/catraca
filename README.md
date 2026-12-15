# Catraca

Venda de ingressos para eventos pequenos: organizador cria e opera eventos, participante compra na vitrine e parceiros compram por API.

## Como rodar

Pré-requisitos: Linux/macOS (ou WSL), Docker com Compose v2, `bash` e `curl`.

```bash
./scripts/up.sh      # sobe banco + app com migrações e seed
./scripts/down.sh    # derruba tudo (dados ficam no volume; --volumes apaga)
./scripts/gates.sh   # typecheck + testes automatizados
```

O `up.sh` funciona a partir de um clone limpo: builda a imagem, sobe Postgres e app e só termina quando
`/health` responde. Migrações e seed rodam sozinhas no start do app (a seed é idempotente).
O `down.sh` remove tudo que a subida criou (containers e rede); o volume do banco fica, a menos que se passe `--volumes`.

## Endereços

| | Endereço |
|---|---|
| `$WEB` | http://localhost:3100 (`CATRACA_PORT` muda a porta) |
| `$API` | http://localhost:3100 (rotas em `/api/partner/...`) |

## API de parceiros

Toda chamada leva o header `X-Api-Key`. A chave de desenvolvimento é `catraca-parceiro-dev`
(trocar com a variável `PARTNER_API_KEY`). Sem chave ou chave errada: `401 {"error":"unauthorized"}`.

```bash
API=http://localhost:3100
H="X-Api-Key: catraca-parceiro-dev"

# eventos publicados
curl -s -H "$H" $API/api/partner/events
# [{"id":"evt_...","name":"...","startsAt":"2026-12-05T21:00:00-03:00","priceCents":10000,"availableSeats":2}]

# compra (responde na hora; o pagamento é confirmado depois)
curl -s -H "$H" -H 'Content-Type: application/json' -X POST $API/api/partner/events/<eventId>/purchases \
  -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'
# 202 {"ticketId":"tkt_...","code":"XXXXXXXX","status":"pending"}

# situação do ingresso
curl -s -H "$H" $API/api/partner/tickets/<ticketId>
# 200 {"ticketId":"tkt_...","code":"XXXXXXXX","eventId":"evt_...","status":"confirmed","checkedIn":false}
```

Erros da compra, nessa ordem: corpo inválido (campo faltando, e-mail mal formado, cartão sem 16 dígitos,
JSON quebrado) `422 {"error":"invalid_request"}`; evento inexistente, rascunho ou cancelado
`404 {"error":"event_not_available"}`; sem vaga `409 {"error":"sold_out"}`. Ingresso inexistente:
`404 {"error":"ticket_not_found"}`. A API divide a lotação com a vitrine.

Cartões do gateway simulado (pelo final): `0001` aprova em 2-5s, `0002` recusa em 2-5s,
`0003` aprova em 30-40s, `0004` recusa em 30-40s; qualquer outro recusa.

## Credenciais (seed)

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | org.a@catraca.dev | catraca123 |
| Organizador B | org.b@catraca.dev | catraca123 |
| Participante | participante@catraca.dev | catraca123 |

Chave da API de parceiros (`$KEY`): `catraca-parceiro-dev` (header `X-Api-Key`).

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| PRD (features, dependências, waves, critérios, fora de escopo) | [docs/prd.md](docs/prd.md) |
| Estado do projeto (status e relatório mais recente por feature) | [docs/state.json](docs/state.json) |
| Guia para agentes (comandos, regras, fluxo) | [AGENTS.md](AGENTS.md) ([CLAUDE.md](CLAUDE.md) aponta para ele) |
| F01 Fundação | [docs/features/F01-fundacao/](docs/features/F01-fundacao/) |
| F02 Eventos, vitrine e ocupação | [docs/features/F02-eventos/](docs/features/F02-eventos/) |
| F03 Compra, gateway e meus ingressos | [docs/features/F03-compras/](docs/features/F03-compras/) |
| F04 API de parceiros | [docs/features/F04-api-parceiros/](docs/features/F04-api-parceiros/) |
| F05 Check-in e painel | [docs/features/F05-checkin-painel/](docs/features/F05-checkin-painel/) |
| F06 Cancelamento | [docs/features/F06-cancelamento/](docs/features/F06-cancelamento/) |

Cada pasta de feature tem `spec.md`, `plan.md`, `contract.md` e `evaluations/` (um arquivo por avaliação, nunca editado depois do commit).

PRs por feature: [F01 #1](https://github.com/GustavoMaritan/catraca/pull/1), [F02 #2](https://github.com/GustavoMaritan/catraca/pull/2),
[F03 #3](https://github.com/GustavoMaritan/catraca/pull/3), [F06 #6](https://github.com/GustavoMaritan/catraca/pull/6).
**Wave paralela (W4):** [F04 #5](https://github.com/GustavoMaritan/catraca/pull/5) e [F05 #4](https://github.com/GustavoMaritan/catraca/pull/4),
cada uma na sua branch/worktree; o primeiro commit de cada PR é anterior ao último commit do outro.

## Decisões

- **Stack:** Node 22 + TypeScript + Express, HTML montado no servidor (o brief pede recarregar, não tempo real) e Postgres 16, tudo em Docker Compose. A máquina do avaliador só precisa de Docker; Node fica dentro da imagem. Duas dependências de runtime (`express`, `pg`).
- **R07 sob concorrência:** a compra roda numa transação que faz `SELECT ... FOR UPDATE` na linha do evento antes de contar as ocupadas e inserir o ingresso. Compras do mesmo evento entram em fila nesse lock, então duas nunca leem a mesma contagem. Edição de lotação e cancelamento usam o mesmo lock. Prova: `test/purchases.test.ts` e `test/partner.test.ts` disparam 30 compras simultâneas em lotação 5 (exatamente 5 ok e 25 `sold_out`, repetido), e o contrato da F04 repete isso por HTTP com `xargs -P 30`.
- **Gateway assíncrono:** na compra o gateway simulado decide resultado e prazo (pelo final do cartão) e isso fica gravado no ingresso; a resposta HTTP sai na hora com `pending`. Um worker dentro do app aplica as respostas vencidas a cada 100ms com `UPDATE ... WHERE status = 'pending'`. Como só mexe em pendentes, resposta que chega depois de um cancelamento não muda nada; como o prazo está no banco, um restart não perde respostas.
- **Cancelamento:** muda o evento e os ingressos na mesma transação, com uma única instrução para os ingressos (confirmado vira estornado, pendente vira cancelado). Se o worker confirmar um pendente ao mesmo tempo, o Postgres reavalia a linha e ela vira estornada.
- **Isolamento da avaliação:** cada feature foi avaliada contra o próprio contrato por um agente separado do implementador, com contexto novo, numa cópia isolada da stack (`COMPOSE_PROJECT_NAME` e `CATRACA_PORT` próprios; o compose não fixa nomes de container nem publica a porta do banco). O relatório registra data, commit, ferramenta, modelo e a evidência de cada item.
- **Fuso:** horário de Brasília fixo (-03:00). Dinheiro sempre em centavos; o preço vigente é copiado para o ingresso na compra.
