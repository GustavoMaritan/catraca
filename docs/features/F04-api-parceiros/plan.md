# F04 — API de parceiros: plano

1. Middleware de chave e handler de erro JSON do router.
2. `GET /api/partner/events` com agregação de ocupadas.
3. `POST /api/partner/events/:id/purchases` (validação → `purchases.buy`).
4. `GET /api/partner/tickets/:id`.
5. Testes HTTP: 401 nas três rotas, formato da listagem, rascunho fora da lista, 422/404/409 na ordem, rajada HTTP de 30 em lotação 5, consulta de ingresso, compra API ocupa vaga da vitrine.
6. Rodar contrato, abrir PR.
