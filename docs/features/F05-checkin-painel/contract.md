# F05 — Check-in e painel: contrato

## Pré-requisitos de ambiente

- Os de F03 (sessões A, B, participante, participante novo `n.txt`, `PSQL`), stack em modo padrão.
- Helper: `ci(){ curl -s -b a.txt -X POST $BASE/organizador/eventos/$1/checkin -d "code=$2" | grep -o '<p id="checkin-resultado">[^<]*' ; }`
- Helper: `painel(){ curl -s -b a.txt $BASE/organizador/eventos/$1 | tr -d '\n' | grep -o '<dl id="painel">.*</dl>' ; }`
- Cenário do fluxo: E1 de A (lotação 2, R$100) publicado; participante novo compra com `...0001` (C1); compra API (F04) ou vitrine com `...0004`/`...0002` gera um recusado (C2); depois de recusado, outra compra `...0001` (T3); A muda preço para 150 e lotação 3; compra `...0001` (T4).
  Na ausência da F04 na branch, as compras são feitas pela vitrine com participantes diferentes.

## Gates

- **G1** `./scripts/gates.sh` sai 0 (inclui `test/checkin-panel.test.ts`).

## Itens verificáveis

| Item | Como verificar | Esperado |
|---|---|---|
| K01 | Após T4 confirmado: `painel <E1>` | Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita `R$ 350,00`, Estornados 0 |
| K02 | `ci <E1> <C1>` | `Entrada liberada` |
| K03 | `ci <E1> <C1>` de novo | `Ingresso já utilizado` |
| K04 | `ci <E1> <C2>` (recusado) | `Ingresso não confirmado` |
| K05 | `ci <E1> ZZZZZZZZ` | `Ingresso inválido para este evento` |
| K06 | `painel <E1>` | Check-ins 1, Confirmados continua 3 |
| K07 | `$PSQL "select status, checked_in from tickets where code='<C1>'"` | `confirmed|t` |
| K08 | Código de outro evento: B cria/publica E2 e alguém compra (C3); `ci <E1> <C3>` como A | `Ingresso inválido para este evento` |
| K09 | Código em minúsculas/com espaços (`ci <E1> " c1 "`) para um confirmado ainda sem check-in | tratado como o mesmo código |
| K10 | Ordem com evento cancelado: `test/checkin-panel.test.ts` "evento cancelado" (marca o evento como `cancelled` no banco): código válido confirmado → `Evento cancelado`; código inexistente → `Ingresso inválido para este evento` | conforme (rodado pelo G1) |
| K11 | Receita só com confirmados: teste "receita ignora estornado, recusado e pendente" (G1) | soma só de `confirmed` |
| K12 | B: `GET /organizador/eventos/<E1>` e `POST /organizador/eventos/<E1>/checkin -d code=<C1>` | `404` nas duas, sem dados de E1 |
| K13 | Visitante e participante da seed no `GET` da gestão de E1 | `303` para `/entrar` e `403`, sem o nome do evento |

## Manifesto de cobertura

| Critério | Itens |
|---|---|
| F05-C01 | K02, K03, K04, K05, K08, K09, K10 |
| F05-C02 | K07 |
| F05-C03 | K01, K06, K11 |
| F05-C04 | K12, K13 |
| X07 (F05→F02) | K12, K13 |
| X08 (F05→F03) | K01, K04, K08 |
