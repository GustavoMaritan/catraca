import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { Client, Pool } from 'pg';
import { createApp } from '../src/app';
import { pool, usePool } from '../src/db';
import { migrate } from '../src/migrate';
import { seed } from '../src/seed';

const TEST_URL = process.env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:55433/catraca_test';
const ADMIN_URL = process.env.ADMIN_DATABASE_URL ?? 'postgres://catraca:catraca@localhost:55433/catraca';

// recria o banco de teste do zero, aplica migrações e seed
export async function freshDb() {
  const dbName = new URL(TEST_URL).pathname.slice(1);
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`drop database if exists "${dbName}" with (force)`);
  await admin.query(`create database "${dbName}"`);
  await admin.end();

  usePool(new Pool({ connectionString: TEST_URL, max: 35 }));
  await migrate();
  await seed();
}

export type TestServer = { base: string; close: () => Promise<void> };

export async function startServer(): Promise<TestServer> {
  const server: Server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: async () => {
      await new Promise((r) => server.close(r));
      await pool.end();
    },
  };
}

// cliente HTTP simples que guarda o cookie de sessão
export class Browser {
  cookie = '';
  constructor(private base: string) {}

  async req(method: string, path: string, form?: Record<string, string>) {
    const res = await fetch(this.base + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [pair] = c.split(';');
      const [name, value] = pair.split('=');
      if (name === 'sid') this.cookie = value ? `sid=${value}` : '';
    }
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  }

  get(path: string) {
    return this.req('GET', path);
  }

  post(path: string, form: Record<string, string> = {}) {
    return this.req('POST', path, form);
  }

  login(email: string, password = 'catraca123') {
    return this.post('/entrar', { email, password });
  }
}
