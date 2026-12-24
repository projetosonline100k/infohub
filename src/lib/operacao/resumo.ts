import { aplicarUtmHerdada, type InsightDia } from "../trafego/atribuicao";
import { calcularResumo, custosValidos, preparar, somaGasto, type Custos, type EventoVenda, type Resumo } from "../trafego/painel";

/** Operação low ticket (24/12/2026): cada projeto da operação com as mesmas contas do painel de Resultados do Tráfego,
 *  para o número da operação bater com o que aparece dentro do projeto. */
export interface EntradaProjeto {
  id: string;
  vendas: EventoVenda[];             // de todos os produtos do projeto
  gastoCampanhas: InsightDia[];      // insights de nível campanha das contas ligadas ao projeto (vazio = sem Meta)
  custos: Partial<Custos> | null;
}
export type Situacao = "lucrando" | "no_vermelho" | "sem_gasto" | "sem_vendas";
export interface ProjetoResumo { id: string; r: Resumo; situacao: Situacao }

/** Verde = lucro > 0; vermelho = gastou e não fechou a conta; sem gasto = a Meta não trouxe nada (lucro "—", nunca inventa zero). */
export function situacaoDe(r: Resumo): Situacao {
  if (r.gasto === null) return r.aprovadas > 0 ? "sem_gasto" : "sem_vendas";
  if (r.lucro !== null && r.lucro > 0) return "lucrando";
  if (r.gasto > 0 || r.aprovadas > 0) return "no_vermelho";
  return "sem_vendas";
}

export function resumirProjeto(e: EntradaProjeto, de: string, ate: string, agora = Date.now()): ProjetoResumo {
  const p = preparar(e.vendas.map(aplicarUtmHerdada), agora);
  const r = calcularResumo(p, custosValidos(e.custos), somaGasto(e.gastoCampanhas, de, ate), de, ate);
  return { id: e.id, r, situacao: situacaoDe(r) };
}

export interface Total { faturamento: number; receitaLiquida: number; gasto: number | null; lucro: number | null; vendas: number; roas: number | null; cpa: number | null; lucrando: number; noVermelho: number }
/** Soma da operação. Gasto e lucro só somam projetos com Meta; se nenhum tem, ficam null ("—"). */
export function totalDaOperacao(l: ProjetoResumo[]): Total {
  let faturamento = 0, receitaLiquida = 0, vendas = 0, lucrando = 0, noVermelho = 0;
  let gasto: number | null = null, lucro: number | null = null, receitaComMeta = 0;
  for (const x of l) {
    faturamento += x.r.faturamento; receitaLiquida += x.r.receitaLiquida; vendas += x.r.aprovadas;
    if (x.situacao === "lucrando") lucrando++;
    if (x.situacao === "no_vermelho") noVermelho++;
    if (x.r.gasto !== null) { gasto = (gasto ?? 0) + x.r.gasto; lucro = (lucro ?? 0) + (x.r.lucro ?? 0); receitaComMeta += x.r.receitaLiquida; }
  }
  return { faturamento, receitaLiquida, gasto, lucro, vendas, roas: gasto !== null && gasto > 0 ? receitaComMeta / gasto : null, cpa: gasto !== null && vendas > 0 ? gasto / vendas : null, lucrando, noVermelho };
}
