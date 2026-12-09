// Métricas da tabela de Campanhas (08/12/2026): o Davi escolhe na engrenagem quais colunas ver (CPC, CTR, CPM, IC…).
// Cada métrica sai dos mesmos números brutos da linha, então a linha de total usa a mesma conta (sem média de médias).
import type { Funil } from "./atribuicao";

export interface BaseMetrica { gasto: number; impressoes: number; cliques: number; vendas: number; faturamento: number; liquido: number; funil: Funil }
export type Formato = "moeda" | "numero" | "pct" | "vezes";
export type GrupoMetrica = "Resultado" | "Anúncio (Meta)" | "Funil do quiz";
export interface Metrica {
  id: string; rotulo: string; grupo: GrupoMetrica; formato: Formato; ajuda: string;
  valor: (b: BaseMetrica) => number | null;
  /** cor: "lucro" = verde/vermelho pelo sinal; "menor" = custo (sem cor). */
  cor?: "lucro";
}
const div = (a: number, b: number) => (b > 0 ? a / b : null);

export const METRICAS: Metrica[] = [
  { id: "gasto", rotulo: "Gastos", grupo: "Resultado", formato: "moeda", ajuda: "Valor gasto na Meta", valor: (b) => b.gasto },
  { id: "faturamento", rotulo: "Faturamento", grupo: "Resultado", formato: "moeda", ajuda: "Vendas atribuídas (preço pago pelo cliente)", valor: (b) => b.faturamento },
  { id: "liquido", rotulo: "Líquido", grupo: "Resultado", formato: "moeda", ajuda: "Faturamento menos a taxa da plataforma (o que cai na conta)", valor: (b) => b.liquido },
  { id: "lucro", rotulo: "Lucro", grupo: "Resultado", formato: "moeda", ajuda: "Líquido (já sem a taxa da Kiwify) − gasto", valor: (b) => b.liquido - b.gasto, cor: "lucro" },
  { id: "vendas", rotulo: "Vendas", grupo: "Resultado", formato: "numero", ajuda: "Vendas aprovadas", valor: (b) => b.vendas },
  { id: "cpa", rotulo: "CPA", grupo: "Resultado", formato: "moeda", ajuda: "Custo por venda", valor: (b) => div(b.gasto, b.vendas) },
  { id: "roas", rotulo: "ROAS", grupo: "Resultado", formato: "vezes", ajuda: "Líquido ÷ gasto", valor: (b) => div(b.liquido, b.gasto) },
  { id: "roi", rotulo: "ROI", grupo: "Resultado", formato: "pct", ajuda: "Retorno sobre o investimento: (líquido − gasto) ÷ gasto. 0% = empatou; 100% = dobrou o dinheiro", valor: (b) => div(b.liquido - b.gasto, b.gasto), cor: "lucro" },
  { id: "margem", rotulo: "Margem", grupo: "Resultado", formato: "pct", ajuda: "Lucro ÷ faturamento", valor: (b) => div(b.liquido - b.gasto, b.faturamento), cor: "lucro" },
  { id: "ticket", rotulo: "Ticket médio", grupo: "Resultado", formato: "moeda", ajuda: "Faturamento ÷ vendas", valor: (b) => div(b.faturamento, b.vendas) },

  { id: "impressoes", rotulo: "Impressões", grupo: "Anúncio (Meta)", formato: "numero", ajuda: "Vezes que o anúncio apareceu", valor: (b) => b.impressoes },
  { id: "cpm", rotulo: "CPM", grupo: "Anúncio (Meta)", formato: "moeda", ajuda: "Custo por mil impressões", valor: (b) => (b.impressoes > 0 ? (b.gasto / b.impressoes) * 1000 : null) },
  { id: "cliques", rotulo: "Cliques", grupo: "Anúncio (Meta)", formato: "numero", ajuda: "Cliques contados pela Meta", valor: (b) => b.cliques },
  { id: "ctr", rotulo: "CTR", grupo: "Anúncio (Meta)", formato: "pct", ajuda: "Cliques ÷ impressões", valor: (b) => div(b.cliques, b.impressoes) },
  { id: "cpc", rotulo: "CPC", grupo: "Anúncio (Meta)", formato: "moeda", ajuda: "Custo por clique", valor: (b) => div(b.gasto, b.cliques) },
  { id: "connect", rotulo: "Connect rate", grupo: "Anúncio (Meta)", formato: "pct", ajuda: "Visitas no quiz ÷ cliques (quanto do clique chega na página)", valor: (b) => div(b.funil.visitas, b.cliques) },

  { id: "visitas", rotulo: "Visitas", grupo: "Funil do quiz", formato: "numero", ajuda: "Pessoas que abriram o quiz", valor: (b) => b.funil.visitas },
  { id: "custoVisita", rotulo: "Custo/visita", grupo: "Funil do quiz", formato: "moeda", ajuda: "Gasto ÷ visitas", valor: (b) => div(b.gasto, b.funil.visitas) },
  { id: "comecaram", rotulo: "Começaram", grupo: "Funil do quiz", formato: "numero", ajuda: "Responderam a 1ª pergunta", valor: (b) => b.funil.comecaram },
  { id: "terminaram", rotulo: "Terminaram", grupo: "Funil do quiz", formato: "numero", ajuda: "Chegaram ao fim do quiz", valor: (b) => b.funil.terminaram },
  { id: "leads", rotulo: "Leads", grupo: "Funil do quiz", formato: "numero", ajuda: "Deixaram contato", valor: (b) => b.funil.leads },
  { id: "custoLead", rotulo: "Custo/lead", grupo: "Funil do quiz", formato: "moeda", ajuda: "Gasto ÷ leads", valor: (b) => div(b.gasto, b.funil.leads) },
  { id: "taxaLead", rotulo: "Visita → lead", grupo: "Funil do quiz", formato: "pct", ajuda: "Leads ÷ visitas", valor: (b) => div(b.funil.leads, b.funil.visitas) },
  { id: "ic", rotulo: "IC", grupo: "Funil do quiz", formato: "numero", ajuda: "Checkouts iniciados (clique no botão da oferta)", valor: (b) => b.funil.cliquesOferta },
  { id: "custoIc", rotulo: "Custo/IC", grupo: "Funil do quiz", formato: "moeda", ajuda: "Gasto ÷ checkouts iniciados", valor: (b) => div(b.gasto, b.funil.cliquesOferta) },
  { id: "taxaIc", rotulo: "Visita → IC", grupo: "Funil do quiz", formato: "pct", ajuda: "Checkouts iniciados ÷ visitas", valor: (b) => div(b.funil.cliquesOferta, b.funil.visitas) },
  { id: "icVenda", rotulo: "IC → venda", grupo: "Funil do quiz", formato: "pct", ajuda: "Vendas ÷ checkouts iniciados", valor: (b) => div(b.vendas, b.funil.cliquesOferta) },
  { id: "visitaVenda", rotulo: "Visita → venda", grupo: "Funil do quiz", formato: "pct", ajuda: "Vendas ÷ visitas", valor: (b) => div(b.vendas, b.funil.visitas) },
];
export const METRICA = Object.fromEntries(METRICAS.map((m) => [m.id, m])) as Record<string, Metrica>;
export const COLUNAS_PADRAO = ["gasto", "faturamento", "lucro", "vendas", "cpa", "roas", "roi", "cpc", "ctr", "leads", "custoLead", "ic", "custoIc"];

