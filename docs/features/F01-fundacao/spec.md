# F01 — Fundação: spec

PRD: `docs/prd.md` (F01-C01..C05, X01, X02). Wave 1. Não consome nada; é a base de todas as outras.

## Decisões técnicas

- **Stack:** Node 22 + TypeScript + Express 4, HTML montado no servidor com template strings (sem framework de front: o brief pede recarregar, não tempo real). Postgres 16 via `pg`. Só duas dependências de runtime.
- **Containers:** `db` (postgres:16-alpine) e `app` (node:22-alpine, build multi-etapa). Compose com `name: catraca`, sem `container_name` fixo, para poder rodar uma segunda cópia com `COMPOSE_PROJECT_NAME` diferente (usado pela avaliação). Banco **não** publica porta no host: o app fala com ele pela rede do compose. App publica `${CATRACA_PORT:-3100}`.
- **Subida:** no start o app roda migrações (`db/migrations/*.sql`, em ordem, registradas em `schema_migrations`, cada uma numa transação com `pg_advisory_xact_lock`), depois a seed, depois sobe o worker e o HTTP. `scripts/up.sh` = `docker compose up -d --build` + espera `/health`. O healthcheck do banco é por TCP: no primeiro boot a imagem do Postgres sobe um servidor temporário só no socket e o desliga em seguida, e um `pg_isready` local dava como pronto cedo demais. O app ainda espera o banco aceitar conexão (`waitForDb`).
- **Seed idempotente:** `INSERT ... ON CONFLICT (email) DO NOTHING` para:
  - Organizador A — `org.a@catraca.dev` / `catraca123`
  - Organizador B — `org.b@catraca.dev` / `catraca123`
  - Participante — `participante@catraca.dev` / `catraca123`
- **Senhas:** `crypto.scrypt` com salt aleatório (`scrypt$salt$hash`), comparação com `timingSafeEqual`. Sem dependência nativa.
- **Sessão:** token aleatório (32 bytes hex) em cookie `sid` HttpOnly, SameSite=Lax, guardado na tabela `sessions` (sobrevive a restart do app). Logout apaga a linha.
- **Papéis:** `users.role` ∈ {`organizer`, `participant`}. Middleware `currentUser` carrega o usuário; `requireRole(role)` → visitante é redirecionado a `/entrar` (303), papel errado recebe 403.
- **IDs:** strings com prefixo (`usr_`, `evt_`, `tkt_`) + 10 caracteres base36 aleatórios.
- **Layout:** `page(title, body, user)` com cabeçalho (vitrine, entrar/sair, links por papel) e `esc()` para escapar HTML.
- **Gates:** `scripts/gates.sh` builda a imagem e roda `npm run gates` num container efêmero ligado ao mesmo Postgres, num banco separado `catraca_test` (recriado a cada execução). `gates` = `tsc --noEmit` + `node --test` (via `tsx`) com concorrência 1.
- **Derrubar:** `scripts/down.sh` = `docker compose down --remove-orphans` (mantém o volume; `--volumes` apaga os dados).

## Rotas

| Método | Rota | Quem |
|---|---|---|
| GET | `/health` | todos (`{"ok":true}`) |
| GET/POST | `/cadastro` | visitante (cria participante) |
| GET/POST | `/entrar` | visitante |
| POST | `/sair` | logado |
| GET | `/organizador` | organizador (lista vazia nesta feature; F02 preenche) |

## Esquema (001)

`users(id text pk, name, email unique, password_hash, role, created_at)`, `sessions(token pk, user_id fk, created_at)`.

## Erros de validação

Cadastro: nome obrigatório, e-mail com formato válido, senha ≥ 6. E-mail repetido → 422 "E-mail já cadastrado". Login inválido → 401 "E-mail ou senha inválidos".
