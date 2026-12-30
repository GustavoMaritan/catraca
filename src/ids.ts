import { randomBytes, randomInt } from 'node:crypto';

const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';

export function newId(prefix: 'usr' | 'evt' | 'tkt'): string {
  let s = '';
  for (let i = 0; i < 10; i++) s += B36[randomInt(B36.length)];
  return `${prefix}_${s}`;
}

// id que não tem esse formato não existe; evita mandar lixo (ex.: byte nulo) para o banco
export function isId(prefix: 'usr' | 'evt' | 'tkt', id: string): boolean {
  return id.startsWith(`${prefix}_`) && /^[a-z0-9_]{1,40}$/.test(id);
}

export function newToken(): string {
  return randomBytes(32).toString('hex');
}