/** Soma os números brutos de várias linhas (para a linha de total e os cartões). */
export function somarBase(linhas: BaseMetrica[]): BaseMetrica {
  const t: BaseMetrica = { gasto: 0, impressoes: 0, cliques: 0, vendas: 0, faturamento: 0, liquido: 0, funil: { visitas: 0, comecaram: 0, terminaram: 0, leads: 0, cliquesOferta: 0, compraram: 0 } };
  for (const l of linhas) {
    t.gasto += l.gasto; t.impressoes += l.impressoes; t.cliques += l.cliques; t.vendas += l.vendas; t.faturamento += l.faturamento; t.liquido += l.liquido;
    for (const k of Object.keys(t.funil) as (keyof Funil)[]) t.funil[k] += l.funil[k];
  }
  return t;
}

/** Colunas salvas: só ids que existem, sem repetir; vazio volta ao padrão. */
export function colunasValidas(ids: unknown): string[] {
  const l = Array.isArray(ids) ? [...new Set(ids.filter((x): x is string => typeof x === "string" && x in METRICA))] : [];
  return l.length ? l : [...COLUNAS_PADRAO];
}
/** Coluna que virou padrão depois (09/12/2026: ROI): entra uma vez nas colunas já salvas, logo depois de `depoisDe`. */
export function incluirNova(ids: string[], nova: string, depoisDe: string): string[] {
  if (ids.includes(nova)) return ids;
  const i = ids.indexOf(depoisDe);
  return i < 0 ? [...ids, nova] : [...ids.slice(0, i + 1), nova, ...ids.slice(i + 1)];
}
