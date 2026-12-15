import type { PoolClient } from 'pg';
import { pool } from '../db';

// R05: ocupadas = pendentes + confirmados
export async function occupied(eventId: string, client?: PoolClient): Promise<number> {
  const r = await (client ?? pool).query(
    `select count(*)::int as n from tickets where event_id = $1 and status in ('pending', 'confirmed')`,
    [eventId]
  );
  return r.rows[0].n;
}

// disponíveis = lotação - ocupadas; evento cancelado = 0
export function available(event: { capacity: number; status: string }, occupiedSeats: number): number {
  if (event.status === 'cancelled') return 0;
  return Math.max(0, event.capacity - occupiedSeats);
}
