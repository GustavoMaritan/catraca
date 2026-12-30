import { Router } from 'express';
import { requireRole } from '../auth';
import { query } from '../db';
import { formatLocal } from '../dates';
import { getPublic } from '../events/service';
import { field } from '../form';
import { esc, page } from '../layout';
import { buy, TICKET_LABEL, TicketStatus } from '../purchases/service';
import { eventPage } from './public';

export const tickets = Router();

// compra na vitrine (R06, R07)
tickets.post('/eventos/:id/comprar', requireRole('participant'), async (req, res, next) => {
  try {
    const r = await buy({
      eventId: req.params.id,
      cardNumber: field(req.body.cardNumber),
      channel: 'web',
      userId: req.user!.id,
      buyerEmail: req.user!.email,
    });
    if (r.ok) return res.redirect(303, '/meus-ingressos');

    const e = await getPublic(req.params.id);
    if (r.error === 'event_not_available' || !e) {
      return res.status(404).send(page('Evento não encontrado', '<p>Evento não encontrado.</p>', req.user));
    }
    if (r.error === 'invalid_card') {
      return res.status(422).send(eventPage(req, e, { error: 'Cartão inválido: informe 16 dígitos' }));
    }
    // sold_out: a página já mostra "Ingressos esgotados" no lugar do formulário
    return res.status(409).send(eventPage(req, { ...e, available: 0 }, { error: 'Ingressos esgotados' }));
  } catch (err) {
    next(err);
  }
});

// R09
tickets.get('/meus-ingressos', requireRole('participant'), async (req, res, next) => {
  try {
    const rows = await query<{ name: string; starts_at: Date; status: TicketStatus; code: string; event_id: string }>(
      `select e.name, e.starts_at, e.id as event_id, t.status, t.code
         from tickets t join events e on e.id = t.event_id
        where t.user_id = $1
        order by t.created_at desc`,
      [req.user!.id]
    );
    const body = rows.length
      ? `<p>Pagamentos levam alguns segundos para serem confirmados: recarregue a página.</p>
<table><thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Código</th></tr></thead><tbody>${rows
          .map(
            (t) => `<tr>
  <td>${esc(t.name)}</td>
  <td>${formatLocal(t.starts_at)}</td>
  <td class="status-${t.status}">${TICKET_LABEL[t.status]}</td>
  <td><code>${esc(t.code)}</code></td>
</tr>`
          )
          .join('')}</tbody></table>`
      : '<p>Você ainda não tem ingressos. <a href="/">Ver eventos</a></p>';
    res.send(page('Meus ingressos', body, req.user));
  } catch (err) {
    next(err);
  }
});
