// CÓPIA de src/lib/trafego/regras.ts para as edge functions (não editar aqui: editar lá e rodar scripts/copiar-atribuicao-edge.sh; tests/regrasTrafego.test.mjs confere).
// Regras automáticas do Tráfego (14/12/2026). Lógica pura: a edge facebook-ads (/regras) busca os dados, chama isto e aplica na Meta.
// Regra "escalar": quem tem a verba (campanha CBO ou conjunto ABO) e passou N dias seguidos vendendo e com lucro
// (gasto > 0, ≥ 1 venda e lucro > 0 em CADA dia, pelas vendas do Hub) ganha +X% de verba.
// Só conta dias depois da última mudança de verba: sobe no máximo uma vez a cada N dias (sem isso dobraria toda semana).
import { montarTabela, somarDias, type Estrutura, type InsightDia, type Nivel, type VendaTrafego } from "./trafegoAtribuicao.ts";

export interface RegraEscalar { dias: number; aumento_pct: number; teto_verba?: number | null }
export interface DonoVerba { nivel: "campanha" | "conjunto"; ref: string; nome: string; orcamento: number; campanha_ref: string }
export interface DiaAvaliado { dia: string; gasto: number; vendas: number; lucro: number; ok: boolean }
export interface Decisao { alvo: DonoVerba; dias: DiaAvaliado[]; subir: boolean; motivo: string; novo?: number }

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Campanha ativa com verba própria (CBO) ou, se não tem, cada conjunto ativo com verba (ABO). */
export function donosDaVerba(campanhas: { ref: string; nome: string; status: string | null; orcamento: number | null }[], conjuntos: { ref: string; nome: string; campanha_ref: string; status: string | null; orcamento: number | null }[]): DonoVerba[] {
  const l: DonoVerba[] = [];
  for (const c of campanhas) {
    if (c.status !== "ACTIVE") continue;
    if (c.orcamento) { l.push({ nivel: "campanha", ref: c.ref, nome: c.nome, orcamento: c.orcamento, campanha_ref: c.ref }); continue; }
    for (const j of conjuntos) if (j.campanha_ref === c.ref && j.status === "ACTIVE" && j.orcamento) l.push({ nivel: "conjunto", ref: j.ref, nome: j.nome, orcamento: j.orcamento, campanha_ref: c.ref });
  }
  return l;
}

/** hoje = dia (Brasília) em que roda; avalia os N dias completos antes dele. ultimaMudanca: "nivel:ref" → ISO da última mudança de verba/criação. */
export function decidirEscala(e: {
  regra: RegraEscalar; hoje: string; donos: DonoVerba[]; est: Estrutura;
  insights: Record<Nivel, InsightDia[]>; vendas: VendaTrafego[]; ultimaMudanca: Record<string, string>;
}): Decisao[] {
  const dias = Array.from({ length: e.regra.dias }, (_, i) => somarDias(e.hoje, i - e.regra.dias));
  const inicio = Date.parse(`${dias[0]}T03:00:00Z`);   // meia-noite de Brasília do 1º dia
  const porDia = dias.map((d) => montarTabela({ est: e.est, insights: e.insights, vendas: e.vendas, eventos: [], leads: [], de: d, ate: d }));
  return e.donos.map((alvo) => {
    const av: DiaAvaliado[] = dias.map((dia, i) => {
      const l = porDia[i].linhas.find((x) => x.nivel === alvo.nivel && x.ref === alvo.ref);
      const gasto = l?.gasto ?? 0, vendas = l?.vendas ?? 0, lucro = l?.lucro ?? 0;
      return { dia, gasto: r2(gasto), vendas, lucro: r2(lucro), ok: gasto > 0 && vendas >= 1 && lucro > 0 };
    });
    const mudou = e.ultimaMudanca[`${alvo.nivel}:${alvo.ref}`];
    if (mudou && Date.parse(mudou) >= inicio) return { alvo, dias: av, subir: false, motivo: "verba mudou há menos de " + e.regra.dias + " dias" };
    const ruim = av.find((d) => !d.ok);
    if (ruim) return { alvo, dias: av, subir: false, motivo: `${ruim.dia}: ${ruim.gasto <= 0 ? "sem gasto" : ruim.vendas < 1 ? "sem venda" : "sem lucro"}` };
    let novo = r2(alvo.orcamento * (1 + e.regra.aumento_pct / 100));
    if (e.regra.teto_verba && novo > e.regra.teto_verba) novo = r2(e.regra.teto_verba);
    if (novo <= alvo.orcamento) return { alvo, dias: av, subir: false, motivo: "já está no teto da regra" };
    return { alvo, dias: av, subir: true, motivo: `${e.regra.dias} dias vendendo com lucro`, novo };
  });
}

