import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// chave de desenvolvimento; em produção viria do ambiente
const DEV_KEY = 'catraca-parceiro-dev';

export function partnerKey(): string {
  return process.env.PARTNER_API_KEY || DEV_KEY;
}

function sameKey(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  // timingSafeEqual exige o mesmo tamanho; compara com a própria chave pra não sair cedo
  if (a.length !== b.length) {
    timingSafeEqual(b, b);
    return false;
  }
  return timingSafeEqual(a, b);
}

// F04-C01: sem chave ou chave errada -> 401, antes de ler o corpo
export function requireKey(req: Request, res: Response, next: NextFunction) {
  const given = req.get('x-api-key');
  if (!given || !sameKey(given, partnerKey())) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  next();
}
