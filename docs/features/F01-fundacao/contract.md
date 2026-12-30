# F01 — Fundação: contrato

## Pré-requisitos de ambiente

- Linux/macOS (ou WSL) com Docker + Compose v2, `curl`, `bash`.
- Porta `3100` livre (ou `CATRACA_PORT=<porta>`; para uma cópia paralela use também `COMPOSE_PROJECT_NAME=<nome>`).
- Nos comandos abaixo: `BASE=http://localhost:${CATRACA_PORT:-3100}`.

## Gates

- **G1** `./scripts/gates.sh` termina com código 0 (typecheck + testes).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| K01 | Clone limpo → `./scripts/up.sh` | sai 0; `curl -s $BASE/health` → `{"ok":true}` |
| K02 | `docker compose exec -T db psql -U catraca -d catraca -tAc "select role, count(*) from users group by role order by role"` | `organizer|2` e `participant|1` |
| K03 | `docker compose restart app` (repete seed) e K02 de novo | mesmos números; app volta saudável |
| K04 | `curl -s -c j -o /dev/null -w '%{http_code}' -X POST $BASE/cadastro -d 'name=Bia&email=bia@ex.com&password=segredo1'` | `303`; cookie `sid` em `j` |
| K05 | Repetir K04 com o mesmo e-mail | `422` e corpo com `E-mail já cadastrado` |
| K06 | `psql ... -tAc "select password_hash from users where email='bia@ex.com'"` | começa com `scrypt$`, não contém `segredo1` |
| K07 | `curl -s -c j2 -X POST $BASE/entrar -d 'email=org.a@catraca.dev&password=catraca123' -o /dev/null -w '%{http_code}'` e `curl -s -b j2 $BASE/organizador -o /dev/null -w '%{http_code}'` | `303`, depois `200` |
| K08 | Login com senha errada | `401` com `E-mail ou senha inválidos` |
| K09 | `curl -s -b j -X POST $BASE/sair -o /dev/null -w '%{http_code}'` e depois `curl -s -b j $BASE/meus-ingressos -o /dev/null -w '%{http_code}'` ou `/organizador` | `303`; sessão não vale mais (redireciona para `/entrar`) |
| K10 | Visitante: `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' $BASE/organizador` | `303 .../entrar` |
| K11 | Participante da seed logado: `GET /organizador` | `403` |
| K12 | Não existe cadastro de organizador: `grep -c organizer` na rota `/cadastro` (src) só cria `participant`; `POST /cadastro` com `role=organizer` cria participante | papel do novo usuário = `participant` |
| K13 | `./scripts/down.sh`; `docker compose ps -q` vazio; `curl $BASE/health` falha | nenhum container do projeto, porta sem resposta |
| K14 | `./scripts/up.sh` de novo | sobe sem erro; login da seed (K07) funciona |
| K15 | `git ls-files -s scripts` num clone | os três scripts com modo `100755` (rodam com `./` sem `chmod`) |
| K16 | 5 vezes seguidas: `./scripts/down.sh --volumes` e `./scripts/up.sh` | `up.sh` sai 0 nas 5, com o volume do banco vazio |
| K17 | `curl -s -o /dev/null -w '%{http_code}' --cookie 'sid=%E0%A4%A' $BASE/` e `$BASE/eventos/%E0%A4%A` | `200` e `400` (nunca `500`) |

## Manifesto de cobertura

| Critério (PRD) | Itens |
|---|---|
| F01-C01 | K01, K14, K15, K16 |
| F01-C02 | K02, K03 |
| F01-C03 | K04, K05, K06, K08, K09, K17 |
| F01-C04 | K07, K10, K11, K12 |
| F01-C05 | K13, G1 |
