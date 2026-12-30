# AGENTS.md — Catraca

Guia para quem (pessoa ou agente) implementa ou avalia features neste repositório.

## Comandos

| O quê | Comando |
|---|---|
| Subir tudo (banco + app, migrações e seed) | `./scripts/up.sh` |
| Derrubar tudo que a subida iniciou | `./scripts/down.sh` (`--volumes` apaga os dados) |
| Gates (typecheck + testes) | `./scripts/gates.sh` |
| Cópia paralela isolada | `COMPOSE_PROJECT_NAME=catraca-eval CATRACA_PORT=3101 ./scripts/up.sh` |

Pré-requisitos: Docker com Compose v2, `bash`, `curl`. No Windows, rodar tudo dentro do WSL.
App em `http://localhost:${CATRACA_PORT:-3100}`. O banco não publica porta; use `docker compose exec -T db psql -U catraca -d catraca`.

## Mapa dos artefatos

- `docs/prd.md` — PRD: features, dependências, waves, critérios de aceite (inclusive cross-feature).
- `docs/features/FNN-*/` — `spec.md`, `plan.md`, `contract.md` e `evaluations/` de cada feature.
- `docs/state.json` — status de cada feature e caminho do relatório de avaliação mais recente.
- `src/` — código (Express + TypeScript). `db/migrations/` — SQL aplicado em ordem no start.
- `test/` — testes de integração (`node:test`), rodam contra o banco `catraca_test`.

## Fluxo de trabalho

1. Pegar a próxima feature da wave atual em `docs/state.json` (respeitar o grafo do PRD).
2. Ler spec, plano e contrato da feature. O contrato é a definição de pronto.
3. Implementar numa branch `fNN-nome` (worktree própria quando a wave é paralela). Commits pequenos.
4. `./scripts/gates.sh` verde e itens do contrato conferidos localmente.
5. Abrir PR para `main`. Atualizar `docs/state.json` (`status`, `branch`, `pr`).
6. Avaliação por um agente **diferente do implementador**, com contexto limpo, contra o contrato.
   Relatório novo em `docs/features/FNN-*/evaluations/AAAA-MM-DD-HHMM.md`; nunca editar um relatório já commitado.
   Reprovou: corrigir e pedir nova avaliação (novo arquivo).
7. Aprovado: merge na `main`, `status: "done"` e `latestEvaluation` apontando para o relatório.

## Regras

- Não quebrar contratos de features já entregues: os gates rodam os testes de todas.
- Toda regra de lotação (R05/R07) passa pelo banco com trava (`select ... for update` no evento), nunca por contagem em memória.
- Mudança de esquema = nova migração numerada; nunca editar migração já mergeada.
- Entrada inválida é 4xx, nunca 500: id de rota passa por `isId()`, campo de formulário por `field()`.
- HTML só com `esc()` para valores do usuário. Rotas do organizador sempre filtram por dono (R13).
- Nada de segredo real no repo; o gateway é simulado e a chave de parceiro é de desenvolvimento.
- Portas: app 3100 (faixa 3100-3199 para cópias). Não parar containers que não são deste projeto.
