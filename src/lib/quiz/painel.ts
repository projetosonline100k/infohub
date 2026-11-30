// Painel do quiz (11/11/2026, Davi: "uma visualização desse tipo, com essas funções"): as contas por trás dos números
// (visitas, funil, tendência contra o período anterior, insight, leads por etapa). Sem React nem importações: testável.

export type UtmLida = { utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_content?: string; utm_term?: string } | null;
export interface EventoQuiz { sessao: string; tipo: "visita" | "passo" | "fim" | "cta"; passo: number; criado_em: string; utm?: UtmLida; detalhe?: string | null }
export type StatusLead = "novo" | "em_contato" | "convertido";
export interface LeadQuiz {
  id: string; perfil: string | null; nome: string | null; email: string | null; whatsapp: string | null; criada_em: string;
  respostas: { pergunta: string; resposta: string | null }[]; status: StatusLead; utm?: UtmLida; sessao?: string | null;
}
export interface PassoInfo { rotulo: string; tipo: "intro" | "pergunta" | "tela" | "captura" | "fim" | "nome"; /** Tela de livros para curtir: a jornada mostra aqui o que o lead curtiu. */ livros?: boolean }
export interface Janela { visitas: number; comecaram: number; terminaram: number; leads: number; cta: number }
export interface Painel {
  atual: Janela; anterior: Janela | null;
  funil: { rotulo: string; tipo: PassoInfo["tipo"]; n: number }[];
  pior: number;   // índice da tela ONDE mais gente para: viu essa tela e não chegou na seguinte (-1 se não há)
  porDia: { dia: string; n: number }[];
  /** Só quando o período é "hoje" (dias < 1): visitas de cada hora do dia, da meia-noite até agora. */
  porHora: { hora: number; n: number }[] | null;
  /** Dia a dia dentro do período (19/11): para achar os dias bons e ruins e cruzar com as alterações. */
  diario: LinhaDia[];
}
export interface LinhaDia { dia: string; visitas: number; comecaram: number; terminaram: number; cta: number; leads: number }

const DIA = 86_400_000;
// Dia no fuso do Mac (19/11): o dia que o Davi enxerga, não o dia em UTC (a noite de 23h cairia no dia seguinte).
const dia = (t: number) => new Date(t).toLocaleDateString("sv-SE");

