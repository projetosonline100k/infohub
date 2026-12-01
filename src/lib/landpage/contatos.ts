// Contatos que chegam pelo pop-up da land page: contas, busca e cópia para planilha (a tela é ContatosLandpage).
export interface ContatoDaPagina { id: string; nome: string; email: string; whatsapp: string; plano: string | null; utm: Record<string, string> | null; criado_em: string }
export type FiltroContato = "todos" | "sem_plano" | "com_plano";

export function resumoDosContatos(lista: ContatoDaPagina[], agora = new Date()) {
  const hoje = agora.toDateString();
  const comPlano = lista.filter((c) => c.plano).length;
  return { total: lista.length, hoje: lista.filter((c) => new Date(c.criado_em).toDateString() === hoje).length, comPlano, semPlano: lista.length - comPlano };
}

export function filtrarContatos(lista: ContatoDaPagina[], busca: string, filtro: FiltroContato) {
  const q = busca.trim().toLowerCase(), digitos = q.replace(/\D/g, "");
  return lista.filter((c) => (filtro === "todos" || (filtro === "com_plano") === !!c.plano)
    && (!q || c.nome.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (digitos.length >= 4 && c.whatsapp.includes(digitos))));
}

/** De onde a pessoa veio, pelas UTMs do link. */
export const origemDoContato = (c: ContatoDaPagina) => [c.utm?.utm_source, c.utm?.utm_campaign, c.utm?.utm_content].filter(Boolean).join(" · ") || "sem origem no link";

/** Número com o 55, para abrir a conversa. */
export const numeroParaWhatsapp = (n: string) => (n.length <= 11 ? `55${n}` : n);

/** Texto separado por tabulação (cola direto na planilha). Nome e e-mail vêm do público: nada pode virar fórmula. */
export function contatosParaPlanilha(lista: ContatoDaPagina[]) {
  const limpo = (s: string) => { const t = s.replace(/[\t\r\n]+/g, " ").trim(); return /^[=+\-@]/.test(t) ? `'${t}` : t; };
  const linhas = lista.map((c) => [new Date(c.criado_em).toLocaleString("pt-BR"), c.nome, c.whatsapp, c.email, c.plano ?? "", origemDoContato(c)].map(limpo).join("\t"));
  return [["Data", "Nome", "WhatsApp", "E-mail", "Plano clicado", "Origem"].join("\t"), ...linhas].join("\n");
}
