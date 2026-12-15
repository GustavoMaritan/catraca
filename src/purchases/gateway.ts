// Gateway de pagamento simulado (modo padrão). Decide resultado e atraso pelo final do cartão.
export type GatewayResult = 'approve' | 'decline';
export type Charge = { result: GatewayResult; delayMs: number };

const RULES: Record<string, { result: GatewayResult; min: number; max: number }> = {
  '0001': { result: 'approve', min: 2, max: 5 },
  '0002': { result: 'decline', min: 2, max: 5 },
  '0003': { result: 'approve', min: 30, max: 40 },
  '0004': { result: 'decline', min: 30, max: 40 },
};
const DEFAULT_RULE = { result: 'decline' as const, min: 2, max: 5 };

export const CARD_RE = /^\d{16}$/;

export function delayFactor(): number {
  const f = Number(process.env.GATEWAY_DELAY_FACTOR ?? '1');
  return Number.isFinite(f) && f >= 0 ? f : 1;
}

// margem para o worker aplicar a resposta ainda dentro do intervalo (poll de 100ms)
const MARGIN_S = 0.3;

export function charge(cardNumber: string, rand: () => number = Math.random): Charge {
  const rule = RULES[cardNumber.slice(-4)] ?? DEFAULT_RULE;
  const seconds = rule.min + rand() * (rule.max - MARGIN_S - rule.min);
  return { result: rule.result, delayMs: Math.round(seconds * 1000 * delayFactor()) };
}
