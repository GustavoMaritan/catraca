import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.GATEWAY_DELAY_FACTOR = '0.01';

import { one, query } from '../src/db';
import { cancelEvent } from '../src/events/service';
import { newId } from '../src/ids';
import { partnerKey } from '../src/partner/key';
import { newCode } from '../src/purchases/codes';
import { buy } from '../src/purchases/service';
import { resolveDue, startWorker, stopWorker } from '../src/purchases/worker';
import { Browser, freshDb, startServer, TestServer } from './helpers';

let srv: TestServer;
let orgA: string;
let A: Browser;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  await freshDb();
  srv = await startServer();
  startWorker(20);
  orgA = (await one<{ id: string }>(`select id from users where email = 'org.a@catraca.dev'`))!.id;
  A = new Browser(srv.base);
  await A.login('org.a@catraca.dev');
});

after(async () => {
  await stopWorker();
  await srv.close();
});

async function newEvent(capacity = 5, status = 'published', priceCents = 5000) {
  const id = newId('evt');
  await query(
    `insert into events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     values ($1, $2, $3, now() + interval '30 days', 'Porão', $4, $5, $6)`,
    [id, orgA, `Evento ${id}`, capacity, priceCents, status]
  );
  return id;
}

const statusOf = async (ticketId: string) => (await one('select status from tickets where id = $1', [ticketId])).status;

async function waitStatus(ticketId: string, status: string, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await statusOf(ticketId)) === status) return;
    await sleep(10);
  }
  assert.fail(`ingresso ${ticketId} não chegou em ${status}`);
}

const partner = (eventId: string, card: string) => buy({ eventId, cardNumber: card, channel: 'partner', buyerEmail: 'p@ex.com' });

describe('cancelamento (R11)', () => {
  test('estorna confirmados, cancela pendentes e tira o evento de tudo', async () => {
    const ev = await newEvent();
    const t5 = await partner(ev, '4000000000000003'); // lento: 300-400ms com o fator
    const t6 = await partner(ev, '4000000000000001');
    assert.ok(t5.ok && t6.ok);
    if (!t5.ok || !t6.ok) return;
    await waitStatus(t6.ticket.id, 'confirmed');

    const r = await A.post(`/organizador/eventos/${ev}/cancelar`);
    assert.equal(r.status, 303);
    assert.equal(await statusOf(t6.ticket.id), 'refunded');
    assert.equal(await statusOf(t5.ticket.id), 'cancelled');

    const visitante = new Browser(srv.base);
    assert.doesNotMatch((await visitante.get('/')).text, new RegExp(ev));
    assert.equal((await visitante.get(`/eventos/${ev}`)).status, 404);
    const list = await (await fetch(`${srv.base}/api/partner/events`, { headers: { 'X-Api-Key': partnerKey() } })).json();
    assert.ok(!list.some((e: { id: string }) => e.id === ev));
    assert.deepEqual(await partner(ev, '4000000000000001'), { ok: false, error: 'event_not_available' });

    const p = new Browser(srv.base);
    await p.login('participante@catraca.dev');
    assert.equal((await p.post(`/eventos/${ev}/comprar`, { cardNumber: '4000000000000001' })).status, 404);
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [ev])).n, 2);
  });

  test('resposta tardia não muda status', async () => {
    const ev = await newEvent();
    const slow = await partner(ev, '4000000000000003');
    assert.ok(slow.ok);
    if (!slow.ok) return;
    assert.equal(await cancelEvent(orgA, ev), 'ok');
    assert.equal(await statusOf(slow.ticket.id), 'cancelled');
    await sleep(600); // passa do prazo do gateway (máx ~400ms com o fator)
    await resolveDue();
    assert.equal(await statusOf(slow.ticket.id), 'cancelled');
  });

  test('cancelamento concorrente com confirmação', async () => {
    for (let rep = 0; rep < 10; rep++) {
      const ev = await newEvent(20);
      // 20 ingressos aprovados e já vencidos: worker e cancelamento disputam as mesmas linhas
      for (let i = 0; i < 20; i++) {
        await query(
          `insert into tickets (id, event_id, code, buyer_email, channel, price_cents, status, gateway_result, gateway_due_at)
           values ($1, $2, $3, 'x@ex.com', 'partner', 5000, 'pending', 'approve', now() - interval '1 second')`,
          [newId('tkt'), ev, newCode()]
        );
      }
      await Promise.all([resolveDue(), cancelEvent(orgA, ev), resolveDue()]);
      await resolveDue();
      const rows = await query<{ status: string; n: number }>(
        'select status, count(*)::int as n from tickets where event_id = $1 group by status',
        [ev]
      );
      for (const r of rows) assert.ok(['refunded', 'cancelled'].includes(r.status), `rep ${rep}: ${r.status}`);
      assert.equal(rows.reduce((s, r) => s + r.n, 0), 20);
    }
  });

  test('gestão de cancelado: sem edição, publicar ou cancelar; edição e publicação dão 409', async () => {
    const ev = await newEvent();
    await A.post(`/organizador/eventos/${ev}/cancelar`);
    const g = (await A.get(`/organizador/eventos/${ev}`)).text;
    assert.match(g, /Evento cancelado/);
    assert.doesNotMatch(g, /name="capacity"/);
    assert.doesNotMatch(g, /Publicar/);
    assert.doesNotMatch(g, /Cancelar evento/);

    const edit = await A.post(`/organizador/eventos/${ev}`, {
      name: 'X',
      startsAt: '2030-01-01T20:00',
      venue: 'Y',
      capacity: '9',
      price: '1',
    });
    assert.equal(edit.status, 409);
    assert.equal((await A.post(`/organizador/eventos/${ev}/publicar`)).status, 409);
    assert.equal((await A.post(`/organizador/eventos/${ev}/cancelar`)).status, 409);
    const e = await one('select status, name from events where id = $1', [ev]);
    assert.deepEqual(e, { status: 'cancelled', name: `Evento ${ev}` });
  });

  test('rascunho não cancela e outro organizador recebe 404', async () => {
    const draft = await newEvent(5, 'draft');
    assert.equal((await A.post(`/organizador/eventos/${draft}/cancelar`)).status, 409);

    const pub = await newEvent();
    const B = new Browser(srv.base);
    await B.login('org.b@catraca.dev');
    const r = await B.post(`/organizador/eventos/${pub}/cancelar`);
    assert.equal(r.status, 404);
    assert.equal((await one('select status from events where id = $1', [pub])).status, 'published');
  });

  test('check-in e painel do evento cancelado (X12)', async () => {
    const ev = await newEvent();
    const t = await partner(ev, '4000000000000001');
    assert.ok(t.ok);
    if (!t.ok) return;
    await waitStatus(t.ticket.id, 'confirmed');
    await A.post(`/organizador/eventos/${ev}/cancelar`);

    const ci = await A.post(`/organizador/eventos/${ev}/checkin`, { code: t.ticket.code });
    assert.match(ci.text, /<p id="checkin-resultado">Evento cancelado<\/p>/);

    const g = (await A.get(`/organizador/eventos/${ev}`)).text;
    const painel = /<dl id="painel">.*?<\/dl>/s.exec(g)![0];
    const v = (k: string) => new RegExp(`data-k="${k}">([^<]*)<`).exec(painel)![1];
    assert.deepEqual(
      [v('confirmados'), v('pendentes'), v('checkins'), v('vagas'), v('receita'), v('estornados')],
      ['0', '0', '0', '0', 'R$ 0,00', '1']
    );
  });
});
