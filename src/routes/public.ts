import { Router } from 'express';
import { page } from '../layout';

export const publicRoutes = Router();

publicRoutes.get('/health', (_req, res) => {
  res.json({ ok: true });
});

publicRoutes.get('/', (req, res) => {
  res.send(page('Vitrine', '<p>Nenhum evento publicado no momento.</p>', req.user));
});
