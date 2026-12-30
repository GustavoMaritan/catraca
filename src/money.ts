// maior valor que cabe na coluna int do banco: R$ 21.474.836,47
export const MAX_CENTS = 2_147_483_647;

// "100", "100,5", "100,50", "100.50" -> centavos. Inválido -> null
export function parseReais(input: unknown): number | null {
  const s = String(input ?? '').trim();
  const m = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatBRL(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cent = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}R$ ${reais},${cent}`;
}

// valor para preencher o input do formulário: 10050 -> "100,50"
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}
