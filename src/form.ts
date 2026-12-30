// campo repetido no formulário chega como array; vale o último valor
export function field(v: unknown): string {
  // o Postgres não guarda byte nulo em texto
  return String((Array.isArray(v) ? v[v.length - 1] : v) ?? '').replace(/\0/g, '');
}
