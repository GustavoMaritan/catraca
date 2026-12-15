import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { toInputValue } from '../src/dates';
import { query } from '../src/db';
import { newId } from '../src/ids';
import { Browser, freshDb, startServer, TestServer } from './helpers';

let srv: TestServer;
let A: Browser;
let B: Browser;
let P: Browser;

const FUT = toInputValue(new Date(Date.now() + 30 * 24 * 3600 * 1000));
const ONTEM = toInputValue(new Date(Date.now() - 24 * 3600 * 1000));

before(async () => {
  await freshDb();
  srv = await startServer();
  A = new Browser(srv.base);
  B = new Browser(srv.base);
  P = new Browser(srv.base);
  await A.login('org.a@catraca.dev');
  await B.login('org.b@catraca.dev');
  await P.login('participante@catraca.dev');
});

after(async () => {
  await srv.close();
});

async function createEvent(b: Browser, fields: Record<string, string> = {}) {
  const res = await b.post('/organizador/eventos', {
    name: 'E1',
    startsAt: FUT,
    venue: 'Porão',
    capacity: '2',
    price: '100',
    ...fields,
  });
  const id = res.location?.split('/').pop() ?? '';
  return { res, id };
}

async function insertPending(eventId: string, n: number, priceCents: number) {
  for (let i = 0; i < n; i++) {
    await query(
      `insert into tickets (id, event_id, code, buyer_email, channel, price_cents, status)
       values ($1, $2, $3, 'x@ex.com', 'partner', $4, 'pending')`,
      [newId('tkt'), eventId, newId('tkt').slice(4, 12).toUpperCase(), priceCents]
    );
  }
}

describe('criação e validação (R01, R02)', () => {
  test('cria rascunho e redireciona para a gestão', async () => {
    const { res, id } = await createEvent(A, { name: 'Rascunho 1' });
    assert.equal(res.status, 303);
    assert.match(res.location!, /^\/organizador\/eventos\/evt_[0-9a-z]{10}$/);
    const [e] = await query('select status, capacity, price_cents from events where id = $1', [id]);
    assert.deepEqual(e, { status: 'draft', capacity: 2, price_cents: 10000 });
  });

  test('data no passado e campos inválidos dão 422 sem criar evento', async () => {
    const before = (await query('select count(*)::int as n from events'))[0].n;
    const bad: Record<string, string>[] = [{ startsAt: ONTEM }, { capacity: '0' }, { capacity: '1.5' }, { price: '0' }, { price: '-1' }, { name: '' }];
    for (const f of bad) {
      const { res } = await createEvent(A, f);
      assert.equal(res.status, 422, JSON.stringify(f));
    }
    const { res } = await createEvent(A, { startsAt: ONTEM });
    assert.match(res.text, /futuro/);
    const after = (await query('select count(*)::int as n from events'))[0].n;
    assert.equal(after, before);
  });

  test('rascunho fica fora da vitrine; publicado aparece com vagas', async () => {
    const { id } = await createEvent(A, { name: 'Show Secreto' });
    const visitante = new Browser(srv.base);
    assert.doesNotMatch((await visitante.get('/')).text, /Show Secreto/);
    assert.equal((await visitante.get(`/eventos/${id}`)).status, 404);

    assert.equal((await A.post(`/organizador/eventos/${id}/publicar`)).status, 303);
    const vitrine = (await visitante.get('/')).text;
    assert.match(vitrine, /Show Secreto/);
    assert.match(vitrine, /2 vagas disponíveis/);
    assert.equal((await visitante.get(`/eventos/${id}`)).status, 200);

    // publicar de novo não é permitido
    assert.equal((await A.post(`/organizador/eventos/${id}/publicar`)).status, 409);
  });
});

describe('gestão e posse (R04, R13)', () => {
  test('página de gestão tem edição e publicar', async () => {
    const { id } = await createEvent(A);
    const res = await A.get(`/organizador/eventos/${id}`);
    assert.equal(res.status, 200);
    assert.match(res.text, /name="capacity"/);
    assert.match(res.text, /Publicar/);
  });

  test('outro organizador recebe 404 sem dados', async () => {
    const { id } = await createEvent(A, { name: 'Evento do A' });
    assert.doesNotMatch((await B.get('/organizador')).text, /Evento do A/);
    for (const r of [
      await B.get(`/organizador/eventos/${id}`),
      await B.post(`/organizador/eventos/${id}`, { name: 'X', startsAt: FUT, venue: 'Y', capacity: '9', price: '1' }),
      await B.post(`/organizador/eventos/${id}/publicar`),
    ]) {
      assert.equal(r.status, 404);
      assert.doesNotMatch(r.text, /Evento do A/);
    }
    const [e] = await query('select name, status from events where id = $1', [id]);
    assert.deepEqual(e, { name: 'Evento do A', status: 'draft' });
  });

  test('participante recebe 403 e visitante vai para o login (X01)', async () => {
    assert.equal((await P.get('/organizador/eventos/novo')).status, 403);
    const v = await new Browser(srv.base).get('/organizador/eventos/novo');
    assert.equal(v.status, 303);
    assert.equal(v.location, '/entrar');
  });
});

describe('edição (R01, R03, R05)', () => {
  test('editar com data passada dá 422', async () => {
    const { id } = await createEvent(A);
    const r = await A.post(`/organizador/eventos/${id}`, { name: 'E1', startsAt: ONTEM, venue: 'P', capacity: '2', price: '100' });
    assert.equal(r.status, 422);
  });

  test('lotação abaixo das ocupadas é rejeitada; preço novo não muda ingresso antigo', async () => {
    const { id } = await createEvent(A, { name: 'Lotado' });
    await A.post(`/organizador/eventos/${id}/publicar`);
    await insertPending(id, 2, 10000);

    const r = await A.post(`/organizador/eventos/${id}`, { name: 'Lotado', startsAt: FUT, venue: 'P', capacity: '1', price: '100' });
    assert.equal(r.status, 422);
    assert.match(r.text, /Lotação menor que as vagas ocupadas/);
    assert.equal((await query('select capacity from events where id = $1', [id]))[0].capacity, 2);

    const ok = await A.post(`/organizador/eventos/${id}`, { name: 'Lotado', startsAt: FUT, venue: 'P', capacity: '3', price: '150' });
    assert.equal(ok.status, 303);
    const [e] = await query('select capacity, price_cents from events where id = $1', [id]);
    assert.deepEqual(e, { capacity: 3, price_cents: 15000 });
    const prices = await query('select distinct price_cents from tickets where event_id = $1', [id]);
    assert.deepEqual(prices, [{ price_cents: 10000 }]);

    // 3 de lotação, 2 pendentes -> 1 vaga na vitrine
    assert.match((await new Browser(srv.base).get(`/eventos/${id}`)).text, /1 vaga disponível/);
  });

  test('available is zero for cancelled', async () => {
    const { id } = await createEvent(A, { name: 'Cancelado no banco' });
    await A.post(`/organizador/eventos/${id}/publicar`);
    await query(`update events set status = 'cancelled' where id = $1`, [id]);
    assert.doesNotMatch((await new Browser(srv.base).get('/')).text, /Cancelado no banco/);
    assert.match((await A.get(`/organizador/eventos/${id}`)).text, /Vagas disponíveis:<\/strong> 0/);
  });
});
