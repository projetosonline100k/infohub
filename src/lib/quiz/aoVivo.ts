// Quiz ao vivo (26/11/2026, Davi: "a pessoa entrou, hoje é a 19ª, ela está aqui, avançou, eu vou vendo ela pulando"): junta os eventos de hoje
// em uma linha por visitante. Sem React nem importações com apelido: testável.
export interface EventoAoVivo { sessao: string; tipo: string; passo: number; criado_em: string; utm?: Record<string, string> | null }

/** Sem evento há mais que isto = "parou" (a pessoa pode ter fechado; o quiz não avisa quando a aba fecha). */
export const LIMITE_AO_VIVO = 2 * 60_000;

export interface Visitante {
  sessao: string; numero: number; entrou: number; ultimo: number; passo: number; terminou: boolean; checkout: boolean; aoVivo: boolean;
  /** hora em que chegou em cada tela, em ordem */
  caminho: { passo: number; em: number }[]; utm: Record<string, string> | null;
}

/** Soma eventos novos aos que já se tem (as buscas se sobrepõem de propósito). Devolve a MESMA lista se nada mudou. */
export function juntarEventos(atuais: EventoAoVivo[], novos: EventoAoVivo[]): EventoAoVivo[] {
  const chave = (e: EventoAoVivo) => `${e.sessao}|${e.tipo}|${e.passo}`;
  const vistos = new Set(atuais.map(chave));
  const faltam = novos.filter((e) => { const k = chave(e); if (vistos.has(k)) return false; vistos.add(k); return true; });
  return faltam.length ? [...atuais, ...faltam] : atuais;
}

/** Visitantes que entraram a partir de `desde`, numerados pela ordem de chegada; o mais recente vem primeiro. */
export function visitantes(eventos: EventoAoVivo[], desde: number, agora: number): Visitante[] {
  const porSessao = new Map<string, EventoAoVivo[]>();
  for (const e of eventos) porSessao.set(e.sessao, [...(porSessao.get(e.sessao) ?? []), e]);
  const lista: Visitante[] = [];
  for (const [sessao, evs] of porSessao) {
    const visita = evs.find((e) => e.tipo === "visita");
    if (!visita || Date.parse(visita.criado_em) < desde) continue;
    const tempos = evs.map((e) => Date.parse(e.criado_em));
    const caminho = evs.filter((e) => e.tipo === "passo" && e.passo > 0).map((e) => ({ passo: e.passo, em: Date.parse(e.criado_em) })).sort((a, b) => a.em - b.em || a.passo - b.passo);
    const ultimo = Math.max(...tempos);
    lista.push({
      sessao, numero: 0, entrou: Date.parse(visita.criado_em), ultimo, passo: Math.max(0, ...caminho.map((c) => c.passo)),
      terminou: evs.some((e) => e.tipo === "fim"), checkout: evs.some((e) => e.tipo === "cta"), aoVivo: agora - ultimo < LIMITE_AO_VIVO,
      caminho, utm: visita.utm ?? null,
    });
  }
  lista.sort((a, b) => a.entrou - b.entrou || a.sessao.localeCompare(b.sessao));
  lista.forEach((v, i) => { v.numero = i + 1; });
  return lista.reverse();
}

/** "agora", "há 40 s", "há 3 min", "há 2 h". */
export function haQuanto(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 5) return "agora";
  if (s < 60) return `há ${s} s`;
  return s < 3600 ? `há ${Math.floor(s / 60)} min` : `há ${Math.floor(s / 3600)} h`;
}
