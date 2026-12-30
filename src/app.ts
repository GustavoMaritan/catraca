import express, { NextFunction, Request, Response } from 'express';
import { currentUser } from './auth';
import { page } from './layout';
import { accounts } from './routes/accounts';
import { organizer } from './routes/organizer';
import { partner } from './routes/partner';
import { publicRoutes } from './routes/public';
import { tickets } from './routes/tickets';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // a api tem parser e erros próprios, então entra antes dos parsers das páginas
  app.use('/api/partner', partner);
  app.use(express.urlencoded({ extended: false }));
  app.use(currentUser);

  app.use(publicRoutes);
  app.use(accounts);
  app.use(organizer);
  app.use(tickets);

  app.use((req, res) => {
    res.status(404).send(page('Página não encontrada', '<p>Nada por aqui.</p>', req.user));
  });

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    // erro de quem chamou (URL com % inválido, corpo grande demais): não é falha do servidor
    const status = err instanceof URIError ? 400 : err?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).send(page('Requisição inválida', '<p>Não deu para entender a requisição.</p>', req.user));
      return;
    }
    console.error(err);
    res.status(500).send(page('Erro', '<p>Algo deu errado. Tente de novo.</p>', req.user));
  });

  return app;
}
