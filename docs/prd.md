# PRD — Catraca

Venda de ingressos para eventos pequenos: organizador cria e opera eventos, participante compra na vitrine, parceiro compra pela API. Este PRD parte do brief (R01–R13) e da lição da primeira tentativa: as features funcionavam sozinhas e quebravam juntas (evento cancelado deixava entrar, painel somava estorno como receita, show de 100 lugares vendeu 112). Por isso cada dependência entre features tem pelo menos um critério de aceite cross-feature, e todo critério é verificável de ponta a ponta (HTTP/UI + banco).

## 1. Escopo central

- Vitrine pública com eventos publicados e não cancelados.
- Conta de participante (cadastro, login, logout), compra de 1 ingresso por vez e "Meus ingressos".
- Área do organizador (contas da seed): criar, editar, publicar e cancelar eventos; página de gestão por evento com check-in e painel.
- API de parceiros com chave (`X-Api-Key`), contrato fixo do brief.
- Gateway de pagamento simulado, assíncrono, com atrasos por final de cartão.
- Garantia de lotação sob compras simultâneas (R07).

## 2. Usuários e status

| Papel | Como entra | Pode |
|---|---|---|
| Visitante | sem login | ver vitrine e página do evento |
| Participante | cadastro próprio | comprar, ver os próprios ingressos |
| Organizador | seed (sem cadastro) | operar só os próprios eventos |
| Parceiro | `X-Api-Key` | listar eventos, comprar, consultar ingresso |

Status do ingresso (UI / API): pendente `pending`, confirmado `confirmed`, recusado `declined`, cancelado `cancelled`, estornado `refunded`. Check-in é o campo `checkedIn`, não um status.

Status do evento: `draft` (rascunho) → `published` (publicado) → `cancelled` (cancelado, terminal).

## 3. Restrições negativas (o que o sistema nunca faz)

- Nunca deixa ocupadas (pendentes + confirmados) passarem da lotação, nem sob rajada de compras simultâneas.
- Nunca muda o status de um ingresso cancelado/estornado por causa de resposta tardia do gateway.
- Nunca mostra dados de um evento para quem não é o organizador dono (nem por URL direta).
- Nunca conta estornado, recusado, cancelado ou pendente como receita.
- Nunca cria ingresso quando o cartão não tem 16 dígitos.
- Nunca vende, lista ou permite editar evento cancelado; cancelamento não tem volta.

## 4. Features

| ID | Feature | Wave | Depende de |
|---|---|---|---|
| F01 | Fundação: app, banco, seed, contas e sessões | 1 | — |
| F02 | Eventos do organizador, vitrine e ocupação | 2 | F01 |
| F03 | Compra na vitrine, gateway simulado e "Meus ingressos" | 3 | F01, F02 |
| F04 | API de parceiros | 4 | F02, F03 |
| F05 | Check-in e painel do evento | 4 | F02, F03 |
| F06 | Cancelamento de evento | 5 | F02, F03, F04, F05 |

F01 é a foundation feature: sem ela nenhuma outra sobe.

### 4.1 Provides / consumes

| Feature | Provides (interface que outras usam) | Consumes |
|---|---|---|
| F01 | `db` (pool + `withTx`), migrações SQL automáticas, tabelas `users`/`sessions`, `currentUser` (middleware), `requireRole('organizer' \| 'participant')`, layout `page()`, seed (2 organizadores + 1 participante), scripts `up`/`down`/`gates` | — |
| F02 | tabelas `events` e `tickets` (esquema), `seats.occupied/available(eventId)` (R05), `events.listPublic()` (R02), `events.getOwned(orgId, eventId)` (R13), página de gestão `/organizador/eventos/:id` com seções extensíveis, vitrine `/` e `/eventos/:id` | F01: `db`, `requireRole`, `currentUser`, `page()` |
| F03 | `buy({eventId, cardNumber, channel, buyerEmail, userId})` → ingresso pendente ou erro `invalid_card` / `event_not_available` / `sold_out`; `charge(cardNumber)`; worker `resolveDue()`; `findTicket(id)`; códigos únicos; `/meus-ingressos` | F01: sessão de participante; F02: `events`, `tickets`, `seats`, `listPublic` |
| F04 | `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id` | F02: `listPublic`, `seats.available`; F03: `buy`, `findTicket` |
| F05 | `checkin.run(eventId, code)` (R10), `panel.forEvent(eventId)` (R12), seções "Check-in" e "Painel" na gestão | F02: `getOwned`, página de gestão, `seats`; F03: status dos ingressos, preço gravado por ingresso |
| F06 | `cancelEvent(orgId, eventId)` (R11), bloqueio de edição/republicação | F02: status do evento, gestão; F03: transições de ingresso e worker; F04: listagem/compra da API; F05: mensagem `Evento cancelado` e Estornados no painel |

