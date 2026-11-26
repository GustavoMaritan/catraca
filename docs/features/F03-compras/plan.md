# F03 — Compras: plano

1. `gateway.ts`: regra por final do cartão, fator de atraso, testes unitários dos intervalos.
2. `codes.ts`: gerador de código de 8 caracteres.
3. `purchases/service.ts`: `buy()` com transação + `FOR UPDATE`, retry de código.
4. Worker `resolveDue()` + start/stop no `server.ts`.
5. Página do evento com formulário/esgotado; rota de compra; `/meus-ingressos`.
6. Testes: rajada de 30 (5 repetições), cartão inválido não grava, rascunho recusa, aprovação/recusa pelo worker com fator 0.01, recusa devolve vaga, meus ingressos isolado por participante, preço gravado.
7. Rodar contrato, abrir PR.
