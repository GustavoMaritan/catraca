import { Request, Response, Router } from 'express';
import { requireRole } from '../auth';
import { run as checkin } from '../checkin/service';
import { formatLocal, toInputValue } from '../dates';
import { renderSections, registerManageSection } from '../events/manage';
import { available, occupied } from '../events/seats';
import {
  createEvent,
  EventInput,
  EventRow,
  field,
  getOwned,
  listByOrganizer,
  publishEvent,
  STATUS_LABEL,
  updateEvent,
} from '../events/service';
import { esc, page } from '../layout';
import { centsToInput, formatBRL } from '../money';
import '../panel/sections';

export const organizer = Router();

organizer.use('/organizador', requireRole('organizer'));

function errorList(errors?: string[]) {
  if (!errors?.length) return '';
  return `<ul class="erro">${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
}

type FormValues = { name?: string; startsAt?: string; venue?: string; capacity?: string; price?: string };

function eventFields(v: FormValues) {
  return `
  <label>Nome <input name="name" value="${esc(v.name)}" required maxlength="200"></label>
  <label>Início <input name="startsAt" type="datetime-local" value="${esc(v.startsAt)}" required></label>
  <label>Local <input name="venue" value="${esc(v.venue)}" required maxlength="200"></label>
  <label>Lotação <input name="capacity" type="number" min="1" step="1" value="${esc(v.capacity)}" required></label>
  <label>Preço (R$) <input name="price" inputmode="decimal" value="${esc(v.price)}" required></label>`;
}

function formValuesFromBody(body: EventInput): FormValues {
  return {
    name: field(body.name),
    startsAt: field(body.startsAt),
    venue: field(body.venue),
    capacity: field(body.capacity),
    price: field(body.price),
  };
}

function formValuesFromEvent(e: EventRow): FormValues {
  return {
    name: e.name,
    startsAt: toInputValue(e.starts_at),
    venue: e.venue,
    capacity: String(e.capacity),
    price: centsToInput(e.price_cents),
  };
}

const manageUrl = (id: string) => `/organizador/eventos/${encodeURIComponent(id)}`;

function notFound(req: Request, res: Response) {
  res.status(404).send(page('Evento não encontrado', '<p>Evento não encontrado.</p>', req.user));
}

// ---- seções da página de gestão (R04) ----

registerManageSection({
  order: 10,
  render: ({ event, occupied: occ, available: avail }) => `
<section id="resumo">
  <p><strong>Status:</strong> ${STATUS_LABEL[event.status]}</p>
  <p><strong>Início:</strong> ${formatLocal(event.starts_at)} · <strong>Local:</strong> ${esc(event.venue)}</p>
  <p><strong>Preço:</strong> ${formatBRL(event.price_cents)} · <strong>Lotação:</strong> ${event.capacity}
     · <strong>Ocupadas:</strong> ${occ} · <strong>Vagas disponíveis:</strong> ${avail}</p>
</section>`,
});

registerManageSection({
  order: 20,
  render: ({ event }) =>
    event.status === 'draft'
      ? `
<section id="publicar">
  <h2>Publicar</h2>
  <p>Rascunhos não aparecem na vitrine nem na API de parceiros.</p>
  <form method="post" action="${manageUrl(event.id)}/publicar"><button type="submit">Publicar</button></form>
</section>`
      : '',
});

registerManageSection({
  order: 30,
  render: ({ event, flash }) => {
    if (event.status === 'cancelled') return '';
    const values = (flash.editValues as FormValues) ?? formValuesFromEvent(event);
    return `
<section id="editar">
  <h2>Editar</h2>
  ${errorList(flash.editErrors as string[])}
  <form method="post" action="${manageUrl(event.id)}">
    ${eventFields(values)}
    <p><button type="submit">Salvar</button></p>
  </form>
</section>`;
  },
});

async function renderManage(req: Request, res: Response, event: EventRow, flash: Record<string, unknown> = {}, status = 200) {
  const occ = await occupied(event.id);
  const body = await renderSections({ req, event, occupied: occ, available: available(event, occ), flash });
  res.status(status).send(page(event.name, `<p><a href="/organizador">← Meus eventos</a></p>${body}`, req.user));
}

// ---- rotas ----

organizer.get('/organizador', async (req, res, next) => {
  try {
    const events = await listByOrganizer(req.user!.id);
    const rows = events
      .map(
        (e) => `<tr>
  <td><a href="${manageUrl(e.id)}">${esc(e.name)}</a></td>
  <td>${formatLocal(e.starts_at)}</td>
  <td>${STATUS_LABEL[e.status]}</td>
  <td>${e.available} de ${e.capacity}</td>
</tr>`
      )
      .join('');
    const list = events.length
      ? `<table><thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Vagas</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p>Você ainda não tem eventos.</p>';
    res.send(page('Meus eventos', `<p><a href="/organizador/eventos/novo">+ Novo evento</a></p>${list}`, req.user));
  } catch (err) {
    next(err);
  }
});

function newEventPage(values: FormValues = {}, errors?: string[]) {
  return `
${errorList(errors)}
<form method="post" action="/organizador/eventos">
  ${eventFields(values)}
  <p><button type="submit">Criar rascunho</button></p>
</form>`;
}

organizer.get('/organizador/eventos/novo', (req, res) => {
  res.send(page('Novo evento', newEventPage(), req.user));
});

organizer.post('/organizador/eventos', async (req, res, next) => {
  try {
    const r = await createEvent(req.user!.id, req.body);
    if (!r.ok) {
      return res.status(422).send(page('Novo evento', newEventPage(formValuesFromBody(req.body), r.errors), req.user));
    }
    res.redirect(303, manageUrl(r.id));
  } catch (err) {
    next(err);
  }
});

organizer.get('/organizador/eventos/:id', async (req, res, next) => {
  try {
    const event = await getOwned(req.user!.id, req.params.id);
    if (!event) return notFound(req, res);
    await renderManage(req, res, event);
  } catch (err) {
    next(err);
  }
});

organizer.post('/organizador/eventos/:id', async (req, res, next) => {
  try {
    const r = await updateEvent(req.user!.id, req.params.id, req.body);
    if (r.ok) return res.redirect(303, manageUrl(req.params.id));
    if ('notFound' in r) return notFound(req, res);
    const event = (await getOwned(req.user!.id, req.params.id))!;
    await renderManage(req, res, event, { editErrors: r.errors, editValues: formValuesFromBody(req.body) }, 422);
  } catch (err) {
    next(err);
  }
});

organizer.post('/organizador/eventos/:id/publicar', async (req, res, next) => {
  try {
    const r = await publishEvent(req.user!.id, req.params.id);
    if (r === 'not_found') return notFound(req, res);
    if (r === 'not_draft') {
      const event = (await getOwned(req.user!.id, req.params.id))!;
      return renderManage(req, res, event, { editErrors: ['Só rascunhos podem ser publicados'] }, 409);
    }
    res.redirect(303, manageUrl(req.params.id));
  } catch (err) {
    next(err);
  }
});

// R10: check-in pela gestão; R13 via getOwned
organizer.post('/organizador/eventos/:id/checkin', async (req, res, next) => {
  try {
    const event = await getOwned(req.user!.id, req.params.id);
    if (!event) return notFound(req, res);
    const r = await checkin(event.id, field(req.body.code));
    await renderManage(req, res, event, { checkinMessage: r.message });
  } catch (err) {
    next(err);
  }
});
