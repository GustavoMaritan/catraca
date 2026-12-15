import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pool, withTx } from './db';

const LOCK = 727001;

// via tsx o __dirname é src/; compilado é dist/src/
function migrationsDir(): string {
  const candidates = [join(__dirname, '..', 'db', 'migrations'), join(__dirname, '..', '..', 'db', 'migrations')];
  return candidates.find((d) => existsSync(d)) ?? candidates[0];
}

export async function migrate(): Promise<string[]> {
  const dir = migrationsDir();
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];

  await withTx(async (c) => {
    await c.query('select pg_advisory_xact_lock($1)', [LOCK]);
    await c.query(
      'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())'
    );
  });

  for (const name of files) {
    await withTx(async (c) => {
      await c.query('select pg_advisory_xact_lock($1)', [LOCK]);
      const done = await c.query('select 1 from schema_migrations where name = $1', [name]);
      if (done.rowCount) return;
      await c.query(readFileSync(join(dir, name), 'utf8'));
      await c.query('insert into schema_migrations (name) values ($1)', [name]);
      applied.push(name);
    });
  }
  return applied;
}

if (require.main === module) {
  migrate()
    .then((a) => console.log('migrações aplicadas:', a.length ? a.join(', ') : 'nenhuma'))
    .finally(() => pool.end());
}