### 4.2 Grafo de dependências

O grafo mostra as dependências diretas de regra de negócio. O que F04, F05 e F06 usam da F01 (`db`, `requireRole`, `page()`) já chega por F02 e F03, e é exercitado pelos critérios X01 e X02; por isso não vira aresta própria.

```mermaid
graph LR
  F01[F01 Fundação] --> F02[F02 Eventos e vitrine]
  F01 --> F03[F03 Compra e gateway]
  F02 --> F03
  F02 --> F04[F04 API de parceiros]
  F03 --> F04
  F02 --> F05[F05 Check-in e painel]
  F03 --> F05
  F02 --> F06[F06 Cancelamento]
  F03 --> F06
  F04 --> F06
  F05 --> F06
```

### 4.3 Waves

| Wave | Features | Paralela? | Integração |
|---|---|---|---|
| W1 | F01 | não | PR na main |
| W2 | F02 | não | PR na main |
| W3 | F03 | não | PR na main |
| W4 | F04, F05 | **sim**, uma worktree por feature | um PR por feature, mergeados na main |
| W5 | F06 | não | PR na main |

F04 e F05 só consomem F02/F03 e não dependem uma da outra; tocam arquivos diferentes (rotas de API vs. página de gestão), então podem andar ao mesmo tempo.

## 5. Critérios de aceite por feature

Formato: ID — critério (regras do brief).

### F01 — Fundação
- **F01-C01** — Um único comando sobe banco + app a partir de clone limpo, com migrações e seed aplicadas, sem passo manual, inclusive no primeiro boot com o volume do banco vazio.
- **F01-C02** — A seed cria 2 organizadores e 1 participante; rodar a seed de novo (ou reiniciar o app) não duplica nem quebra nada.
- **F01-C03** — Participante cria conta com nome, e-mail e senha, entra e sai; e-mail repetido é rejeitado; senha não é guardada em texto puro.
- **F01-C04** — Não existe cadastro de organizador; organizador entra com credenciais da seed. Participante e visitante não acessam `/organizador` (R13).
- **F01-C05** — Um comando derruba tudo que a subida iniciou e um comando roda os gates (typecheck + testes automatizados).

### F02 — Eventos do organizador, vitrine e ocupação
- **F02-C01** — Organizador cria evento com nome, início, local, lotação (inteiro ≥1) e preço (reais >0); campos inválidos ou início no passado são rejeitados, na criação e na edição (R01).
- **F02-C02** — Evento nasce rascunho; rascunho não aparece na vitrine nem na página pública; publicado aparece (R02).
- **F02-C03** — Cada evento tem página de gestão com URL própria contendo editar e publicar, e espaço para check-in, painel e cancelar (R04).
- **F02-C04** — Organizador só vê/edita os próprios eventos; URL de gestão de evento de outro organizador responde 404 sem dados (R13).
- **F02-C05** — Vagas disponíveis = lotação − (pendentes + confirmados); em evento cancelado = 0 (R05). A vitrine mostra as disponíveis.
- **F02-C06** — Reduzir a lotação abaixo das ocupadas é rejeitado; mudar o preço não altera o preço de ingressos já comprados (R03).