/** `dias` = 0 → desde sempre (sem período anterior). `dias` fracionado (< 1) = "hoje": da meia-noite até agora, comparando com o mesmo trecho de ontem. */
export function calcularPainel(p: { passos: PassoInfo[]; eventos: EventoQuiz[]; leads: LeadQuiz[]; dias: number; agora?: number; /** Período escolhido (ms): de (inclusive) até (exclusivo). Vale no lugar de `dias`. */ de?: number; ate?: number; /** Intro pulada: a 1ª pergunta já abre sozinha (registra "passo 1" na hora), então só conta como começou quem passou dela. */ pulouIntro?: boolean }): Painel {
  const agora = p.ate !== undefined ? p.ate : (p.agora ?? Date.now());
  const custom = p.de !== undefined && p.ate !== undefined;
  const dur = custom ? Math.max(1, p.ate! - p.de!) : p.dias * DIA;
  const inicio = custom ? p.de! : (p.dias ? agora - p.dias * DIA : 0);
  const inicioAnterior = custom ? p.de! - dur : (p.dias ? agora - 2 * p.dias * DIA : 0);
  const minimo = p.pulouIntro ? 2 : 1;   // passo mínimo para valer "começou"
  // Cada sessão vale no dia do primeiro evento dela.
  const sessoes = new Map<string, { t: number; visita: boolean; max: number; fim: boolean; cta: boolean }>();
  for (const e of p.eventos) {
    const t = Date.parse(e.criado_em);
    const s = sessoes.get(e.sessao) ?? { t, visita: false, max: 0, fim: false, cta: false };
    s.t = Math.min(s.t, t);
    if (e.tipo === "visita") s.visita = true;
    if (e.tipo === "passo") s.max = Math.max(s.max, e.passo);
    if (e.tipo === "fim") s.fim = true;
    if (e.tipo === "cta") s.cta = true;
    sessoes.set(e.sessao, s);
  }
  const janela = (de: number, ate: number): { j: Janela; lista: { t: number; max: number }[] } => {
    const dentro = [...sessoes.values()].filter((s) => s.visita && s.t >= de && s.t < ate);
    return {
      j: {
        visitas: dentro.length, comecaram: dentro.filter((s) => s.max >= minimo).length, terminaram: dentro.filter((s) => s.fim).length,
        cta: dentro.filter((s) => s.cta).length,
        leads: p.leads.filter((l) => { const t = Date.parse(l.criada_em); return t >= de && t < ate; }).length,
      },
      lista: dentro,
    };
  };
  const cur = janela(inicio, agora + 1);
  const ant = custom || p.dias ? janela(inicioAnterior, inicio).j : null;
  const funil = p.passos.map((s, i) => ({ rotulo: s.rotulo, tipo: s.tipo, n: cur.lista.filter((x) => x.max >= i).length }));
  let pior = -1, perda = 0;
  for (let i = 1; i < funil.length; i++) {
    const d = funil[i - 1].n - funil[i].n;
    if (d > perda) { perda = d; pior = i - 1; }
  }
  const n = custom ? Math.max(1, Math.ceil(dur / DIA)) : Math.max(1, Math.ceil(p.dias || 14));
  const fimDias = custom ? p.ate! - 1 : agora;   // `ate` é exclusivo: o último dia do período é o do instante anterior
  const dias = Array.from({ length: n }, (_, k) => dia(fimDias - (n - 1 - k) * DIA));
  const visitaveis = [...sessoes.values()].filter((s) => s.visita);
  const porDia = dias.map((d) => ({ dia: d, n: visitaveis.filter((s) => dia(s.t) === d).length }));
  const diario: LinhaDia[] = dias.map((d) => {
    const ss = visitaveis.filter((s) => dia(s.t) === d);
    return { dia: d, visitas: ss.length, comecaram: ss.filter((s) => s.max >= minimo).length, terminaram: ss.filter((s) => s.fim).length, cta: ss.filter((s) => s.cta).length,
      leads: p.leads.filter((l) => dia(Date.parse(l.criada_em)) === d).length };
  });
  const umDia = (p.dias > 0 && p.dias < 1) || (custom && dur <= DIA + 1);
  const horas = custom ? (p.ate! > Date.now() ? new Date().getHours() + 1 : 24) : new Date(agora).getHours() + 1;
  const porHora = umDia ? Array.from({ length: horas }, (_, h) => ({ hora: h, n: cur.lista.filter((x) => new Date(x.t).getHours() === h).length })) : null;
  return { atual: cur.j, anterior: ant, funil, pior, porDia, porHora, diario };
}

export interface EtapaFunil { rotulo: string; tipo: PassoInfo["tipo"] | "checkout" | "compra"; n: number; /** Quantos pararam NESTA etapa (chegaram nela e não na seguinte). Na última é 0. */ saiu: number; saiuPct: number }
/** O funil de ponta a ponta (29/11, Davi: "quero ver o funil todo completo, com todas as perguntas"): cada tela do quiz e, no fim, checkout e compra. */
export function funilDePontaAPonta(painel: Pick<Painel, "funil">, conversao: { clicaram: number; compraram: number }): EtapaFunil[] {
  const etapas: { rotulo: string; tipo: EtapaFunil["tipo"]; n: number }[] = [
    ...painel.funil.map((p, i) => (i ? p : { ...p, rotulo: "Visitas" })),
    { rotulo: "Foram ao checkout", tipo: "checkout", n: conversao.clicaram },
    { rotulo: "Compraram", tipo: "compra", n: conversao.compraram },
  ];
  return etapas.map((e, i) => {
    const saiu = i + 1 < etapas.length ? Math.max(0, e.n - etapas[i + 1].n) : 0;   // checkout e compra vêm das vendas: nunca "perda negativa"
    return { ...e, saiu, saiuPct: porcento(saiu, e.n) };
  });
}

