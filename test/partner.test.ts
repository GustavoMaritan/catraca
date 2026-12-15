import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.GATEWAY_DELAY_FACTOR = '0.01';
delete process.env.PARTNER_API_KEY; // testes usam a chave de dev

import { one, query } from '../src/db';
import { toInputValue } from '../src/dates';
import { newId } from '../src/ids';
import { startWorker, stopWorker } from '../src/purchases/worker';
import { Browser, freshDb, startServer, TestServer } from './helpers';

let srv: TestServer;
let orgA: string;
const KEY = 'catraca-parceiro-dev';
const CARD = '4000000000000001';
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

async function api(method: string, path: string, opts: { key?: string | null; body?: string } = {}) {
  const headers: Record<string, string> = {};
  const key = opts.key === undefined ? KEY : opts.key;
  if (key !== null) headers['x-api-key'] = key;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(srv.base + '/api/partner' + path, { method, headers, body: opts.body });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : undefined };
}

const purchase = (eventId: string, body: unknown = { buyerEmail: 'p@ex.com', cardNumber: CARD }) =>
  api('POST', `/events/${eventId}/purchases`, { body: typeof body === 'string' ? body : JSON.stringify(body) });

async function listed(eventId: string) {
  const r = await api('GET', '/events');
  return (r.json as any[]).find((e) => e.id === eventId);
}

describe('api de parceiros: chave (F04-C01)', () => {
  test('401 nas três rotas sem header e com chave errada', async () => {
    const ev = await newEvent(5);
    const routes: [string, string, string?][] = [
      ['GET', '/events'],
      ['POST', `/events/${ev}/purchases`, JSON.stringify({ buyerEmail: 'p@ex.com', cardNumber: CARD })],
      ['GET', '/tickets/x'],
    ];
    for (const [method, path, body] of routes) {
      for (const key of [null, 'errada', KEY + 'x', '']) {
        const r = await api(method, path, { key, body });
        assert.equal(r.status, 401, `${method} ${path} chave=${key}`);
        assert.equal(r.text, '{"error":"unauthorized"}');
      }
    }
    // nada foi comprado com chave errada
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [ev])).n, 0);
  });

  test('chave vem antes do parse: JSON quebrado sem chave é 401', async () => {
    const r = await api('POST', '/events/evt_x/purchases', { key: null, body: '{quebrado' });
    assert.equal(r.status, 401);
    assert.equal(r.text, '{"error":"unauthorized"}');
  });
});

describe('api de parceiros: listagem (F04-C02, X05)', () => {
  test('formato do item e só publicados', async () => {
    const pub = await newEvent(2, 10000);
    const draft = await newEvent(2, 10000, 'draft');
    const cancelled = await newEvent(2, 10000, 'cancelled');
    const r = await api('GET', '/events');
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.json));
    const ids = (r.json as any[]).map((e) => e.id);
    assert.ok(!ids.includes(draft));
    assert.ok(!ids.includes(cancelled));

    const item = (r.json as any[]).find((e) => e.id === pub);
    assert.deepEqual(Object.keys(item).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);
    assert.equal(typeof item.id, 'string');
    assert.equal(item.name, `Evento ${pub}`);
    assert.equal(item.priceCents, 10000);
    assert.equal(item.availableSeats, 2);
    assert.match(item.startsAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
    const db = await one('select starts_at from events where id = $1', [pub]);
    assert.equal(new Date(item.startsAt).getTime(), Math.floor(db.starts_at.getTime() / 1000) * 1000);
  });

  test('rascunho criado pela tela: fora da lista e compra 404; publicado aparece', async () => {
    const A = new Browser(srv.base);
    await A.login('org.a@catraca.dev');
    const res = await A.post('/organizador/eventos', { name: 'Show API', startsAt: FUT, venue: 'P', capacity: '2', price: '100' });
    const id = res.location!.split('/').pop()!;

    assert.equal(await listed(id), undefined);
    const buy = await purchase(id);
    assert.equal(buy.status, 404);
    assert.deepEqual(buy.json, { error: 'event_not_available' });

    await A.post(`/organizador/eventos/${id}/publicar`);
    const item = await listed(id);
    assert.equal(item.name, 'Show API');
    assert.equal(item.priceCents, 10000);
    assert.equal(item.availableSeats, 2);
  });
});

