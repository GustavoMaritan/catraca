import { Router } from 'express';
import { endSession, startSession, User } from '../auth';
import { one } from '../db';
import { newId } from '../ids';
import { esc, page } from '../layout';
import { checkPassword, hashPassword } from '../passwords';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const accounts = Router();

function signupForm(values: { name?: string; email?: string } = {}, error?: string) {
  return `
${error ? `<p class="erro">${esc(error)}</p>` : ''}
<form method="post" action="/cadastro">
  <label>Nome <input name="name" value="${esc(values.name)}" required></label>
  <label>E-mail <input name="email" type="email" value="${esc(values.email)}" required></label>
  <label>Senha (mínimo 6) <input name="password" type="password" minlength="6" required></label>
  <p><button type="submit">Criar conta</button></p>
</form>
<p>Já tem conta? <a href="/entrar">Entrar</a></p>`;
}

function loginForm(email = '', error?: string) {
  return `
${error ? `<p class="erro">${esc(error)}</p>` : ''}
<form method="post" action="/entrar">
  <label>E-mail <input name="email" type="email" value="${esc(email)}" required></label>
  <label>Senha <input name="password" type="password" required></label>
  <p><button type="submit">Entrar</button></p>
</form>
<p>Não tem conta? <a href="/cadastro">Criar conta</a></p>`;
}

function home(user: User) {
  return user.role === 'organizer' ? '/organizador' : '/';
}

accounts.get('/cadastro', (req, res) => {
  if (req.user) return res.redirect(303, home(req.user));
  res.send(page('Criar conta', signupForm()));
});

accounts.post('/cadastro', async (req, res, next) => {
  try {
    const name = String(req.body.name ?? '').trim();
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '');

    let error: string | undefined;
    if (!name) error = 'Informe o nome';
    else if (!EMAIL_RE.test(email)) error = 'E-mail inválido';
    else if (password.length < 6) error = 'A senha precisa ter pelo menos 6 caracteres';
    if (error) return res.status(422).send(page('Criar conta', signupForm({ name, email }, error)));

    // cadastro aberto só cria participante; organizador vem da seed
    const created = await one<{ id: string }>(
      `insert into users (id, name, email, password_hash, role)
       values ($1, $2, $3, $4, 'participant')
       on conflict (email) do nothing
       returning id`,
      [newId('usr'), name, email, await hashPassword(password)]
    );
    if (!created) {
      return res.status(422).send(page('Criar conta', signupForm({ name, email }, 'E-mail já cadastrado')));
    }

    await startSession(res, created.id);
    res.redirect(303, '/');
  } catch (err) {
    next(err);
  }
});

accounts.get('/entrar', (req, res) => {
  if (req.user) return res.redirect(303, home(req.user));
  res.send(page('Entrar', loginForm()));
});

accounts.post('/entrar', async (req, res, next) => {
  try {
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '');
    const user = await one<User & { password_hash: string }>(
      'select id, name, email, role, password_hash from users where email = $1',
      [email]
    );
    if (!user || !(await checkPassword(password, user.password_hash))) {
      return res.status(401).send(page('Entrar', loginForm(email, 'E-mail ou senha inválidos')));
    }
    await startSession(res, user.id);
    res.redirect(303, home(user));
  } catch (err) {
    next(err);
  }
});

accounts.post('/sair', async (req, res, next) => {
  try {
    await endSession(req, res);
    res.redirect(303, '/');
  } catch (err) {
    next(err);
  }
});