/** "+120%", "-30%", "novo" (antes era zero) ou null (sem como comparar). */
export function variacao(atual: number, anterior: number | undefined | null): { texto: string; sobe: boolean } | null {
  if (anterior == null) return null;
  if (anterior === 0) return atual > 0 ? { texto: "novo", sobe: true } : null;
  const v = Math.round(((atual - anterior) / anterior) * 100);
  return { texto: `${v > 0 ? "+" : ""}${v}%`, sobe: v >= 0 };
}

export const porcento = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** A recomendação para a tela que mais perde gente. */
export function insightDoPior(painel: Painel): string | null {
  const passo = painel.funil[painel.pior], depois = painel.funil[painel.pior + 1];
  if (!passo || !depois) return null;
  const perdeu = passo.n - depois.n;
  if (perdeu <= 0) return null;
  const pc = porcento(perdeu, passo.n);
  if (passo.tipo === "tela") return `A tela de respiro concentra o maior abandono (${pc}% saem aqui). Experimente deixá-la mais curta e com um CTA claro para a próxima etapa.`;
  if (passo.tipo === "captura") return `O pedido de contato perde ${pc}% de quem chega nele. Peça só o WhatsApp, explique para que serve ou mova para depois de uma tela de resultado parcial.`;
  if (passo.tipo === "pergunta") return `Esta pergunta perde ${pc}% de quem chega nela. Simplifique o texto, reduza as opções ou troque a ordem.`;
  if (passo.tipo === "fim") return `${pc}% saem antes do resultado. Confira se a tela de carregamento não demora e se a promessa do começo aparece aqui.`;
  return `A abertura perde ${pc}% dos visitantes. Teste um título mais direto e uma imagem mais forte.`;
}

/** Onde a pessoa estava: "Terminou" ou a última pergunta respondida. */
export function etapaDoLead(l: Pick<LeadQuiz, "respostas">, perguntas: string[]): string {
  const n = l.respostas?.length ?? 0;
  if (n >= perguntas.length) return "Terminou";
  return n ? `P${n}. ${perguntas[n - 1] ?? ""}`.trim() : "Abertura";
}

/** Coluna do lead no kanban (25/11): quem comprou está em "convertido" mesmo que ninguém tenha mudado o status à mão; os outros ficam no status marcado. */
export const colunaDoLead = (l: Pick<LeadQuiz, "status">, comprou: boolean): StatusLead => (comprou ? "convertido" : l.status);

/** Para cada pergunta, quantas pessoas escolheram cada resposta (na ordem em que as perguntas aparecem). */
export function agruparRespostas(leads: Pick<LeadQuiz, "respostas">[]): { pergunta: string; total: number; opcoes: [string, number][] }[] {
  const mapa = new Map<string, Map<string, number>>();
  for (const l of leads) {
    for (const r of l.respostas ?? []) {
      const m = mapa.get(r.pergunta) ?? new Map<string, number>();
      const k = r.resposta ?? "—";
      m.set(k, (m.get(k) ?? 0) + 1);
      mapa.set(r.pergunta, m);
    }
  }
  return [...mapa.entries()].map(([pergunta, m]) => ({ pergunta, total: [...m.values()].reduce((a, b) => a + b, 0), opcoes: [...m.entries()].sort((a, b) => b[1] - a[1]) }));
}

const aspas = (v: string) => `"${v.replace(/"/g, '""')}"`;
export function leadsParaCsv(leads: LeadQuiz[], perguntas: string[]): string {
  const cab = ["Data", "Nome", "E-mail", "WhatsApp", "Perfil", "Etapa", "Status"];
  const linhas = leads.map((l) => [l.criada_em.slice(0, 16).replace("T", " "), l.nome ?? "", l.email ?? "", l.whatsapp ?? "", l.perfil ?? "", etapaDoLead(l, perguntas), l.status].map(aspas).join(","));
  return [cab.map(aspas).join(","), ...linhas].join("\n");
}


