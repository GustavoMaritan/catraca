# F05 — Check-in e painel: plano

1. `checkin/service.ts` com a ordem do R10 e lock no ingresso.
2. `panel/service.ts` com a query agregada.
3. Seções "Check-in" e "Painel" na gestão + rota `POST /organizador/eventos/:id/checkin`.
4. Testes: as 5 mensagens (cancelado simulado direto no banco, já que o cancelamento é F06), código de outro evento, check-in não muda status, receita com preço alterado, estornado fora da receita, outro organizador 404.
5. Rodar contrato, abrir PR.
