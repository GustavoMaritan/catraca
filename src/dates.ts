// O sistema trabalha em horário de Brasília fixo (-03:00), ver PRD.
export const OFFSET = '-03:00';
const OFFSET_MS = -3 * 60 * 60 * 1000;

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

// "2026-12-05T21:00" (datetime-local) -> Date, interpretando como -03:00
export function parseLocal(input: unknown): Date | null {
  const s = String(input ?? '').trim();
  const m = LOCAL_RE.exec(s);
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${se ?? '00'}${OFFSET}`);
  if (Number.isNaN(date.getTime())) return null;
  // rejeita datas que o Date "corrige" (ex.: 31/02)
  return toInputValue(date) === `${y}-${mo}-${d}T${h}:${mi}` ? date : null;
}

function shifted(date: Date) {
  const s = new Date(date.getTime() + OFFSET_MS);
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    y: s.getUTCFullYear(),
    mo: p(s.getUTCMonth() + 1),
    d: p(s.getUTCDate()),
    h: p(s.getUTCHours()),
    mi: p(s.getUTCMinutes()),
    se: p(s.getUTCSeconds()),
  };
}

export function toInputValue(date: Date): string {
  const { y, mo, d, h, mi } = shifted(date);
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

export function formatLocal(date: Date): string {
  const { y, mo, d, h, mi } = shifted(date);
  return `${d}/${mo}/${y} ${h}:${mi}`;
}

// ISO 8601 com offset, formato da API de parceiros
export function isoOffset(date: Date): string {
  const { y, mo, d, h, mi, se } = shifted(date);
  return `${y}-${mo}-${d}T${h}:${mi}:${se}${OFFSET}`;
}