// ---------------------------------------------------------------- Origem do tráfego (UTM)

export interface LinhaOrigem { source: string; medium: string; campaign: string; content: string; visitas: number; leads: number; terminaram: number; checkout: number }
const chaveOrigem = (u: UtmLida | undefined) => [u?.utm_source ?? "", u?.utm_medium ?? "", u?.utm_campaign ?? "", u?.utm_content ?? ""] as const;

/** Visitas, terminaram e leads por origem (source/medium/campaign/content). Sem UTM = tudo vazio ("direto"). */
export function origens(eventos: EventoQuiz[], leads: Pick<LeadQuiz, "utm">[]): LinhaOrigem[] {
  const mapa = new Map<string, LinhaOrigem>();
  const linha = (u: UtmLida | undefined) => {
    const [source, medium, campaign, content] = chaveOrigem(u);
    const k = [source, medium, campaign, content].join("|");
    let l = mapa.get(k);
    if (!l) { l = { source, medium, campaign, content, visitas: 0, leads: 0, terminaram: 0, checkout: 0 }; mapa.set(k, l); }
    return l;
  };
  const utmDaSessao = new Map<string, UtmLida | undefined>();
  for (const e of eventos) if (e.tipo === "visita") utmDaSessao.set(e.sessao, e.utm);
  for (const [, u] of utmDaSessao) linha(u).visitas++;
  for (const e of eventos) if (e.tipo === "fim" && utmDaSessao.has(e.sessao)) linha(utmDaSessao.get(e.sessao)).terminaram++;
  for (const e of eventos) if (e.tipo === "cta" && utmDaSessao.has(e.sessao)) linha(utmDaSessao.get(e.sessao)).checkout++;
  for (const l of leads) linha(l.utm).leads++;
  return [...mapa.values()].sort((a, b) => b.visitas - a.visitas || b.leads - a.leads);
}

interface LinkUtm { utm_source: string; utm_medium?: string | null; utm_campaign?: string | null; utm_content?: string | null }
/** A linha da origem é deste link? Compara só o que o link define (source sempre; o resto, se preenchido). */
export function ehDoLink(l: LinkUtm, o: { source: string; medium: string; campaign: string; content: string }): boolean {
  return o.source === l.utm_source && (!l.utm_medium || o.medium === l.utm_medium) && (!l.utm_campaign || o.campaign === l.utm_campaign) && (!l.utm_content || o.content === l.utm_content);
}
export function estatisticaDoLink(l: LinkUtm, linhas: LinhaOrigem[]) {
  const d = linhas.filter((o) => ehDoLink(l, o));
  const visitas = d.reduce((s, o) => s + o.visitas, 0), leads = d.reduce((s, o) => s + o.leads, 0), terminaram = d.reduce((s, o) => s + o.terminaram, 0);
  return { visitas, leads, terminaram, conversao: porcento(leads, visitas) };
}
/** Vendas (da Eduzz/Kiwify/Hotmart) que vieram com a UTM deste link. */
export function vendasDoLink(l: LinkUtm, vendas: { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null; valor: number | null }[]) {
  const d = vendas.filter((v) => ehDoLink(l, { source: v.utm_source ?? "", medium: v.utm_medium ?? "", campaign: v.utm_campaign ?? "", content: v.utm_content ?? "" }));
  return { n: d.length, total: d.reduce((s, v) => s + Number(v.valor ?? 0), 0) };
}


// ---------------------------------------------------------------- Conversão (checkout e compra)