### F03 — Compra na vitrine, gateway simulado e "Meus ingressos"
- **F03-C01** — Participante logado compra 1 ingresso na página do evento; o ingresso nasce pendente, já ocupa vaga, e a resposta não espera o gateway (R06).
- **F03-C02** — Cartão sem 16 dígitos é rejeitado antes de criar ingresso (gateway simulado).
- **F03-C03** — Gateway simulado: final 0001 aprova em 2–5s, 0002 recusa em 2–5s, 0003 aprova em 30–40s, 0004 recusa em 30–40s, outro recusa em 2–5s. Aprovou → confirmado; recusou → recusado e a vaga volta (R08).
- **F03-C04** — Sem vaga, a compra é recusada e a vitrine exibe **Ingressos esgotados** no lugar do botão de compra (R07).
- **F03-C05** — Ocupadas nunca passam da lotação, inclusive com 30 compras simultâneas em evento de lotação 5 (R07).
- **F03-C06** — Cada ingresso tem código único; "Meus ingressos" lista evento, status e código só do participante logado (R09).
- **F03-C07** — Visitante não compra (é mandado para o login).

### F04 — API de parceiros
- **F04-C01** — As três rotas exigem `X-Api-Key`; sem header ou chave errada → 401 `{"error":"unauthorized"}`.
- **F04-C02** — `GET /api/partner/events` lista só eventos publicados e não cancelados, no formato do contrato (ids string, `priceCents`, `availableSeats`, `startsAt` ISO com offset) (R02, R05).
- **F04-C03** — `POST .../purchases` válido → 202 `{"ticketId","code","status":"pending"}`, sem esperar o gateway; o ingresso não fica vinculado a conta de participante (R06, R09).
- **F04-C04** — Erros na ordem: corpo inválido 422 `invalid_request`; evento inexistente/rascunho/cancelado 404 `event_not_available`; sem vaga 409 `sold_out` (R07).
- **F04-C05** — `GET /api/partner/tickets/:id` → 200 com `ticketId`, `code`, `eventId`, `status`, `checkedIn`; inexistente 404 `ticket_not_found`.

### F05 — Check-in e painel
- **F05-C01** — Na página de gestão, o organizador informa um código e recebe a primeira situação verdadeira, em ordem: `Ingresso inválido para este evento`, `Evento cancelado`, `Ingresso não confirmado`, `Ingresso já utilizado`, `Entrada liberada` (R10).
- **F05-C02** — Check-in liberado marca `checkedIn` e não muda o status do ingresso.
- **F05-C03** — Painel mostra Confirmados (inclui com check-in), Pendentes, Check-ins, Vagas disponíveis (R05), Receita (soma dos confirmados pelo preço gravado na compra) e Estornados (R12).
- **F05-C04** — Check-in e painel só para o organizador dono do evento (R13).

### F06 — Cancelamento de evento
- **F06-C01** — Organizador cancela evento publicado; a ação é irreversível: depois disso o evento não pode ser editado nem republicado (R11).
- **F06-C02** — Em até 10s, confirmados viram estornados e pendentes viram cancelados (R11).
- **F06-C03** — Resposta do gateway que chega depois do cancelamento não muda o status (R11).
- **F06-C04** — Só o dono cancela; outro organizador recebe 404 (R13).

## 6. Critérios cross-feature (um ou mais por aresta do grafo)

