import { registerManageSection } from '../events/manage';
import { esc } from '../layout';
import { formatBRL } from '../money';
import { forEvent } from './service';

// seções da gestão da F05: painel (R12) e check-in (R10)

registerManageSection({
  order: 15,
  render: async ({ event }) => {
    const p = await forEvent(event);
    const item = (k: string, label: string, value: string | number) => `<dt>${label}</dt><dd data-k="${k}">${value}</dd>`;
    // numa linha só, de propósito: fica fácil de conferir com grep
    const dl =
      '<dl id="painel">' +
      item('confirmados', 'Confirmados', p.confirmed) +
      item('pendentes', 'Pendentes', p.pending) +
      item('checkins', 'Check-ins', p.checkins) +
      item('vagas', 'Vagas disponíveis', p.available) +
      item('receita', 'Receita', formatBRL(p.revenueCents)) +
      item('estornados', 'Estornados', p.refunded) +
      '</dl>';
    return `
<section id="painel-evento">
  <h2>Painel</h2>
  ${dl}
</section>`;
  },
});

registerManageSection({
  order: 25,
  render: ({ event, flash }) => {
    if (event.status === 'draft') return '';
    const result = typeof flash.checkinMessage === 'string' ? `<p id="checkin-resultado">${esc(flash.checkinMessage)}</p>` : '';
    return `
<section id="checkin">
  <h2>Check-in</h2>
  ${result}
  <form method="post" action="/organizador/eventos/${encodeURIComponent(event.id)}/checkin">
    <label>Código do ingresso <input name="code" required maxlength="20" autocomplete="off" autofocus></label>
    <button type="submit">Validar</button>
  </form>
</section>`;
  },
});
