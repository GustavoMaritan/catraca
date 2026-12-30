import type { NextFunction, Request, Response } from 'express';
import { one, query } from './db';
import { newToken } from './ids';
import { page } from './layout';

export type Role = 'organizer' | 'participant';
export type User = { id: string; name: string; email: string; role: Role };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

const COOKIE = 'sid';

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    // o token é hexadecimal; outro valor é cookie de outra coisa em localhost
    const value = part.slice(i + 1).trim();
    if (part.slice(0, i).trim() === name && /^[0-9a-f]+$/.test(value)) return value;
  }
  return undefined;
}

export async function startSession(res: Response, userId: string) {
  const token = newToken();
  await query('insert into sessions (token, user_id) values ($1, $2)', [token, userId]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export async function endSession(req: Request, res: Response) {
  const token = readCookie(req, COOKIE);
  if (token) await query('delete from sessions where token = $1', [token]);
  res.clearCookie(COOKIE, { path: '/' });
}

export async function currentUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = readCookie(req, COOKIE);
    if (token) {
      req.user = await one<User>(
        `select u.id, u.name, u.email, u.role
           from sessions s join users u on u.id = s.user_id
          where s.token = $1`,
        [token]
      );
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(role: Role) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.redirect(303, '/entrar');
    if (req.user.role !== role) return res.status(403).send(forbidden());
    next();
  };
}

export function requireLogin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.redirect(303, '/entrar');
  next();
}

function forbidden() {
  return page('Acesso negado', '<p>Você não tem acesso a esta página.</p>');
}
