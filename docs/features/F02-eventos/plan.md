# F02 — Eventos: plano

1. Migração 002 (`events`, `tickets`).
2. Utilitários de dinheiro (`parseReais`, `formatBRL`) e de data (`parseLocal`, `formatLocal`, `isoOffset`), com testes unitários.
3. `events/service.ts`: validar, criar, editar com lock + checagem de ocupadas, publicar, `getOwned`, `listPublic`, `listByOrganizer`.
4. `events/seats.ts` (R05).
5. Rotas e views do organizador (lista, novo, gestão com seções, editar, publicar).
6. Vitrine `/` e `/eventos/:id`.
7. Testes de integração: criação válida/inválida, data passada, rascunho fora da vitrine, publicar, outro organizador 404, lotação abaixo das ocupadas (inserindo pendentes direto no banco, pois a compra é F03), preço novo não muda ingresso existente.
8. Rodar contrato e abrir PR.
