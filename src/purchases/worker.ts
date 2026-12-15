import { query } from '../db';

// Aplica as respostas do gateway que já venceram. Só mexe em ingresso pendente:
// se o ingresso foi cancelado/estornado antes, a resposta tardia não acha a linha (R11).
export async function resolveDue(): Promise<number> {
  const rows = await query(
    `update tickets
        set status = case gateway_result when 'approve' then 'confirmed' else 'declined' end,
            resolved_at = now()
      where status = 'pending' and gateway_due_at <= now()
        and not exists (select 1 from events e where e.id = tickets.event_id and e.status = 'cancelled')
      returning id`
  );
  return rows.length;
}

let timer: NodeJS.Timeout | undefined;
let running = false;

export function startWorker(pollMs = Number(process.env.GATEWAY_POLL_MS ?? 100)) {
  if (timer) return;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await resolveDue();
    } catch (err) {
      console.error('worker do gateway:', err);
    } finally {
      running = false;
    }
  }, pollMs);
}

export async function stopWorker() {
  if (timer) clearInterval(timer);
  timer = undefined;
  while (running) await new Promise((r) => setTimeout(r, 10));
}
