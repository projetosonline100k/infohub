// Regra "recuar" do Tráfego (31/12/2026, Davi: "sempre que aumentar o orçamento e o ROAS ficar abaixo de 1,5, voltar para o que estava antes").
// Lógica pura (testada em tests/recuoTrafego.test.mjs). A edge facebook-ads (/recuo, de hora em hora) busca os dados, chama isto e aplica na Meta.
// Vale por campanha (CBO) ou conjunto (ABO), nunca pelo total da conta.
// ROAS = líquido ÷ gasto daquele item NO DIA (Davi: "sempre se baseia no dia"). Só julga depois de gasto_min no dia (no dia do aumento, contado a partir do aumento).
import { montarTabela, somarDias, type Estrutura, type InsightDia, type Nivel, type VendaTrafego } from "./trafegoAtribuicao.ts";
import type { DonoVerba } from "./regrasTrafego.ts";

/** Depois de tantos dias sem recuar, o aumento é considerado firmado e deixa de ser vigiado. */
export const DIAS_VIGIANDO = 7;

export interface EstadoVerba { nivel: "campanha" | "conjunto"; ref: string; nome: string; verba: number; antes: number | null; aumentou_em: string | null; gasto_base: number }
export interface DecisaoRecuo { alvo: DonoVerba; estado: EstadoVerba; recuar: boolean; motivo: string; novo?: number; roas?: number; gasto?: number; vendas?: number }

const r2 = (n: number) => Math.round(n * 100) / 100;
const dm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const br = (n: number) => r2(n).toFixed(2).replace(".", ",");

export function decidirRecuo(e: {
  regra: { roas_min: number; gasto_min: number }; hoje: string; donos: DonoVerba[]; estados: EstadoVerba[];
  est: Estrutura; insights: Record<Nivel, InsightDia[]>; vendas: VendaTrafego[];
}): DecisaoRecuo[] {
  const anteriores = new Map(e.estados.map((x) => [`${x.nivel}:${x.ref}`, x]));
  const tabelas = new Map<string, ReturnType<typeof montarTabela>>();
  const linha = (alvo: DonoVerba, de: string) => {
    let t = tabelas.get(de);
    if (!t) { t = montarTabela({ est: e.est, insights: e.insights, vendas: e.vendas, eventos: [], leads: [], de, ate: e.hoje }); tabelas.set(de, t); }
    return t.linhas.find((x) => x.nivel === alvo.nivel && x.ref === alvo.ref);
  };
  return e.donos.map((alvo) => {
    const base = { nivel: alvo.nivel, ref: alvo.ref, nome: alvo.nome, verba: alvo.orcamento };
    const parado: EstadoVerba = { ...base, antes: null, aumentou_em: null, gasto_base: 0 };
    const ant = anteriores.get(`${alvo.nivel}:${alvo.ref}`);
    if (!ant) return { alvo, estado: parado, recuar: false, motivo: "primeira leitura da verba" };
    if (alvo.orcamento > ant.verba + 0.001) {
      const gastoHoje = linha(alvo, e.hoje)?.gasto ?? 0;
      return { alvo, estado: { ...base, antes: ant.verba, aumentou_em: e.hoje, gasto_base: r2(gastoHoje) }, recuar: false, motivo: `aumento visto: R$ ${br(ant.verba)} → R$ ${br(alvo.orcamento)}` };
    }
    if (alvo.orcamento < ant.verba - 0.001) return { alvo, estado: parado, recuar: false, motivo: "verba reduzida" };
    if (ant.antes == null || !ant.aumentou_em) return { alvo, estado: parado, recuar: false, motivo: "sem aumento para vigiar" };
    if (ant.aumentou_em < somarDias(e.hoje, -(DIAS_VIGIANDO - 1))) return { alvo, estado: parado, recuar: false, motivo: `aumento firmado (${DIAS_VIGIANDO} dias)` };
    const estado: EstadoVerba = { ...base, antes: ant.antes, aumentou_em: ant.aumentou_em, gasto_base: ant.gasto_base };
    const l = linha(alvo, e.hoje);
    const doAumento = ant.aumentou_em === e.hoje;
    const gasto = l?.gasto ?? 0, desde = gasto - (doAumento ? ant.gasto_base : 0), vendas = l?.vendas ?? 0;
    if (desde < e.regra.gasto_min) return { alvo, estado, recuar: false, gasto: r2(gasto), vendas, motivo: `gastou R$ ${br(Math.max(0, desde))} ${doAumento ? "desde o aumento" : "hoje"}; julga a partir de R$ ${br(e.regra.gasto_min)}` };
    const roas = r2((l?.liquido ?? 0) / gasto);
    const resumo = `ROAS de ${dm(e.hoje)}: ${br(roas)} (${vendas} venda(s), R$ ${br(gasto)} gastos)`;
    if (roas >= e.regra.roas_min) return { alvo, estado, recuar: false, roas, gasto: r2(gasto), vendas, motivo: `${resumo}: mantém` };
    return { alvo, estado, recuar: true, novo: ant.antes, roas, gasto: r2(gasto), vendas, motivo: `${resumo}: abaixo de ${br(e.regra.roas_min)}` };
  });
}
