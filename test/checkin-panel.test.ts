import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.GATEWAY_DELAY_FACTOR = '0.01'; // 2-5s vira 20-50ms nos testes

import { run } from '../src/checkin/service';
import { one, query } from '../src/db';
import { newId } from '../src/ids';
import { forEvent } from '../src/panel/service';
import { newCode } from '../src/purchases/codes';
import { buy } from '../src/purchases/service';
import { startWorker, stopWorker } from '../src/purchases/worker';
import { Browser, freshDb, startServer, TestServer } from './helpers';

let srv: TestServer;
let orgA: string;
let orgB: string;
let A: Browser;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  await freshDb();
  srv = await startServer();
  startWorker(20);
  orgA = (await one<{ id: string }>(`select id from users where email = 'org.a@catraca.dev'`))!.id;
  orgB = (await one<{ id: string }>(`select id from users where email = 'org.b@catraca.dev'`))!.id;
  A = new Browser(srv.base);
  await A.login('org.a@catraca.dev');
});

after(async () => {
  await stopWorker();
  await srv.close();
});

async function newEvent(opts: { capacity?: number; priceCents?: number; status?: string; owner?: string } = {}) {
  const id = newId('evt');
  await query(
    `insert into events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
     values ($1, $2, $3, now() + interval '30 days', 'Porão', $4, $5, $6)`,
    [id, opts.owner ?? orgA, `Evento ${id}`, opts.capacity ?? 10, opts.priceCents ?? 10000, opts.status ?? 'published']
  );
  return id;
}

// ingresso direto no banco, mais simples que passar pelo gateway
async function ticket(eventId: string, status: string, priceCents = 10000, checkedIn = false) {
  const code = newCode();
  await query(
    `insert into tickets (id, event_id, code, buyer_email, channel, price_cents, status, checked_in, checked_in_at)
     values ($1, $2, $3, 'p@ex.com', 'partner', $4, $5, $6, case when $6 then now() end)`,
    [newId('tkt'), eventId, code, priceCents, status, checkedIn]
  );
  return code;
}

async function ci(b: Browser, eventId: string, code: string) {
  const r = await b.post(`/organizador/eventos/${eventId}/checkin`, { code });
  const m = /<p id="checkin-resultado">([^<]*)<\/p>/.exec(r.text);
  return { status: r.status, message: m?.[1], text: r.text };
}

