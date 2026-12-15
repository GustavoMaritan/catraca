import { one } from '../db';
import { available } from '../events/seats';

export type Panel = {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  revenueCents: number;
  refunded: number;
};

// R12: tudo numa query só; receita usa o preço gravado em cada ingresso
export async function forEvent(event: { id: string; capacity: number; status: string }): Promise<Panel> {
  const r = await one<{ confirmed: number; pending: number; checkins: number; revenue: string; refunded: number }>(
    `select count(*) filter (where status = 'confirmed')::int as confirmed,
            count(*) filter (where status = 'pending')::int as pending,
            count(*) filter (where status = 'confirmed' and checked_in)::int as checkins,
            coalesce(sum(price_cents) filter (where status = 'confirmed'), 0)::bigint as revenue,
            count(*) filter (where status = 'refunded')::int as refunded
       from tickets where event_id = $1`,
    [event.id]
  );
  return {
    confirmed: r!.confirmed,
    pending: r!.pending,
    checkins: r!.checkins,
    // R05: ocupadas = pendentes + confirmados
    available: available(event, r!.pending + r!.confirmed),
    revenueCents: Number(r!.revenue),
    refunded: r!.refunded,
  };
}
