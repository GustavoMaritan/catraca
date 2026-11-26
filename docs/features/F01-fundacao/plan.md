# F01 — Fundação: plano

1. Esqueleto Node/TS: `package.json`, `tsconfig.json`, Express, `src/server.ts` com `/health`.
2. Dockerfile multi-etapa + `docker-compose.yml` (db com healthcheck, app dependente do db saudável).
3. `src/db.ts` (pool, `withTx`) e `src/migrate.ts` lendo `db/migrations`. Migração 001 (users, sessions).
4. Senhas (scrypt) e sessões; middlewares `currentUser` e `requireRole`.
5. Rotas de cadastro, login e logout com layout HTML.
6. Seed idempotente chamada no start.
7. Scripts `up.sh`, `down.sh`, `gates.sh`; testes de integração (cadastro/login/logout, seed 2x, acesso a `/organizador`).
8. Rodar contrato localmente (WSL) e abrir PR.