async function painel(b: Browser, eventId: string) {
  const html = (await b.get(`/organizador/eventos/${eventId}`)).text.replace(/\n/g, '');
  const dl = /<dl id="painel">.*?<\/dl>/.exec(html)?.[0] ?? '';
  const out: Record<string, string> = {};
  for (const m of dl.matchAll(/<dt>([^<]*)<\/dt><dd data-k="[^"]*">([^<]*)<\/dd>/g)) out[m[1]] = m[2];
  return out;
}

describe('check-in (R10)', () => {
  test('as cinco mensagens, na ordem', async () => {
    const ev = await newEvent();
    const ok = await ticket(ev, 'confirmed');
    const declined = await ticket(ev, 'declined');
    const pending = await ticket(ev, 'pending');

    assert.equal((await ci(A, ev, ok)).message, 'Entrada liberada');
    assert.equal((await ci(A, ev, ok)).message, 'Ingresso já utilizado');
    assert.equal((await ci(A, ev, declined)).message, 'Ingresso não confirmado');
    assert.equal((await ci(A, ev, pending)).message, 'Ingresso não confirmado');
    assert.equal((await ci(A, ev, 'ZZZZZZZZ')).message, 'Ingresso inválido para este evento');
    assert.equal((await ci(A, ev, '')).message, 'Ingresso inválido para este evento');
  });

  test('check-in não muda o status do ingresso', async () => {
    const ev = await newEvent();
    const code = await ticket(ev, 'confirmed');
    assert.equal((await run(ev, code)).outcome, 'ok');
    const t = await one('select status, checked_in, checked_in_at from tickets where code = $1', [code]);
    assert.equal(t.status, 'confirmed');
    assert.equal(t.checked_in, true);
    assert.ok(t.checked_in_at instanceof Date);
  });

  test('código com espaços e minúsculas é o mesmo código', async () => {
    const ev = await newEvent();
    const code = await ticket(ev, 'confirmed');
    assert.equal((await ci(A, ev, `  ${code.toLowerCase()} `)).message, 'Entrada liberada');
    assert.equal((await ci(A, ev, code)).message, 'Ingresso já utilizado');
  });

  test('código de outro evento é inválido', async () => {
    const e1 = await newEvent();
    const e2 = await newEvent({ owner: orgB });
    const other = await ticket(e2, 'confirmed');
    assert.equal((await ci(A, e1, other)).message, 'Ingresso inválido para este evento');
    assert.equal((await one('select checked_in from tickets where code = $1', [other])).checked_in, false);
  });

  test('evento cancelado', async () => {
    const ev = await newEvent();
    const code = await ticket(ev, 'confirmed');
    await query(`update events set status = 'cancelled', cancelled_at = now() where id = $1`, [ev]);
    assert.equal((await ci(A, ev, code)).message, 'Evento cancelado');
    assert.equal((await ci(A, ev, 'ZZZZZZZZ')).message, 'Ingresso inválido para este evento');
    assert.equal((await one('select checked_in from tickets where code = $1', [code])).checked_in, false);
  });

  test('check-ins simultâneos do mesmo código liberam uma vez só', async () => {
    const ev = await newEvent();
    const code = await ticket(ev, 'confirmed');
    const results = await Promise.all(Array.from({ length: 10 }, () => run(ev, code)));
    assert.equal(results.filter((r) => r.outcome === 'ok').length, 1);
    assert.equal(results.filter((r) => r.outcome === 'already_used').length, 9);
  });

  test('compra aprovada pelo gateway libera a entrada', async () => {
    const ev = await newEvent({ capacity: 2 });
    // final 3: gateway demora ~300ms com o fator, dá tempo de ver o pendente
    const r = await buy({ eventId: ev, cardNumber: '4000000000000003', channel: 'partner', buyerEmail: 'p@ex.com' });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal((await ci(A, ev, r.ticket.code)).message, 'Ingresso não confirmado');
    const end = Date.now() + 2000;
    while ((await one('select status from tickets where id = $1', [r.ticket.id])).status !== 'confirmed') {
      if (Date.now() > end) assert.fail('não confirmou');
      await sleep(20);
    }
    assert.equal((await ci(A, ev, r.ticket.code)).message, 'Entrada liberada');
  });
});

describe('painel (R12)', () => {
  test('receita ignora estornado, recusado e pendente', async () => {
    const ev = await newEvent({ capacity: 10, priceCents: 10000 });
    await ticket(ev, 'confirmed', 10000);
    await ticket(ev, 'confirmed', 10000, true);
    // preço mudou depois: vale o gravado na compra
    await query('update events set price_cents = 15000 where id = $1', [ev]);
    await ticket(ev, 'confirmed', 15000);
    await ticket(ev, 'refunded', 10000);
    await ticket(ev, 'declined', 10000);
    await ticket(ev, 'pending', 15000);
    await ticket(ev, 'cancelled', 15000);

    const p = await forEvent((await one('select * from events where id = $1', [ev]))!);
    assert.deepEqual(p, { confirmed: 3, pending: 1, checkins: 1, available: 6, revenueCents: 35000, refunded: 1 });

    assert.deepEqual(await painel(A, ev), {
      Confirmados: '3',
      Pendentes: '1',
      'Check-ins': '1',
      'Vagas disponíveis': '6',
      Receita: 'R$ 350,00',
      Estornados: '1',
    });
  });

  test('check-in conta em Check-ins e continua em Confirmados', async () => {
    const ev = await newEvent({ capacity: 2 });
    const code = await ticket(ev, 'confirmed');
    await ticket(ev, 'confirmed');
    let p = await painel(A, ev);
    assert.equal(p.Confirmados, '2');
    assert.equal(p['Check-ins'], '0');
    assert.equal(p['Vagas disponíveis'], '0');
    await ci(A, ev, code);
    p = await painel(A, ev);
    assert.equal(p.Confirmados, '2');
    assert.equal(p['Check-ins'], '1');
  });

  test('evento sem ingressos e evento cancelado', async () => {
    const ev = await newEvent({ capacity: 4 });
    assert.deepEqual(await painel(A, ev), {
      Confirmados: '0',
      Pendentes: '0',
      'Check-ins': '0',
      'Vagas disponíveis': '4',
      Receita: 'R$ 0,00',
      Estornados: '0',
    });
    await query(`update events set status = 'cancelled' where id = $1`, [ev]);
    assert.equal((await painel(A, ev))['Vagas disponíveis'], '0');
  });
});

describe('acesso (R13)', () => {
  test('outro organizador recebe 404 no painel e no check-in', async () => {
    const ev = await newEvent();
    const code = await ticket(ev, 'confirmed');
    const name = `Evento ${ev}`;
    const B = new Browser(srv.base);
    await B.login('org.b@catraca.dev');

    const g = await B.get(`/organizador/eventos/${ev}`);
    assert.equal(g.status, 404);
    assert.doesNotMatch(g.text, new RegExp(name));
    assert.doesNotMatch(g.text, /id="painel"/);

    const r = await ci(B, ev, code);
    assert.equal(r.status, 404);
    assert.equal(r.message, undefined);
    assert.doesNotMatch(r.text, new RegExp(name));
    assert.equal((await one('select checked_in from tickets where code = $1', [code])).checked_in, false);
  });

  test('visitante vai para o login e participante recebe 403', async () => {
    const ev = await newEvent();
    const code = await ticket(ev, 'confirmed');
    const v = new Browser(srv.base);
    const vg = await v.get(`/organizador/eventos/${ev}`);
    assert.equal(vg.status, 303);
    assert.equal(vg.location, '/entrar');
    const vp = await v.post(`/organizador/eventos/${ev}/checkin`, { code });
    assert.equal(vp.status, 303);
    assert.equal(vp.location, '/entrar');

    const p = new Browser(srv.base);
    await p.login('participante@catraca.dev');
    const pg = await p.get(`/organizador/eventos/${ev}`);
    assert.equal(pg.status, 403);
    assert.doesNotMatch(pg.text, new RegExp(`Evento ${ev}`));
    assert.equal((await p.post(`/organizador/eventos/${ev}/checkin`, { code })).status, 403);
    assert.equal((await one('select checked_in from tickets where code = $1', [code])).checked_in, false);
  });
});
