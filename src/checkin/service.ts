import { withTx } from '../db';

export type CheckinOutcome = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'ok';

export const CHECKIN_MESSAGE: Record<CheckinOutcome, string> = {
  invalid: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
};

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

// R10: a primeira situação verdadeira vence, nessa ordem
export async function run(eventId: string, rawCode: unknown): Promise<{ outcome: CheckinOutcome; message: string }> {
  const code = normalizeCode(rawCode);
  const outcome = await withTx<CheckinOutcome>(async (c) => {
    const ev = (await c.query<{ status: string }>('select status from events where id = $1', [eventId])).rows[0];
    if (!ev || !code) return 'invalid';
    // lock no ingresso: dois check-ins do mesmo código ao mesmo tempo não liberam duas vezes
    const t = (
      await c.query<{ id: string; status: string; checked_in: boolean }>(
        'select id, status, checked_in from tickets where code = $1 and event_id = $2 for update',
        [code, eventId]
      )
    ).rows[0];
    if (!t) return 'invalid';
    if (ev.status === 'cancelled') return 'event_cancelled';
    if (t.status !== 'confirmed') return 'not_confirmed';
    if (t.checked_in) return 'already_used';
    // status continua confirmed, só marca a entrada
    await c.query('update tickets set checked_in = true, checked_in_at = now() where id = $1', [t.id]);
    return 'ok';
  });
  return { outcome, message: CHECKIN_MESSAGE[outcome] };
}
