import { query } from './db';
import { newId } from './ids';
import { hashPassword } from './passwords';

export const SEED_PASSWORD = 'catraca123';

export const SEED_USERS = [
  { name: 'Organizador A', email: 'org.a@catraca.dev', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.dev', role: 'organizer' },
  { name: 'Participante', email: 'participante@catraca.dev', role: 'participant' },
] as const;

export async function seed() {
  for (const u of SEED_USERS) {
    await query(
      `insert into users (id, name, email, password_hash, role)
       values ($1, $2, $3, $4, $5)
       on conflict (email) do nothing`,
      [newId('usr'), u.name, u.email, await hashPassword(SEED_PASSWORD), u.role]
    );
  }
}
