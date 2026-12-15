import type { Request } from 'express';
import type { EventRow } from './service';

// A página de gestão é montada por seções. F02 registra dados/edição/publicação;
// check-in, painel (F05) e cancelamento (F06) entram como novas seções.
export type ManageContext = {
  req: Request;
  event: EventRow;
  occupied: number;
  available: number;
  // mensagens/valores que a rota quer repassar (ex.: erros de validação, resultado de check-in)
  flash: Record<string, unknown>;
};

export type ManageSection = { order: number; render: (ctx: ManageContext) => string | Promise<string> };

const sections: ManageSection[] = [];

export function registerManageSection(section: ManageSection) {
  sections.push(section);
  sections.sort((a, b) => a.order - b.order);
}

export async function renderSections(ctx: ManageContext): Promise<string> {
  const parts: string[] = [];
  for (const s of sections) parts.push(await s.render(ctx));
  return parts.join('\n');
}
