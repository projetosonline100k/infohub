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
