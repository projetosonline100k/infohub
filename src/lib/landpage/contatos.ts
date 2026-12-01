// Contatos que chegam pelo pop-up da land page: contas, busca e cópia para planilha (a tela é ContatosLandpage).
export interface ContatoDaPagina { id: string; nome: string; email: string; whatsapp: string; plano: string | null; utm: Record<string, string> | null; criado_em: string }
export type FiltroContato = "todos" | "sem_plano" | "com_plano";

/** DDD + 8 últimos dígitos: o mesmo telefone com ou sem 55 e nono dígito (regra do banco, fone_br). */
export function chaveDoTelefone(t: string | null | undefined) {
  let d = (t ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d.slice(0, 2) + d.slice(-8) : null;
}
/** Ids que a conversa pode ter no WhatsApp: com e sem o nono dígito. O primeiro é o do número como foi digitado. */
export function idsDeConversa(telefone: string) {
  let d = telefone.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return [];
  const outro = d.length === 11 && d[2] === "9" ? d.slice(0, 2) + d.slice(3) : d.length === 10 ? `${d.slice(0, 2)}9${d.slice(2)}` : null;
  return [d, outro].filter(Boolean).map((n) => `55${n}@c.us`);
}
export interface PessoaContato extends ContatoDaPagina { vezes: number }
/** Quem preencheu mais de uma vez vira uma pessoa só: dados do mais recente; vale o último plano clicado e a origem que existir. */
export function agruparPorPessoa(lista: ContatoDaPagina[]): PessoaContato[] {
  const pessoas = new Map<string, PessoaContato>();
  for (const c of [...lista].sort((a, b) => b.criado_em.localeCompare(a.criado_em))) {
    const chave = chaveDoTelefone(c.whatsapp) ?? c.email.toLowerCase();
    const ja = pessoas.get(chave);
    if (!ja) pessoas.set(chave, { ...c, vezes: 1 });
    else { ja.vezes += 1; ja.plano ??= c.plano; if (!ja.utm || (!afiliadoDaUtm(ja.utm) && afiliadoDaUtm(c.utm))) ja.utm = c.utm ?? ja.utm; }
  }
  return [...pessoas.values()];
}
export interface EtapaCrm { id: string; chave: string | null; nome: string; ordem: number }
export interface PessoaCrm { id: string; etapa_id: string | null; email: string | null; telefone: string | null }
export const achaNoCrm = (c: ContatoDaPagina, crm: PessoaCrm[]) =>
  crm.find((p) => chaveDoTelefone(p.telefone) !== null && chaveDoTelefone(p.telefone) === chaveDoTelefone(c.whatsapp)) ?? crm.find((p) => p.email?.toLowerCase() === c.email.toLowerCase());

export function resumoDosContatos(lista: ContatoDaPagina[], agora = new Date()) {
  const hoje = agora.toDateString();
  const comPlano = lista.filter((c) => c.plano).length;
  return { total: lista.length, hoje: lista.filter((c) => new Date(c.criado_em).toDateString() === hoje).length, comPlano, semPlano: lista.length - comPlano };
}

export function filtrarContatos(lista: ContatoDaPagina[], busca: string, filtro: FiltroContato) {
  const q = busca.trim().toLowerCase(), digitos = q.replace(/\D/g, "");
  return lista.filter((c) => (filtro === "todos" || (filtro === "com_plano") === !!c.plano)
    && (!q || c.nome.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (afiliadoDaUtm(c.utm)?.includes(q) ?? false) || (digitos.length >= 4 && c.whatsapp.includes(digitos))));
}

/** De onde a pessoa veio, pelas UTMs do link. */
export const origemDoContato = (c: ContatoDaPagina) => {
  const afiliado = afiliadoDaUtm(c.utm);
  return afiliado ? `link de afiliado: ${afiliado}` : [c.utm?.utm_source, c.utm?.utm_campaign, c.utm?.utm_content].filter(Boolean).join(" · ") || "sem origem no link";
};
export const afiliadoDaUtm = (utm: Record<string, string> | null | undefined) => /^aff_([a-z0-9]{3,24})$/i.exec(utm?.utm_content ?? "")?.[1].toLowerCase() ?? null;
/** Quanto cada link de afiliado trouxe. `visitas` são as UTMs das visitas. */
export function porAfiliado(pessoas: ContatoDaPagina[], visitas: (Record<string, string> | null)[]) {
  const r = new Map<string, { codigo: string; visitas: number; pessoas: number; clicaramPlano: number }>();
  const de = (codigo: string) => r.get(codigo) ?? r.set(codigo, { codigo, visitas: 0, pessoas: 0, clicaramPlano: 0 }).get(codigo)!;
  for (const u of visitas) { const a = afiliadoDaUtm(u); if (a) de(a).visitas += 1; }
  for (const c of pessoas) { const a = afiliadoDaUtm(c.utm); if (a) { de(a).pessoas += 1; if (c.plano) de(a).clicaramPlano += 1; } }
  return [...r.values()].sort((a, b) => b.pessoas - a.pessoas || b.visitas - a.visitas);
}

/** Número com o 55, para abrir a conversa. */
export const numeroParaWhatsapp = (n: string) => (n.length <= 11 ? `55${n}` : n);

/** Texto separado por tabulação (cola direto na planilha). Nome e e-mail vêm do público: nada pode virar fórmula. */
export function contatosParaPlanilha(lista: ContatoDaPagina[]) {
  const limpo = (s: string) => { const t = s.replace(/[\t\r\n]+/g, " ").trim(); return /^[=+\-@]/.test(t) ? `'${t}` : t; };
  const linhas = lista.map((c) => [new Date(c.criado_em).toLocaleString("pt-BR"), c.nome, c.whatsapp, c.email, c.plano ?? "", origemDoContato(c)].map(limpo).join("\t"));
  return [["Data", "Nome", "WhatsApp", "E-mail", "Plano clicado", "Origem"].join("\t"), ...linhas].join("\n");
}
