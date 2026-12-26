import { somarDias, type InsightDia } from "../trafego/atribuicao";
import { calcularResumo, custosValidos, diasEntre, gastoPorDia, type Custos, type Preparado } from "../trafego/painel";

/** Gráficos da Operação low ticket (26/12/2026, Davi: "no gráfico de faturamento identificar qual produto está vendendo" e
 *  "um filtro em cima para selecionar e desmarcar o produto"). Lógica pura, sem React. */

export const PALETA = ["#6366f1", "#22c55e", "#f59e0b", "#06b6d4", "#ec4899", "#a855f7", "#ef4444", "#14b8a6"];
/** Cor fixa do projeto pela posição na lista COMPLETA (desmarcar um projeto não muda a cor dos outros). */
export const corDoProjeto = (ids: string[], id: string): string => PALETA[Math.max(0, ids.indexOf(id)) % PALETA.length];

export interface EntradaSerie { id: string; p: Preparado; custos: Partial<Custos> | null; gastoCampanhas: InsightDia[] }
export interface PontoOperacao {
  dia: string;
  faturamento: number;
  gasto: number | null;            // null = nenhum projeto com Meta nesse dia (a tela mostra "—", nunca inventa zero)
  lucro: number | null;
  vendas: number;
  roas: number | null;             // receita líquida ÷ gasto, só dos projetos com Meta (a mesma regra do card)
  cpa: number | null;
  porProjeto: Record<string, number>;   // faturamento de cada projeto no dia (a barra empilhada)
}

/** Um ponto por dia, somando só os projetos recebidos (os marcados no filtro). */
export function serieOperacao(entradas: EntradaSerie[], de: string, ate: string): PontoOperacao[] {
  const gastos = entradas.map((e) => ({ e, g: gastoPorDia(e.gastoCampanhas, de, ate), c: custosValidos(e.custos) }));
  const saida: PontoOperacao[] = [];
  for (let d = de; d <= ate; d = somarDias(d, 1)) {
    let faturamento = 0, vendas = 0, receitaComMeta = 0;
    let gasto: number | null = null, lucro: number | null = null;
    const porProjeto: Record<string, number> = {};
    for (const { e, g, c } of gastos) {
      const gDia = g ? (g.get(d) ?? 0) : null;
      const r = calcularResumo(e.p, c, gDia, d, d);
      porProjeto[e.id] = r.faturamento;
      faturamento += r.faturamento; vendas += r.aprovadas;
      if (gDia !== null) { gasto = (gasto ?? 0) + gDia; lucro = (lucro ?? 0) + (r.lucro ?? 0); receitaComMeta += r.receitaLiquida; }
    }
    saida.push({ dia: d, faturamento, gasto, lucro, vendas, roas: gasto !== null && gasto > 0 ? receitaComMeta / gasto : null, cpa: gasto !== null && vendas > 0 ? gasto / vendas : null, porProjeto });
  }
  return saida;
}

/** Hoje e Ontem têm 1 dia só: o gráfico mostra a semana que termina nesse dia, para ter o que comparar. */
export function janelaDoGrafico(de: string, ate: string): { de: string; ate: string } {
  return diasEntre(de, ate) >= 7 ? { de, ate } : { de: somarDias(ate, -6), ate };
}

export interface BarraProjeto { id: string; nome: string; faturamento: number; vendas: number }
/** Ranking "principais produtos": maior faturamento primeiro; projeto sem venda vai para o fim, com o nome. */
export function rankingProjetos(l: BarraProjeto[]): BarraProjeto[] {
  return [...l].sort((a, b) => b.faturamento - a.faturamento || b.vendas - a.vendas || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Filtro: guarda só os ocultos, então projeto novo na operação aparece marcado por padrão. */
export const ehVisivel = (ocultos: ReadonlySet<string>, id: string): boolean => !ocultos.has(id);
export function alternar(ocultos: ReadonlySet<string>, id: string): Set<string> {
  const n = new Set(ocultos); if (n.has(id)) n.delete(id); else n.add(id); return n;
}
export const lerOcultos = (texto: string | null | undefined): Set<string> => {
  try { const v = JSON.parse(texto ?? "[]"); return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []); } catch { return new Set(); }
};
