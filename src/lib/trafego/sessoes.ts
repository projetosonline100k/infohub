import type { EventoSimples } from "./atribuicao";

/** Uma linha por sessão do quiz (RPC `trafego_sessoes` / `expert_dados`): s = sessão, t = 1º evento, v = visitou, u = UTM da visita, p = passo máximo, f = terminou, c = clicou na oferta. */
export interface SessaoQuiz { s: string; t: string; v: boolean; u: EventoSimples["utm"]; p: number | null; f: boolean; c: boolean }

/** Remonta os eventos do quiz a partir do resumo por sessão (o funil e o filtro de robôs só olham isso). */
export function eventosDasSessoes(sessoes: SessaoQuiz[]): EventoSimples[] {
  const l: EventoSimples[] = [];
  for (const x of sessoes) {
    if (x.v) l.push({ sessao: x.s, tipo: "visita", passo: -1, criado_em: x.t, utm: x.u ?? null });
    if (x.p != null) l.push({ sessao: x.s, tipo: "passo", passo: x.p, criado_em: x.t });
    if (x.f) l.push({ sessao: x.s, tipo: "fim", passo: 0, criado_em: x.t });
    if (x.c) l.push({ sessao: x.s, tipo: "cta", passo: 0, criado_em: x.t });
  }
  return l;
}
