// Avisos do embaixador (30/11/2026, Davi: "que receba a notificação e tudo mais"). Sem React: testável.
// Cada fonte começa com uma "foto" do que já existe (não avisa) e depois só avisa o que apareceu de novo.
import { separarRobos } from "./quiz/robos.ts";

export interface Evento { sessao: string; tipo: string; passo: number; criado_em: string; utm?: { utm_campaign?: string | null; utm_term?: string | null; utm_medium?: string | null } | null }
export interface VendaAviso { data: string; tipo: string; produto: string; comprador: string; valor: number; comissao: number }
export interface ConversaAviso { chave: string; nome: string; ultima_em: string | null; ultima_de_mim: boolean | null; ultima_texto: string | null }
export interface Visto { sessoes: Set<string> | null; leads: Set<string> | null; vendas: Map<string, number> | null; mensagens: Map<string, string> | null }
export const nadaVisto = (): Visto => ({ sessoes: null, leads: null, vendas: null, mensagens: null });

/** Quem começou o quiz agora (a mesma regra do número "Começaram": passo 1, ou 2 quando a abertura é pulada). Robô não conta. */
export function quemComecou(v: Visto, eventos: Evento[], passoMinimo: number): number {
  const ids = new Set(separarRobos(eventos).limpos.filter((e) => e.tipo === "passo" && e.passo >= passoMinimo).map((e) => e.sessao));
  const antes = v.sessoes;
  v.sessoes = new Set([...(antes ?? []), ...ids]);
  return antes ? [...ids].filter((s) => !antes.has(s)).length : 0;
}

export function leadsNovos<T extends { id: string }>(v: Visto, leads: T[]): T[] {
  const antes = v.leads;
  v.leads = new Set([...(antes ?? []), ...leads.map((l) => l.id)]);
  return antes ? leads.filter((l) => !antes.has(l.id)) : [];
}

/** A lista de vendas não tem número próprio: compara quantas há de cada (dia, tipo, produto, comprador, valor). Reembolso não avisa. */
export function vendasNovas(v: Visto, vendas: VendaAviso[]): VendaAviso[] {
  const chave = (x: VendaAviso) => [x.data, x.tipo, x.produto, x.comprador, x.valor].join("|");
  const antes = v.vendas;
  const agora = new Map<string, number>();
  const novas: VendaAviso[] = [];
  for (const x of vendas) {
    const k = chave(x), n = (agora.get(k) ?? 0) + 1;
    agora.set(k, n);
    if (antes && n > (antes.get(k) ?? 0) && x.tipo === "venda") novas.push(x);
  }
  v.vendas = new Map([...(antes ?? []), ...[...agora].map(([k, n]) => [k, Math.max(n, antes?.get(k) ?? 0)] as [string, number])]);
  return novas;
}

/** Mensagem que chegou de um contato dele (a que ele mesmo manda não avisa). */
export function mensagensNovas(v: Visto, conversas: ConversaAviso[]): ConversaAviso[] {
  const antes = v.mensagens;
  const novas = antes ? conversas.filter((c) => c.ultima_em && c.ultima_de_mim === false && c.ultima_em > (antes.get(c.chave) ?? "")) : [];
  v.mensagens = new Map([...(antes ?? []), ...conversas.filter((c) => c.ultima_em).map((c) => [c.chave, c.ultima_em as string] as [string, string])]);
  return novas;
}
