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
