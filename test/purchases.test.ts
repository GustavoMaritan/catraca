import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.GATEWAY_DELAY_FACTOR = '0.01'; // 2-5s vira 20-50ms nos testes

import { one, query } from '../src/db';
import { toInputValue } from '../src/dates';
import { newId } from '../src/ids';
import { charge } from '../src/purchases/gateway';
import { buy } from '../src/purchases/service';
import { resolveDue, startWorker, stopWorker } from '../src/purchases/worker';
import { Browser, freshDb, startServer, TestServer } from './helpers';

let srv: TestServer;
let orgA: string;
const FUT = toInputValue(new Date(Date.now() + 30 * 24 * 3600 * 1000));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  await freshDb();
  srv = await startServer();
  startWorker(20);
  orgA = (await one<{ id: string }>(`select id from users where email = 'org.a@catraca.dev'`))!.id;
});

after(async () => {
  await stopWorker();
  await srv.close();
});

async function newEvent(capacity: number, priceCents = 10000, status = 'published') {
  const id = newId('evt');
  await query(
    `insert into events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     values ($1, $2, $3, now() + interval '30 days', 'Porão', $4, $5, $6)`,
    [id, orgA, `Evento ${id}`, capacity, priceCents, status]
  );
  return id;
}

const partner = (eventId: string, cardNumber = '4000000000000001') =>
  buy({ eventId, cardNumber, channel: 'partner', buyerEmail: 'p@ex.com' });

async function waitStatus(ticketId: string, status: string, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const t = await one('select status from tickets where id = $1', [ticketId]);
    if (t.status === status) return;
    await sleep(20);
  }
  assert.fail(`ingresso ${ticketId} não chegou em ${status}`);
}

describe('gateway simulado', () => {
  test('intervalos por final do cartão (fator 1)', () => {
    process.env.GATEWAY_DELAY_FACTOR = '1';
    try {
      const cases: [string, string, number, number][] = [
        ['4000000000000001', 'approve', 2000, 5000],
        ['4000000000000002', 'decline', 2000, 5000],
        ['4000000000000003', 'approve', 30000, 40000],
        ['4000000000000004', 'decline', 30000, 40000],
        ['4000000000000009', 'decline', 2000, 5000],
      ];
      for (const [card, result, min, max] of cases) {
        assert.deepEqual(charge(card, () => 0), { result, delayMs: min });
        assert.deepEqual(charge(card, () => 1), { result, delayMs: max });
      }
    } finally {
      process.env.GATEWAY_DELAY_FACTOR = '0.01';
    }
  });
});

describe('compra (R06, R07, R08)', () => {
  test('30 compras simultâneas em lotação 5', async () => {
    for (let rep = 0; rep < 5; rep++) {
      const ev = await newEvent(5);
      const results = await Promise.all(Array.from({ length: 30 }, () => partner(ev)));
      const ok = results.filter((r) => r.ok).length;
      const soldOut = results.filter((r) => !r.ok && r.error === 'sold_out').length;
      assert.equal(ok, 5, `repetição ${rep}`);
      assert.equal(soldOut, 25, `repetição ${rep}`);
      const n = (await one('select count(*)::int as n from tickets where event_id = $1', [ev])).n;
      assert.equal(n, 5);
    }
  });

  test('cartão inválido não grava nada', async () => {
    const ev = await newEvent(5);
    for (const card of ['123', '40000000000000011', '400000000000000a', '']) {
      const r = await partner(ev, card);
      assert.deepEqual(r, { ok: false, error: 'invalid_card' });
    }
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [ev])).n, 0);
  });

  test('rascunho e inexistente não vendem', async () => {
    const draft = await newEvent(5, 10000, 'draft');
    assert.deepEqual(await partner(draft), { ok: false, error: 'event_not_available' });
    assert.deepEqual(await partner('evt_naoexiste'), { ok: false, error: 'event_not_available' });
  });

  test('ingresso nasce pendente com preço do momento e código de 8 caracteres', async () => {
    const ev = await newEvent(5, 10000);
    const r = await partner(ev, '4000000000000003');
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.ticket.status, 'pending');
    assert.equal(r.ticket.price_cents, 10000);
    assert.match(r.ticket.code, /^[A-Z2-9]{8}$/);
    await query('update events set price_cents = 15000 where id = $1', [ev]);
    const r2 = await partner(ev, '4000000000000003');
    assert.ok(r2.ok && r2.ticket.price_cents === 15000);
  });

  test('worker aprova e recusa; recusa devolve a vaga', async () => {
    const ev = await newEvent(1);
    const a = await partner(ev, '4000000000000002');
    assert.ok(a.ok);
    if (!a.ok) return;
    assert.deepEqual(await partner(ev), { ok: false, error: 'sold_out' });
    await waitStatus(a.ticket.id, 'declined');

    const b = await partner(ev, '4000000000000001');
    assert.ok(b.ok);
    if (!b.ok) return;
    await waitStatus(b.ticket.id, 'confirmed');
  });

  test('resposta do gateway não mexe em ingresso que já saiu de pendente', async () => {
    const ev = await newEvent(2);
    const r = await partner(ev, '4000000000000001');
    assert.ok(r.ok);
    if (!r.ok) return;
    await query(`update tickets set status = 'cancelled', gateway_due_at = now() - interval '1 second' where id = $1`, [
      r.ticket.id,
    ]);
    await resolveDue();
    assert.equal((await one('select status from tickets where id = $1', [r.ticket.id])).status, 'cancelled');
  });
});

