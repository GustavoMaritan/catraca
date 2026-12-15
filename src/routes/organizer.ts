import { Router } from 'express';
import { requireRole } from '../auth';
import { page } from '../layout';

export const organizer = Router();

organizer.use('/organizador', requireRole('organizer'));

organizer.get('/organizador', (req, res) => {
  res.send(page('Meus eventos', '<p>Você ainda não tem eventos.</p>', req.user));
});
