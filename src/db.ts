import { Pool, PoolClient } from 'pg';
import { config } from './config';

export let pool = new Pool({ connectionString: config.databaseUrl, max: 30 });

// usado pelos testes para apontar para outro banco
export function usePool(p: Pool) {
  pool = p;
}

// o banco pode levar alguns segundos para aceitar conexão (primeiro boot, restart)
export async function waitForDb(tries = 30, delayMs = 1000) {
  for (let i = 1; ; i++) {
    try {
      await pool.query('select 1');
      return;
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export async function query<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(text, params);
  return r.rows as T[];
}

export async function one<T = any>(text: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

export async function withTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (err) {
    await c.query('rollback').catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}