describe('vitrine e meus ingressos (X02, X03)', () => {
  async function publishedViaUi(capacity: string) {
    const A = new Browser(srv.base);
    await A.login('org.a@catraca.dev');
    const res = await A.post('/organizador/eventos', { name: 'Show UI', startsAt: FUT, venue: 'P', capacity, price: '100' });
    const id = res.location!.split('/').pop()!;
    await A.post(`/organizador/eventos/${id}/publicar`);
    return { A, id };
  }

  test('participante novo compra e vê o ingresso; outro participante não vê', async () => {
    const { id } = await publishedViaUi('2');
    const n = new Browser(srv.base);
    await n.post('/cadastro', { name: 'Novo', email: 'novo@ex.com', password: 'segredo1' });

    const r = await n.post(`/eventos/${id}/comprar`, { cardNumber: '4000000000000001' });
    assert.equal(r.status, 303);
    assert.equal(r.location, '/meus-ingressos');
    const mine = (await n.get('/meus-ingressos')).text;
    assert.match(mine, /Show UI/);
    assert.match(mine, /pendente|confirmado/);
    const code = /<code>([A-Z2-9]{8})<\/code>/.exec(mine)![1];

    const t = await one<{ id: string }>('select id from tickets where code = $1', [code]);
    await waitStatus(t!.id, 'confirmed');
    assert.match((await n.get('/meus-ingressos')).text, /confirmado/);

    const p = new Browser(srv.base);
    await p.login('participante@catraca.dev');
    assert.doesNotMatch((await p.get('/meus-ingressos')).text, new RegExp(code));
  });

  test('cartão inválido 422, esgotado 409 com "Ingressos esgotados", sem formulário', async () => {
    const { id } = await publishedViaUi('1');
    const p = new Browser(srv.base);
    await p.login('participante@catraca.dev');
    const bad = await p.post(`/eventos/${id}/comprar`, { cardNumber: '123' });
    assert.equal(bad.status, 422);
    assert.match(bad.text, /Cartão inválido/);

    assert.equal((await p.post(`/eventos/${id}/comprar`, { cardNumber: '4000000000000003' })).status, 303);
    const page = (await p.get(`/eventos/${id}`)).text;
    assert.match(page, /Ingressos esgotados/);
    assert.doesNotMatch(page, /name="cardNumber"/);

    const again = await p.post(`/eventos/${id}/comprar`, { cardNumber: '4000000000000001' });
    assert.equal(again.status, 409);
    assert.match(again.text, /Ingressos esgotados/);
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [id])).n, 1);
  });

  test('visitante vai para o login e organizador não compra', async () => {
    const { A, id } = await publishedViaUi('3');
    const v = await new Browser(srv.base).post(`/eventos/${id}/comprar`, { cardNumber: '4000000000000001' });
    assert.equal(v.status, 303);
    assert.equal(v.location, '/entrar');
    assert.equal((await A.post(`/eventos/${id}/comprar`, { cardNumber: '4000000000000001' })).status, 403);
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [id])).n, 0);
  });

  test('rascunho recusa compra na vitrine', async () => {
    const A = new Browser(srv.base);
    await A.login('org.a@catraca.dev');
    const res = await A.post('/organizador/eventos', { name: 'Rascunho', startsAt: FUT, venue: 'P', capacity: '3', price: '10' });
    const id = res.location!.split('/').pop()!;
    const p = new Browser(srv.base);
    await p.login('participante@catraca.dev');
    assert.equal((await p.post(`/eventos/${id}/comprar`, { cardNumber: '4000000000000001' })).status, 404);
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [id])).n, 0);
  });
});