| ID | Aresta | Critério | Regras |
|---|---|---|---|
| X01 | F02→F01 | Organizador da seed (F01) loga e cria evento (F02); participante da seed recebe 403 em `/organizador/eventos/novo`; visitante é mandado ao login. | R13 |
| X02 | F03→F01 | Participante cadastrado pela UI (F01) compra na vitrine (F03) e vê o ingresso em "Meus ingressos"; outro participante não vê esse ingresso. | R06, R09 |
| X03 | F03→F02 | Evento rascunho (F02) recusa compra na vitrine (F03); publicado aceita; compra pendente reduz `availableSeats` na vitrine; recusa do gateway devolve a vaga. | R02, R05, R08 |
| X04 | F03→F02 | Depois de compra a R$100, organizador muda preço para R$150 (F02): ingresso antigo mantém 10000 centavos; tentar reduzir lotação abaixo de ocupadas (pendentes da F03) é rejeitado. | R03 |
| X05 | F04→F02 | Rascunho não aparece em `GET /api/partner/events` e compra nele → 404; ao publicar aparece com `availableSeats` = lotação e `priceCents` correto. | R02, R05 |
| X06 | F04→F03 | Compra pela API conta na mesma lotação da vitrine: com 1 vaga e 1 compra web, a API recebe 409 `sold_out` e a vitrine mostra Ingressos esgotados; rajada de 30 compras paralelas pela API em lotação 5 → exatamente 5×202 e 25×409. | R06, R07 |
| X07 | F05→F02 | Organizador B não vê check-in nem painel do evento de A (404); visitante e participante também não. | R04, R13 |
| X08 | F05→F03 | Fluxo do avaliador: 2 confirmados a R$100 + preço muda para R$150 + 1 confirmado = Receita R$ 350,00; ingresso recusado (F03) no check-in → `Ingresso não confirmado`; código de outro evento → `Ingresso inválido para este evento`. | R10, R12 |
| X09 | F06→F02 | Evento cancelado sai da vitrine, a gestão não oferece edição e POST de edição/publicação é rejeitado. | R02, R11 |
| X10 | F06→F03 | Com T5 (aprovação em 30–40s) pendente e T6 confirmado, cancelar → T6 estornado e T5 cancelado em ≤10s; após 45s T5 continua cancelado; compra na vitrine do evento cancelado é recusada. | R05, R08, R11 |
| X11 | F06→F04 | Evento cancelado some de `GET /api/partner/events`, compra → 404 `event_not_available`, e `GET /api/partner/tickets/:id` mostra `refunded`/`cancelled`. | R02, R11 |
| X12 | F06→F05 | Check-in de ingresso (antes confirmado) de evento cancelado → `Evento cancelado`; painel do cancelado: Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 0,00, Estornados = nº de estornados. | R10, R11, R12 |

Cobertura das regras: R01 (F02-C01), R02 (F02-C02, F04-C02, X03, X05, X09, X11), R03 (F02-C06, X04), R04 (F02-C03, X07), R05 (F02-C05, F04-C02, X03, X05, X10), R06 (F03-C01, F04-C03, X02, X06), R07 (F03-C04, F03-C05, F04-C04, X06), R08 (F03-C03, X03, X10), R09 (F03-C06, F04-C03, X02), R10 (F05-C01, X08, X12), R11 (F06-C01..C03, X09–X12), R12 (F05-C03, X08, X12), R13 (F01-C04, F02-C04, F05-C04, F06-C04, X01, X07).

## 7. Fora de escopo

- Deploy, gateway real, e-mail e notificações.
- App mobile e design visual elaborado (HTML simples renderizado no servidor).
- Cadastro de organizador (contas só pela seed).
- Mais de 1 ingresso por compra, assentos marcados, cancelamento ou transferência pelo participante.
- Tempo real (recarregar a página basta).
- Fuso horário configurável: o sistema trabalha em horário de Brasília (-03:00) fixo.
- Recuperação de senha, CSRF e rate limit (anotado como dívida).

## 8. Decisões que valem para todas as features

- Uma aplicação Node/TypeScript (Express) servindo HTML no servidor e a API, mais Postgres; tudo em Docker Compose.
- R07: compra em transação com `SELECT ... FOR UPDATE` na linha do evento; contagem e inserção dentro do lock.
- Gateway: decisão e prazo calculados na compra e gravados no ingresso; um worker no processo aplica respostas vencidas com `UPDATE ... WHERE status = 'pending'`, o que torna inofensiva qualquer resposta que chegue depois de um cancelamento.
- Dinheiro sempre em centavos inteiros; o preço vigente é copiado para o ingresso na compra.
