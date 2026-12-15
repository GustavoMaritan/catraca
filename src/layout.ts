import type { User } from './auth';

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nav(user?: User): string {
  const links = ['<a href="/">Vitrine</a>'];
  if (user?.role === 'organizer') links.push('<a href="/organizador">Meus eventos</a>');
  if (user?.role === 'participant') links.push('<a href="/meus-ingressos">Meus ingressos</a>');
  if (user) {
    links.push(
      `<span>${esc(user.name)}</span>`,
      '<form method="post" action="/sair" class="inline"><button type="submit">Sair</button></form>'
    );
  } else {
    links.push('<a href="/entrar">Entrar</a>', '<a href="/cadastro">Criar conta</a>');
  }
  return links.join(' ');
}

export function page(title: string, body: string, user?: User): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Catraca</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 860px; margin: 0 auto; padding: 0 16px 40px; color: #222; }
  header { display: flex; gap: 14px; align-items: center; padding: 14px 0; border-bottom: 1px solid #ddd; margin-bottom: 20px; flex-wrap: wrap; }
  header strong { margin-right: auto; }
  form.inline { display: inline; }
  label { display: block; margin: 10px 0 4px; }
  input { padding: 6px; min-width: 260px; }
  button { padding: 6px 12px; cursor: pointer; }
  .erro { color: #b00020; }
  .ok { color: #116611; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #eee; }
</style>
</head>
<body>
<header><strong>Catraca</strong> ${nav(user)}</header>
<main>
<h1>${esc(title)}</h1>
${body}
</main>
</body>
</html>`;
}