export interface VendaPlataforma { transacao_id?: string | null; tipo: string; comprador_email?: string | null; comprador_telefone?: string | null; valor: number | null; data: string }
export interface EstadoCompra { clicouCheckout: boolean; compra: { valor: number; data: string } | null }
const normEmail = (e: string | null | undefined) => (e ?? "").trim().toLowerCase();
/** Chave do telefone (igual a public.fone_chave): os últimos 8 dígitos, ignorando +55, DDD, nono dígito e formatação. "" se tiver menos de 8. */
export const foneChave = (t: string | null | undefined) => { const d = (t ?? "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-8) : ""; };

/**
 * Para cada lead: clicou na oferta (evento "cta" da mesma sessão da visita) e comprou (venda com o e-mail dele, sem reembolso).
 * A venda vem da Eduzz/Kiwify/Hotmart; o elo é o e-mail que a pessoa deixou no quiz ou, sem e-mail igual, o telefone (20/11: lead que só deixou o WhatsApp).
 */
export function estadoDosLeads(leads: (Pick<LeadQuiz, "id" | "email" | "sessao" | "criada_em"> & { whatsapp?: string | null })[], eventos: Pick<EventoQuiz, "sessao" | "tipo">[], vendas: VendaPlataforma[]): Map<string, EstadoCompra> {
  const cta = new Set(eventos.filter((e) => e.tipo === "cta").map((e) => e.sessao));
  const reembolsadas = new Set(vendas.filter((v) => v.tipo === "reembolso" && v.transacao_id).map((v) => v.transacao_id as string));
  const porEmail = new Map<string, VendaPlataforma[]>();
  const porFone = new Map<string, VendaPlataforma[]>();
  for (const v of vendas) {
    if (v.tipo !== "venda" || (v.transacao_id && reembolsadas.has(v.transacao_id))) continue;
    const k = normEmail(v.comprador_email), f = foneChave(v.comprador_telefone);
    if (k) porEmail.set(k, [...(porEmail.get(k) ?? []), v]);
    if (f) porFone.set(f, [...(porFone.get(f) ?? []), v]);
  }
  const r = new Map<string, EstadoCompra>();
  for (const l of leads) {
    // Só conta a compra feita DEPOIS de a pessoa virar lead (15/11, Davi: "diz que compraram, mas não achei na Eduzz"): quem já era cliente antes do quiz
    // (ex.: plano mensal de setembro) deixava o e-mail e a venda antiga entrava como se o quiz tivesse vendido. O dia vale no horário de Brasília.
    const dia = l.criada_em ? new Date(new Date(l.criada_em).getTime() - 3 * 3600_000).toISOString().slice(0, 10) : null;
    const fone = foneChave(l.whatsapp);
    const dela = [...new Set([...(l.email ? porEmail.get(normEmail(l.email)) ?? [] : []), ...(fone ? porFone.get(fone) ?? [] : [])])].filter((v) => !dia || v.data >= dia);
    const compra = dela.length ? { valor: dela.reduce((t, v) => t + Number(v.valor ?? 0), 0), data: dela.reduce((m, v) => (v.data > m ? v.data : m), "") } : null;
    r.set(l.id, { clicouCheckout: !!l.sessao && cta.has(l.sessao) || !!compra, compra });   // quem comprou, no mínimo passou pelo checkout
  }
  return r;
}

export interface ResumoConversao { leads: number; clicaram: number; compraram: number; receita: number; quentes: number }
/** Os números do período: leads, quantos chegaram ao checkout, quantos compraram, a receita e os "quentes" (clicaram e não compraram). */
export function resumoConversao(leads: Pick<LeadQuiz, "id" | "criada_em">[], estados: Map<string, EstadoCompra>, dias: number, agora = Date.now(), janela?: { de: number; ate: number }): ResumoConversao {
  const inicio = janela ? janela.de : (dias ? agora - dias * 86_400_000 : 0);
  const r: ResumoConversao = { leads: 0, clicaram: 0, compraram: 0, receita: 0, quentes: 0 };
  for (const l of leads) {
    if (Date.parse(l.criada_em) < inicio || (janela && Date.parse(l.criada_em) >= janela.ate)) continue;
    r.leads++;
    const e = estados.get(l.id);
    if (!e) continue;
    if (e.clicouCheckout) r.clicaram++;
    if (e.compra) { r.compraram++; r.receita += e.compra.valor; }
    else if (e.clicouCheckout) r.quentes++;
  }
  return r;
}
