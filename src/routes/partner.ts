import { NextFunction, Request, Response, Router } from 'express';
import { isoOffset } from '../dates';
import { listPublic } from '../events/service';
import { requireKey } from '../partner/key';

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

partner.use((_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

partner.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'internal_error' });
});