describe('api de parceiros: compra (F04-C03, F04-C04)', () => {
  test('202 pendente, sem conta vinculada, canal partner', async () => {
    const ev = await newEvent(2);
    const r = await purchase(ev, { buyerEmail: 'ana@example.com', cardNumber: CARD });
    assert.equal(r.status, 202);
    assert.deepEqual(Object.keys(r.json).sort(), ['code', 'status', 'ticketId']);
    assert.match(r.json.ticketId, /^tkt_/);
    assert.match(r.json.code, /^[A-Z2-9]{8}$/);
    assert.equal(r.json.status, 'pending');
    const t = await one('select user_id, channel, buyer_email from tickets where id = $1', [r.json.ticketId]);
    assert.deepEqual(t, { user_id: null, channel: 'partner', buyer_email: 'ana@example.com' });
    assert.equal((await listed(ev)).availableSeats, 1);
  });

  test('corpo inválido 422 antes de evento inexistente e de esgotado', async () => {
    const soldOut = await newEvent(1);
    assert.equal((await purchase(soldOut)).status, 202);

    const bodies: unknown[] = [
      { buyerEmail: 'p@ex.com', cardNumber: '123' },
      { cardNumber: CARD },
      { buyerEmail: 'p@ex.com' },
      { buyerEmail: 'ana', cardNumber: CARD },
      { buyerEmail: 'p@ex.com', cardNumber: 4000000000000001 },
      { buyerEmail: 'p@ex.com', cardNumber: '40000000000000011' },
      { buyerEmail: 'p@ex.com', cardNumber: '4000 0000 0000 0001' },
      '{"buyerEmail":"p@ex.com",',
      '[]',
      '"texto"',
    ];
    for (const ev of ['evt_naoexiste', soldOut]) {
      for (const b of bodies) {
        const r = await purchase(ev, b);
        assert.equal(r.status, 422, `${ev} ${JSON.stringify(b)}`);
        assert.deepEqual(r.json, { error: 'invalid_request' });
      }
    }
    // sem content-type json também é corpo inválido
    const raw = await fetch(`${srv.base}/api/partner/events/${soldOut}/purchases`, {
      method: 'POST',
      headers: { 'x-api-key': KEY },
    });
    assert.equal(raw.status, 422);

    const nf = await purchase('evt_naoexiste');
    assert.equal(nf.status, 404);
    assert.deepEqual(nf.json, { error: 'event_not_available' });

    const so = await purchase(soldOut);
    assert.equal(so.status, 409);
    assert.deepEqual(so.json, { error: 'sold_out' });
    assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [soldOut])).n, 1);
  });

  test('evento cancelado é 404', async () => {
    const ev = await newEvent(3, 10000, 'cancelled');
    const r = await purchase(ev);
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'event_not_available' });
  });

  test('rajada HTTP de 30 em lotação 5: 5x202 e 25x409', async () => {
    for (let rep = 0; rep < 2; rep++) {
      const ev = await newEvent(5, 1000);
      const results = await Promise.all(
        Array.from({ length: 30 }, () =>
          fetch(`${srv.base}/api/partner/events/${ev}/purchases`, {
            method: 'POST',
            headers: { 'x-api-key': KEY, 'content-type': 'application/json' },
            body: JSON.stringify({ buyerEmail: 'r@ex.com', cardNumber: CARD }),
          }).then((r) => r.status)
        )
      );
      assert.equal(results.filter((s) => s === 202).length, 5, `repetição ${rep}`);
      assert.equal(results.filter((s) => s === 409).length, 25, `repetição ${rep}`);
      assert.equal((await one('select count(*)::int as n from tickets where event_id = $1', [ev])).n, 5);
      assert.equal((await listed(ev)).availableSeats, 0);
    }
  });
});

describe('api de parceiros: ingresso (F04-C05) e lotação compartilhada (X06)', () => {
  test('consulta o ingresso e acompanha a confirmação', async () => {
    const ev = await newEvent(2);
    const r = await purchase(ev);
    const end = Date.now() + 2000;
    let t: any;
    while (Date.now() < end) {
      t = await api('GET', `/tickets/${r.json.ticketId}`);
      if (t.json.status === 'confirmed') break;
      await sleep(20);
    }
    assert.equal(t.status, 200);
    assert.deepEqual(t.json, { ticketId: r.json.ticketId, code: r.json.code, eventId: ev, status: 'confirmed', checkedIn: false });
  });

  test('ingresso inexistente 404', async () => {
    const r = await api('GET', '/tickets/tkt_naoexiste');
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'ticket_not_found' });
  });

  test('compra na vitrine ocupa a vaga da api e vice-versa', async () => {
    const ev = await newEvent(1);
    const p = new Browser(srv.base);
    await p.login('participante@catraca.dev');
    assert.equal((await p.post(`/eventos/${ev}/comprar`, { cardNumber: CARD })).status, 303);

    const r = await purchase(ev);
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'sold_out' });
    assert.equal((await listed(ev)).availableSeats, 0);
    assert.match((await p.get(`/eventos/${ev}`)).text, /Ingressos esgotados/);

    const ev2 = await newEvent(1);
    assert.equal((await purchase(ev2)).status, 202);
    assert.match((await p.get(`/eventos/${ev2}`)).text, /Ingressos esgotados/);
    assert.equal((await p.post(`/eventos/${ev2}/comprar`, { cardNumber: CARD })).status, 409);
  });

  test('recusa do gateway devolve a vaga na listagem', async () => {
    const ev = await newEvent(1);
    const r = await purchase(ev, { buyerEmail: 'p@ex.com', cardNumber: '4000000000000002' });
    assert.equal(r.status, 202);
    assert.equal((await listed(ev)).availableSeats, 0);
    const end = Date.now() + 2000;
    while (Date.now() < end && (await listed(ev)).availableSeats === 0) await sleep(20);
    assert.equal((await listed(ev)).availableSeats, 1);
    assert.equal((await api('GET', `/tickets/${r.json.ticketId}`)).json.status, 'declined');
  });

  test('rota desconhecida da api responde json', async () => {
    const r = await api('GET', '/nada');
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: 'not_found' });
  });
});
