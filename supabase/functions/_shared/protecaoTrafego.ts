// Regra "proteger" do Tráfego (31/12/2026, Davi: desligar o que não vende "tem que ser muito delicado"; "no teste eu seguro, depois que começa a vender a gente tira a tolerância").
// SÓ SIMULA: diz o que reduziria ou desligaria; ninguém aqui mexe na Meta. Lógica pura (tests/protecaoTrafego.test.mjs).
// Fase "teste" (nunca vendeu): olha o gasto TOTAL; quem tem gente chegando no checkout ganha folga.
// Fase "roas" (já vendeu): olha só o DIA.
import type { DonoVerba } from "./regrasTrafego.ts";

export interface NumerosItem { gastoTotal: number; vendasTotal: number; checkoutsTotal: number; gastoHoje: number; vendasHoje: number; liquidoHoje: number }
export interface RegraProtecao { roas_min: number; gasto_min: number; teste_reduzir: number; teste_desligar: number; checkout_folga: number }
export interface Sugestao { fase: "teste" | "roas"; acao: "reduzir" | "desligar"; novo?: number; gasto: number; vendas: number; checkouts: number; roas: number | null; motivo: string }

/** Menor verba diária que o Hub aceita pôr num item. */
const VERBA_MINIMA = 6;
const r2 = (n: number) => Math.round(n * 100) / 100;
const br = (n: number) => r2(n).toFixed(2).replace(".", ",");

export function decidirProtecao(regra: RegraProtecao, alvo: DonoVerba, n: NumerosItem): Sugestao | null {
  const metade = Math.max(VERBA_MINIMA, r2(alvo.orcamento / 2));
  if (n.vendasTotal <= 0) {
    const folga = n.checkoutsTotal > 0 ? regra.checkout_folga : 1;
    const base = { fase: "teste" as const, gasto: r2(n.gastoTotal), vendas: 0, checkouts: n.checkoutsTotal, roas: null };
    const com = n.checkoutsTotal > 0 ? `, ${n.checkoutsTotal} checkout(s)` : ", nenhum checkout";
    const motivo = `em teste: R$ ${br(n.gastoTotal)} gastos sem venda${com}`;
    if (n.gastoTotal >= regra.teste_desligar * folga) return { ...base, acao: "desligar", motivo };
    if (n.gastoTotal >= regra.teste_reduzir * folga && metade < alvo.orcamento) return { ...base, acao: "reduzir", novo: metade, motivo };
    return null;
  }
  if (n.gastoHoje < regra.gasto_min) return null;
  const roas = r2(n.liquidoHoje / n.gastoHoje);
  const base = { fase: "roas" as const, gasto: r2(n.gastoHoje), vendas: n.vendasHoje, checkouts: n.checkoutsTotal, roas };
  if (n.vendasHoje <= 0 && n.gastoHoje >= regra.teste_reduzir) return { ...base, acao: "desligar", motivo: `já vendeu antes, mas hoje gastou R$ ${br(n.gastoHoje)} sem venda` };
  if (roas < regra.roas_min && metade < alvo.orcamento) return { ...base, acao: "reduzir", novo: metade, motivo: `ROAS de hoje ${br(roas)} (${n.vendasHoje} venda(s), R$ ${br(n.gastoHoje)})` };
  return null;
}
