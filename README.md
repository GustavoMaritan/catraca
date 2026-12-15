# Catraca

Venda de ingressos para eventos pequenos: organizador cria e opera eventos, participante compra na vitrine e parceiros compram por API.

## Como rodar

Pré-requisitos: Linux/macOS (ou WSL), Docker com Compose v2, `bash` e `curl`.

```bash
./scripts/up.sh      # sobe banco + app com migrações e seed
./scripts/down.sh    # derruba tudo (dados ficam no volume; --volumes apaga)
./scripts/gates.sh   # typecheck + testes automatizados
```

## Endereços

- Web: http://localhost:3100 (`CATRACA_PORT` muda a porta)
- API de parceiros: http://localhost:3100/api/partner (chave de dev `catraca-parceiro-dev`)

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

## Mapa dos artefatos

- PRD: [docs/prd.md](docs/prd.md)
- Features (spec, plano, contrato, avaliações): [docs/features/](docs/features/)
- Estado do projeto: [docs/state.json](docs/state.json)
- Guia para agentes: [AGENTS.md](AGENTS.md)
