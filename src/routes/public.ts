import { Request, Router } from 'express';
import { formatLocal } from '../dates';
import { EventWithSeats, getPublic, listPublic } from '../events/service';
import { esc, page } from '../layout';
import { formatBRL } from '../money';

export const publicRoutes = Router();

publicRoutes.get('/health', (_req, res) => {
  res.json({ ok: true });
});

export function seatsLabel(n: number) {
  return n === 1 ? '1 vaga disponível' : `${n} vagas disponíveis`;
}

// vitrine (R02): só publicados
publicRoutes.get('/', async (req, res, next) => {
  try {
    const events = await listPublic();
    const body = events.length
      ? `<table><thead><tr><th>Evento</th><th>Início</th><th>Local</th><th>Preço</th><th>Vagas</th></tr></thead><tbody>${events
          .map(
            (e) => `<tr>
  <td><a href="/eventos/${encodeURIComponent(e.id)}">${esc(e.name)}</a></td>
  <td>${formatLocal(e.starts_at)}</td>
  <td>${esc(e.venue)}</td>
  <td>${formatBRL(e.price_cents)}</td>
  <td>${e.available > 0 ? seatsLabel(e.available) : 'Ingressos esgotados'}</td>
</tr>`
          )
          .join('')}</tbody></table>`
      : '<p>Nenhum evento publicado no momento.</p>';
    res.send(page('Vitrine', body, req.user));
  } catch (err) {
    next(err);
  }
});

publicRoutes.get('/eventos/:id', async (req, res, next) => {
  try {
    const e = await getPublic(req.params.id);
    if (!e) return res.status(404).send(page('Evento não encontrado', '<p>Evento não encontrado.</p>', req.user));
    res.send(eventPage(req, e));
  } catch (err) {
    next(err);
  }
});

// página pública do evento; F03 coloca aqui o formulário de compra (ou "Ingressos esgotados")
export function eventPage(req: Request, e: EventWithSeats, opts: { error?: string } = {}) {
  let buy: string;
  if (e.available <= 0) {
    buy = '<p id="compra"><strong>Ingressos esgotados</strong></p>';
  } else if (!req.user) {
    buy = `<p id="compra"><a href="/entrar">Entre</a> ou <a href="/cadastro">crie uma conta</a> para comprar.</p>`;
  } else if (req.user.role !== 'participant') {
    buy = '<p id="compra">Só participantes compram ingressos.</p>';
  } else {
    buy = `
<form id="compra" method="post" action="/eventos/${encodeURIComponent(e.id)}/comprar">
  <label>Número do cartão (16 dígitos) <input name="cardNumber" inputmode="numeric" maxlength="16" required></label>
  <p><button type="submit">Comprar 1 ingresso por ${formatBRL(e.price_cents)}</button></p>
</form>`;
  }
  return page(
    e.name,
    `${opts.error ? `<p class="erro">${esc(opts.error)}</p>` : ''}
<p><strong>Início:</strong> ${formatLocal(e.starts_at)}</p>
<p><strong>Local:</strong> ${esc(e.venue)}</p>
<p><strong>Preço:</strong> ${formatBRL(e.price_cents)}</p>
<p id="vagas">${e.available > 0 ? seatsLabel(e.available) : 'Sem vagas'}</p>
${buy}`,
    req.user
  );
}
