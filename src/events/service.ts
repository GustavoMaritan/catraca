import { one, query, withTx } from '../db';
import { parseLocal } from '../dates';
import { field } from '../form';
import { isId, newId } from '../ids';
import { formatBRL, MAX_CENTS, parseReais } from '../money';
import { available, occupied } from './seats';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export type EventRow = {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  venue: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  published_at: Date | null;
  cancelled_at: Date | null;
};

export type EventInput = { name?: unknown; startsAt?: unknown; venue?: unknown; capacity?: unknown; price?: unknown };
export type EventValues = { name: string; startsAt: Date; venue: string; capacity: number; priceCents: number };

export type Validation = { ok: true; values: EventValues } | { ok: false; errors: string[] };

// R01
export function validateEvent(input: EventInput, now = new Date()): Validation {
  const errors: string[] = [];
  const name = field(input.name).trim();
  const venue = field(input.venue).trim();
  const capRaw = field(input.capacity).trim();
  const startsAt = parseLocal(field(input.startsAt));
  const priceCents = parseReais(field(input.price));

  if (!name) errors.push('Informe o nome do evento');
  else if (name.length > 200) errors.push('Nome muito longo (máximo 200)');
  if (!venue) errors.push('Informe o local');
  else if (venue.length > 200) errors.push('Local muito longo (máximo 200)');
  if (!startsAt) errors.push('Data/hora de início inválida');
  else if (startsAt.getTime() <= now.getTime()) errors.push('A data de início precisa estar no futuro');
  const capacity = /^\d{1,6}$/.test(capRaw) ? Number(capRaw) : NaN;
  if (!Number.isInteger(capacity) || capacity < 1) errors.push('Lotação precisa ser um número inteiro maior ou igual a 1');
  if (priceCents === null || priceCents <= 0) errors.push('Preço precisa ser maior que zero (ex.: 100 ou 100,50)');
  else if (priceCents > MAX_CENTS) errors.push(`Preço máximo: ${formatBRL(MAX_CENTS)}`);

  if (errors.length) return { ok: false, errors };
  return { ok: true, values: { name, venue, startsAt: startsAt!, capacity, priceCents: priceCents! } };
}

export async function createEvent(organizerId: string, input: EventInput) {
  const v = validateEvent(input);
  if (!v.ok) return v;
  const id = newId('evt');
  await query(
    `insert into events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, organizerId, v.values.name, v.values.startsAt, v.values.venue, v.values.capacity, v.values.priceCents]
  );
  return { ok: true as const, id };
}

export type UpdateResult =
  | { ok: true }
  | { ok: false; notFound: true }
  | { ok: false; cancelled: true }
  | { ok: false; errors: string[] };

// R01 + R03: edição sob lock do evento, para não competir com compras
export async function updateEvent(organizerId: string, eventId: string, input: EventInput): Promise<UpdateResult> {
  if (!isId('evt', eventId)) return { ok: false, notFound: true };
  const v = validateEvent(input);
  return withTx(async (c) => {
    const ev = (
      await c.query<EventRow>('select * from events where id = $1 and organizer_id = $2 for update', [eventId, organizerId])
    ).rows[0];
    if (!ev) return { ok: false, notFound: true } as const;
    // R11: cancelamento não tem volta
    if (ev.status === 'cancelled') return { ok: false, cancelled: true } as const;
    if (!v.ok) return { ok: false, errors: v.errors } as const;

    const occ = await occupied(eventId, c);
    if (v.values.capacity < occ) {
      return { ok: false, errors: [`Lotação menor que as vagas ocupadas (${occ})`] } as const;
    }
    await c.query(
      `update events set name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6 where id = $1`,
      [eventId, v.values.name, v.values.startsAt, v.values.venue, v.values.capacity, v.values.priceCents]
    );
    return { ok: true } as const;
  });
}

export type PublishResult = 'ok' | 'not_found' | 'not_draft' | 'cancelled';

// R02: só rascunho vira publicado
export async function publishEvent(organizerId: string, eventId: string): Promise<PublishResult> {
  const ev = await getOwned(organizerId, eventId);
  if (!ev) return 'not_found';
  if (ev.status === 'cancelled') return 'cancelled';
  const r = await query(
    `update events set status = 'published', published_at = now()
      where id = $1 and organizer_id = $2 and status = 'draft' returning id`,
    [eventId, organizerId]
  );
  return r.length ? 'ok' : 'not_draft';
}

export type CancelResult = 'ok' | 'not_found' | 'not_published';

// R11: cancela o evento e, na mesma transação, estorna confirmados e cancela pendentes.
// O lock é o mesmo das compras e da edição. Os ingressos mudam numa instrução só: se o worker
// confirmar um pendente ao mesmo tempo, o Postgres reavalia a linha e ela vira estornada.
export async function cancelEvent(organizerId: string, eventId: string): Promise<CancelResult> {
  if (!isId('evt', eventId)) return 'not_found';
  return withTx(async (c) => {
    const ev = (
      await c.query<EventRow>('select * from events where id = $1 and organizer_id = $2 for update', [eventId, organizerId])
    ).rows[0];
    if (!ev) return 'not_found';
    if (ev.status !== 'published') return 'not_published';
    await c.query(`update events set status = 'cancelled', cancelled_at = now() where id = $1`, [eventId]);
    await c.query(
      `update tickets
          set status = case status when 'confirmed' then 'refunded' else 'cancelled' end,
              resolved_at = now()
        where event_id = $1 and status in ('pending', 'confirmed')`,
      [eventId]
    );
    return 'ok';
  });
}

// R13: o mesmo "não encontrado" para evento de outro e inexistente
export async function getOwned(organizerId: string, eventId: string) {
  if (!isId('evt', eventId)) return undefined;
  return one<EventRow>('select * from events where id = $1 and organizer_id = $2', [eventId, organizerId]);
}

export type EventWithSeats = EventRow & { occupied: number; available: number };

function withSeats(rows: (EventRow & { occupied: number })[]): EventWithSeats[] {
  return rows.map((r) => ({ ...r, available: available(r, r.occupied) }));
}

const OCCUPIED_SQL = `(select count(*)::int from tickets t where t.event_id = e.id and t.status in ('pending', 'confirmed'))`;

export async function listByOrganizer(organizerId: string): Promise<EventWithSeats[]> {
  return withSeats(
    await query(`select e.*, ${OCCUPIED_SQL} as occupied from events e where e.organizer_id = $1 order by e.starts_at`, [
      organizerId,
    ])
  );
}

// R02: vitrine e API de parceiros só veem publicados (cancelado tem outro status)
export async function listPublic(): Promise<EventWithSeats[]> {
  return withSeats(
    await query(`select e.*, ${OCCUPIED_SQL} as occupied from events e where e.status = 'published' order by e.starts_at, e.id`)
  );
}

export async function getPublic(eventId: string): Promise<EventWithSeats | undefined> {
  if (!isId('evt', eventId)) return undefined;
  const rows = withSeats(
    await query(`select e.*, ${OCCUPIED_SQL} as occupied from events e where e.id = $1 and e.status = 'published'`, [eventId])
  );
  return rows[0];
}

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};
