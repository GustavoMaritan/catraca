import { one, withTx } from '../db';
import { occupied } from '../events/seats';
import type { EventRow } from '../events/service';
import { isId, newId } from '../ids';
import { newCode } from './codes';
import { CARD_RE, charge } from './gateway';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export type Ticket = {
  id: string;
  event_id: string;
  code: string;
  user_id: string | null;
  buyer_email: string;
  channel: 'web' | 'partner';
  price_cents: number;
  status: TicketStatus;
  checked_in: boolean;
  created_at: Date;
};

export type BuyInput = {
  eventId: string;
  cardNumber: string;
  channel: 'web' | 'partner';
  buyerEmail: string;
  userId?: string | null;
};

export type BuyError = 'invalid_card' | 'event_not_available' | 'sold_out';
export type BuyResult = { ok: true; ticket: Ticket } | { ok: false; error: BuyError };

// R06/R07: compra de 1 ingresso. A linha do evento fica travada (FOR UPDATE) enquanto
// contamos as ocupadas e inserimos, então compras simultâneas do mesmo evento entram em fila.
export async function buy(input: BuyInput): Promise<BuyResult> {
  const card = String(input.cardNumber ?? '').trim();
  if (!CARD_RE.test(card)) return { ok: false, error: 'invalid_card' };
  if (!isId('evt', input.eventId)) return { ok: false, error: 'event_not_available' };

  return withTx(async (c) => {
    const ev = (await c.query<EventRow>('select * from events where id = $1 for update', [input.eventId])).rows[0];
    if (!ev || ev.status !== 'published') return { ok: false, error: 'event_not_available' } as const;

    const occ = await occupied(ev.id, c);
    if (occ >= ev.capacity) return { ok: false, error: 'sold_out' } as const;

    const g = charge(card);
    for (let attempt = 0; ; attempt++) {
      await c.query('savepoint novo_codigo');
      try {
        const r = await c.query<Ticket>(
          `insert into tickets (id, event_id, code, user_id, buyer_email, channel, price_cents, status,
                                card_last4, gateway_result, gateway_due_at)
           values ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, now() + ($10 * interval '1 millisecond'))
           returning *`,
          [
            newId('tkt'),
            ev.id,
            newCode(),
            input.userId ?? null,
            input.buyerEmail,
            input.channel,
            ev.price_cents,
            card.slice(-4),
            g.result,
            g.delayMs,
          ]
        );
        await c.query('release savepoint novo_codigo');
        return { ok: true, ticket: r.rows[0] } as const;
      } catch (err: any) {
        await c.query('rollback to savepoint novo_codigo');
        // colisão de código: tenta outro
        if (err?.code === '23505' && String(err?.constraint).includes('code') && attempt < 5) continue;
        throw err;
      }
    }
  });
}

export async function findTicket(ticketId: string) {
  if (!isId('tkt', ticketId)) return undefined;
  return one<Ticket>('select * from tickets where id = $1', [ticketId]);
}

export const TICKET_LABEL: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};