// ---------------------------------------------------------------- situação para a tela (17/12/2026)
const diaBr = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);
export type EstadoEscala = "sobe_hoje" | "falta_hoje" | "faltam_dias" | "espera_mudanca" | "no_teto";
export interface SituacaoEscala {
  dono: DonoVerba; estado: EstadoEscala;
  /** Os N dias que a próxima checagem vai olhar (o último é hoje, ainda em andamento). */
  dias: DiaAvaliado[];
  /** Dias bons seguidos até ontem. */
  sequencia: number;
  /** Quantos dias bons ainda faltam contando com hoje (0 = só depende de hoje fechar bem). */
  faltam: number;
  /** Dia (Brasília) da checagem, às 00:00, em que a verba pode subir se tudo correr bem. */
  rodadaEm: string;
  novo?: number; mudouEm?: string; ultimoRuim?: { dia: string; motivo: string };
}
/** Como a regra "escalar" vai tratar cada campanha/conjunto na PRÓXIMA checagem (00:00 de amanhã), para mostrar na tela. `hoje` = dia atual (Brasília). */
export function situacaoEscala(e: Parameters<typeof decidirEscala>[0]): SituacaoEscala[] {
  const N = e.regra.dias, amanha = somarDias(e.hoje, 1);
  return decidirEscala({ ...e, hoje: amanha }).map((d) => {
    const dias = d.dias;
    let okPast = 0;
    for (let i = N - 2; i >= 0 && dias[i].ok; i--) okPast++;
    const hojeOk = dias[N - 1]?.ok ?? false;
    const ruim = [...dias].slice(0, N - 1).reverse().find((x) => !x.ok);
    const base = { dono: d.alvo, dias, sequencia: okPast, ultimoRuim: ruim ? { dia: ruim.dia, motivo: ruim.gasto <= 0 ? "sem gasto" : ruim.vendas < 1 ? "sem venda" : "sem lucro" } : undefined };
    if (d.subir) return { ...base, estado: "sobe_hoje" as const, faltam: 0, rodadaEm: amanha, novo: d.novo };
    if (d.motivo.startsWith("verba mudou")) {
      const mudou = e.ultimaMudanca[`${d.alvo.nivel}:${d.alvo.ref}`];
      const libera = somarDias(diaBr(mudou), N + 1);
      return { ...base, estado: "espera_mudanca" as const, faltam: 0, rodadaEm: libera, mudouEm: diaBr(mudou) };
    }
    if (d.motivo === "já está no teto da regra") return { ...base, estado: "no_teto" as const, faltam: 0, rodadaEm: amanha };
    const faltam = Math.max(0, N - okPast - (hojeOk ? 1 : 0));
    const rodadaEm = somarDias(e.hoje, Math.max(1, N - okPast));
    if (okPast >= N - 1) return { ...base, estado: "falta_hoje" as const, faltam: 0, rodadaEm: amanha };
    return { ...base, estado: "faltam_dias" as const, faltam, rodadaEm };
  });
}

/** "nivel:ref" → desde que dia gasta (primeiro dia com gasto no histórico) e há quantos dias. `limite` = quantos dias o histórico alcança. */
export function diasRodando(insights: Record<Nivel, InsightDia[]>, hoje: string, limite = 90): Map<string, { desde: string; dias: number; mais: boolean }> {
  const primeiro = new Map<string, string>();
  for (const nivel of ["campanha", "conjunto", "anuncio"] as const) {
    for (const i of insights[nivel] ?? []) {
      if (!(+i.gasto > 0)) continue;
      const k = `${nivel}:${i.ref}`, atual = primeiro.get(k);
      if (!atual || i.dia < atual) primeiro.set(k, i.dia);
    }
  }
  const r = new Map<string, { desde: string; dias: number; mais: boolean }>();
  for (const [k, desde] of primeiro) {
    const dias = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400000) + 1;
    r.set(k, { desde, dias, mais: dias >= limite - 2 });
  }
  return r;
}

const dm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const brl0 = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** Texto curto para a tabela + explicação para o cartão. tom: ok = vai subir, espera = aguardando, neutro. */
export function textoSituacao(s: SituacaoEscala, regra: RegraEscalar, hoje: string): { curto: string; detalhe: string; tom: "ok" | "espera" | "neutro" } {
  const N = regra.dias, amanha = somarDias(hoje, 1);
  const quando = s.rodadaEm === amanha ? "hoje à 00:00" : `${dm(s.rodadaEm)} às 00:00`;
  const lista = s.dias.map((d) => `${dm(d.dia)}${d.dia === hoje ? " (hoje)" : ""}: ${d.ok ? "✓" : d.gasto <= 0 ? "sem gasto" : d.vendas < 1 ? "sem venda" : "sem lucro"}`).join(" · ");
  const ruim = s.ultimoRuim ? `${s.ultimoRuim.dia === somarDias(hoje, -1) ? "ontem" : dm(s.ultimoRuim.dia)} ${s.ultimoRuim.motivo}` : "";
  switch (s.estado) {
    case "sobe_hoje": return { curto: `+${regra.aumento_pct}% ${quando}: ${brl0(s.dono.orcamento)} → ${brl0(s.novo ?? 0)}`, detalhe: `Se hoje fechar com venda e lucro, a verba sobe ${regra.aumento_pct}% ${quando}. ${lista}`, tom: "ok" };
    case "falta_hoje": return { curto: `Sobe ${quando} se hoje fechar com venda e lucro`, detalhe: `${s.sequencia} dia(s) bons seguidos; falta só hoje fechar com venda e lucro. ${lista}`, tom: "ok" };
    case "faltam_dias": return { curto: `Faltam ${Math.max(s.faltam, 1)} dia(s) bom(ns) · mais cedo ${dm(s.rodadaEm)}`, detalhe: `Precisa de ${N} dias seguidos com gasto, venda e lucro. ${ruim ? `Parou em: ${ruim}. ` : ""}${lista}`, tom: "espera" };
    case "espera_mudanca": return { curto: `Verba mudou ${dm(s.mudouEm ?? hoje)} · volta a valer ${dm(s.rodadaEm)}`, detalhe: `Depois de mudar a verba, a regra espera ${N} dias completos antes de subir de novo (a próxima checagem possível é ${dm(s.rodadaEm)} às 00:00).`, tom: "espera" };
    default: return { curto: "No teto da regra", detalhe: "A verba já chegou ao teto definido na regra.", tom: "neutro" };
  }
}
