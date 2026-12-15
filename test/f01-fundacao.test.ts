import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { query } from '../src/db';
import { seed } from '../src/seed';
import { Browser, freshDb, startServer, TestServer } from './helpers';

let srv: TestServer;

before(async () => {
  await freshDb();
  srv = await startServer();
});

after(async () => {
  await srv.close();
});

describe('health e seed', () => {
  test('GET /health responde ok', async () => {
    const res = await fetch(srv.base + '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });

  test('seed cria 2 organizadores e 1 participante e é idempotente', async () => {
    await seed();
    await seed();
    const rows = await query('select role, count(*)::int as n from users group by role order by role');
    assert.deepEqual(rows, [
      { role: 'organizer', n: 2 },
      { role: 'participant', n: 1 },
    ]);
  });
});

describe('cadastro, login e logout', () => {
  test('cadastro cria participante logado e guarda senha com scrypt', async () => {
    const b = new Browser(srv.base);
    const res = await b.post('/cadastro', { name: 'Bia', email: 'bia@ex.com', password: 'segredo1' });
    assert.equal(res.status, 303);
    assert.ok(b.cookie.startsWith('sid='));

    const [u] = await query('select role, password_hash from users where email = $1', ['bia@ex.com']);
    assert.equal(u.role, 'participant');
    assert.match(u.password_hash, /^scrypt\$/);
    assert.ok(!u.password_hash.includes('segredo1'));
  });

  test('e-mail repetido é rejeitado', async () => {
    const b = new Browser(srv.base);
    const res = await b.post('/cadastro', { name: 'Bia 2', email: 'BIA@ex.com', password: 'segredo1' });
    assert.equal(res.status, 422);
    assert.match(res.text, /E-mail já cadastrado/);
  });

  test('validações do cadastro', async () => {
    const b = new Browser(srv.base);
    assert.equal((await b.post('/cadastro', { name: '', email: 'x@ex.com', password: 'segredo1' })).status, 422);
    assert.equal((await b.post('/cadastro', { name: 'X', email: 'x-ex.com', password: 'segredo1' })).status, 422);
    assert.equal((await b.post('/cadastro', { name: 'X', email: 'x@ex.com', password: '123' })).status, 422);
    assert.equal(b.cookie, '');
  });

  test('role=organizer no cadastro é ignorado', async () => {
    const b = new Browser(srv.base);
    const res = await b.post('/cadastro', { name: 'Esperto', email: 'esperto@ex.com', password: 'segredo1', role: 'organizer' });
    assert.equal(res.status, 303);
    const [u] = await query('select role from users where email = $1', ['esperto@ex.com']);
    assert.equal(u.role, 'participant');
    assert.equal((await b.get('/organizador')).status, 403);
  });

  test('senha errada responde 401', async () => {
    const b = new Browser(srv.base);
    const res = await b.login('org.a@catraca.dev', 'errada');
    assert.equal(res.status, 401);
    assert.match(res.text, /E-mail ou senha inválidos/);
    assert.equal(b.cookie, '');
  });

  test('organizador da seed entra e acessa /organizador; logout invalida a sessão', async () => {
    const b = new Browser(srv.base);
    const login = await b.login('org.a@catraca.dev');
    assert.equal(login.status, 303);
    assert.equal(login.location, '/organizador');
    const sid = b.cookie;
    assert.equal((await b.get('/organizador')).status, 200);

    assert.equal((await b.post('/sair')).status, 303);
    const [row] = await query('select count(*)::int as n from sessions where token = $1', [sid.slice(4)]);
    assert.equal(row.n, 0);

    // mesmo reenviando o cookie antigo, a sessão não vale mais
    b.cookie = sid;
    const again = await b.get('/organizador');
    assert.equal(again.status, 303);
    assert.equal(again.location, '/entrar');
  });
});

describe('acesso à área do organizador', () => {
  test('visitante é mandado para /entrar', async () => {
    const res = await new Browser(srv.base).get('/organizador');
    assert.equal(res.status, 303);
    assert.equal(res.location, '/entrar');
  });

  test('participante da seed recebe 403', async () => {
    const b = new Browser(srv.base);
    await b.login('participante@catraca.dev');
    assert.equal((await b.get('/organizador')).status, 403);
  });
});
