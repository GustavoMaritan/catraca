# F06 — Cancelamento: plano

1. `events.cancel()` com lock e instrução única para ingressos.
2. Bloquear `update`/`publish` de cancelado; ajustar a gestão (sem edição, faixa de cancelado).
3. Worker ignora eventos cancelados (defesa extra).
4. Rota `POST /organizador/eventos/:id/cancelar` + seção na gestão.
5. Testes: estorno/cancelamento, resposta tardia ignorada (fator de atraso pequeno), edição/publicação recusadas, some da vitrine e da API, compra 404, check-in `Evento cancelado`, painel do cancelado, outro organizador 404.
6. Rodar contrato, abrir PR.
