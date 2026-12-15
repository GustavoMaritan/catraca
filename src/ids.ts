import { randomBytes, randomInt } from 'node:crypto';

const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';

export function newId(prefix: 'usr' | 'evt' | 'tkt'): string {
  let s = '';
  for (let i = 0; i < 10; i++) s += B36[randomInt(B36.length)];
  return `${prefix}_${s}`;
}

export function newToken(): string {
  return randomBytes(32).toString('hex');
}
