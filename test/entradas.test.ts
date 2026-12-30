import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { toInputValue } from '../src/dates';
import { Browser, freshDb, startServer, TestServer } from './helpers';

// Entrada torta é erro de quem chamou (4xx), nunca 500.
let srv: TestServer;
let A: Browser;
const API = { 'x-api-key': 'catraca-parceiro-dev', 'content-type': 'application/json' };
const FUT = toInputValue(new Date(Date.now() + 30 * 24 * 3600 * 1000));
const evento = (campos: Record<string, string>) =>
  A.post('/organizador/eventos', { name: 'E', startsAt: FUT, venue: 'Porão', capacity: '2', price: '100', ...campos });

before(async () => {
  delete process.env.PARTNER_API_KEY;
  await freshDb();
  srv = await startServer();
  A = new Browser(srv.base);
  await A.login('org.a@catraca.dev');
});

after(() => srv.close());

describe('entradas inválidas', () => {
  test('preço acima do que o banco guarda é rejeitado', async () => {
    const r = await evento({ price: '30000000' });
    assert.equal(r.status, 422);
    assert.match(r.text, /Preço máximo: R\$ 21\.474\.836,47/);
    assert.equal((await evento({ price: '21474836,47' })).status, 303);
  });

  test('byte nulo é descartado do texto', async () => {
    assert.equal((await evento({ name: 'Show\0 bom' })).status, 303);
    assert.match((await A.get('/organizador')).text, /Show bom/);
  });

  test('id malformado responde 404 nas páginas', async () => {
    for (const p of ['/eventos/evt%00', '/organizador/eventos/a%00', '/eventos/' + 'a'.repeat(500)]) {
      assert.equal((await A.get(p)).status, 404, p);
    }
    for (const acao of ['', '/publicar', '/cancelar', '/checkin']) {
      assert.equal((await A.post(`/organizador/eventos/evt_%00${acao}`, { code: 'X' })).status, 404, acao);
    }
  });

  test('api de parceiros mantém os erros do contrato', async () => {
    const compra = (id: string, buyerEmail: string) =>
      fetch(`${srv.base}/api/partner/events/${id}/purchases`, {
        method: 'POST',
        headers: API,
        body: JSON.stringify({ buyerEmail, cardNumber: '4000000000000001' }),
      });
    const ingresso = await fetch(`${srv.base}/api/partner/tickets/a%00`, { headers: API });
    assert.equal(ingresso.status, 404);
    assert.deepEqual(await ingresso.json(), { error: 'ticket_not_found' });
    const semEvento = await compra('evt%00', 'a@ex.com');
    assert.equal(semEvento.status, 404);
    assert.deepEqual(await semEvento.json(), { error: 'event_not_available' });
    const email = await compra('evt_nada', 'a\0@ex.com');
    assert.equal(email.status, 422);
    assert.equal((await fetch(`${srv.base}/api/partner/tickets/%E0%A4%A`, { headers: API })).status, 404);
  });

  test('URL quebrada, corpo grande e cookie de outra aplicação', async () => {
    assert.equal((await fetch(`${srv.base}/eventos/%E0%A4%A`)).status, 400);
    assert.equal((await A.post('/entrar', { email: 'a'.repeat(200_000), password: 'x' })).status, 413);
    assert.equal((await fetch(srv.base, { headers: { cookie: 'sid=%E0%A4%A' } })).status, 200);
  });
});
