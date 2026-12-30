import express, { NextFunction, Request, Response, Router } from 'express';
import { isoOffset } from '../dates';
import { listPublic } from '../events/service';
import { requireKey } from '../partner/key';
import { buy, findTicket } from '../purchases/service';

// API de parceiros (F04). Tudo JSON, chave antes de qualquer coisa.
export const partner = Router();

partner.use(requireKey);

partner.get('/events', async (_req, res, next) => {
  try {
    const events = await listPublic();
    res.json(
      events.map((e) => ({
        id: e.id,
        name: e.name,
        startsAt: isoOffset(e.starts_at),
        priceCents: e.price_cents,
        availableSeats: e.available,
      }))
    );
  } catch (err) {
    next(err);
  }
});

const EMAIL_RE = /^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/;
const CARD_RE = /^\d{16}$/;

// só parseia JSON depois da chave; corpo quebrado vira 422 no handler de erro
const json = express.json({ limit: '10kb' });

type PurchaseBody = { buyerEmail: string; cardNumber: string };

function validPurchase(body: unknown): PurchaseBody | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || buyerEmail.length > 254 || !EMAIL_RE.test(buyerEmail)) return null;
  if (typeof cardNumber !== 'string' || !CARD_RE.test(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

// F04-C03/C04: 422 -> 404 -> 409, nessa ordem
partner.post('/events/:eventId/purchases', json, async (req, res, next) => {
  try {
    const body = validPurchase(req.body);
    if (!body) {
      res.status(422).json({ error: 'invalid_request' });
      return;
    }
    const r = await buy({
      eventId: req.params.eventId,
      cardNumber: body.cardNumber,
      buyerEmail: body.buyerEmail,
      channel: 'partner',
      userId: null,
    });
    if (!r.ok) {
      if (r.error === 'sold_out') res.status(409).json({ error: 'sold_out' });
      else if (r.error === 'event_not_available') res.status(404).json({ error: 'event_not_available' });
      else res.status(422).json({ error: 'invalid_request' });
      return;
    }
    res.status(202).json({ ticketId: r.ticket.id, code: r.ticket.code, status: r.ticket.status });
  } catch (err) {
    next(err);
  }
});

// F04-C05
partner.get('/tickets/:ticketId', async (req, res, next) => {
  try {
    const t = await findTicket(req.params.ticketId);
    if (!t) {
      res.status(404).json({ error: 'ticket_not_found' });
      return;
    }
    res.json({ ticketId: t.id, code: t.code, eventId: t.event_id, status: t.status, checkedIn: t.checked_in });
  } catch (err) {
    next(err);
  }
});

partner.use((_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

partner.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  // erro do body-parser (JSON quebrado, corpo grande demais etc.)
  if (err?.type && typeof err.status === 'number' && err.status < 500) {
    res.status(422).json({ error: 'invalid_request' });
    return;
  }
  // caminho com % inválido: não é nenhuma rota
  if (err instanceof URIError) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'internal_error' });
});
