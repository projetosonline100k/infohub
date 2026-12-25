import type { InsightDia, Nivel } from "../trafego/atribuicao";

/** Sigla de projeto (24/12/2026, Davi: "definir siglas, tipo [croche], essa será a forma de trackear"): várias ofertas rodam na MESMA conta de anúncios,
 *  então a campanha diz de qual projeto é pelo nome, com a sigla entre colchetes. Ex.: "[croche] Vestidos BR - ABO - 13,90". */
export const normalizar = (t: string): string => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
/** "Croche", "[croche]" ou " croche " viram "croche". */
export const limparSigla = (s: string | null | undefined): string => normalizar(String(s ?? "").replace(/[[\]]/g, ""));
export const etiqueta = (sigla: string): string => `[${limparSigla(sigla)}]`;
/** Campanha do projeto: leva a [sigla] no nome OU foi ligada à mão (ficha.campanhas, 25/12/2026: "não quero mudar o nome por enquanto"). */
export const daCampanha = (c: { ref: string; nome: string }, sigla: string | null | undefined, ligadas?: string[]): boolean => temSigla(c.nome, sigla) || !!ligadas?.includes(c.ref);
/** O nome (de campanha) leva a sigla do projeto? Sem sigla = nunca. Ignora maiúsculas e acentos. */
export const temSigla = (nome: string | null | undefined, sigla: string | null | undefined): boolean => {
  const s = limparSigla(sigla);
  return !!s && normalizar(String(nome ?? "")).includes(`[${s}]`);
};

interface Estrutura {
  campanhas: { ref: string; nome: string }[];
  conjuntos: { ref: string; campanha_ref: string }[];
  anuncios: { ref: string; campanha_ref: string }[];
  insights: Record<Nivel, InsightDia[]>;
}
/** Só o que é da sigla: campanhas com a etiqueta no nome e, dentro delas, conjuntos, anúncios e o gasto de cada nível. */
export function filtrarPorSigla<B extends Estrutura>(b: B, sigla: string, ligadas?: string[]): B {
  const campanhas = b.campanhas.filter((c) => daCampanha(c, sigla, ligadas));
  const refsC = new Set(campanhas.map((c) => c.ref));
  const conjuntos = b.conjuntos.filter((c) => refsC.has(c.campanha_ref));
  const anuncios = b.anuncios.filter((a) => refsC.has(a.campanha_ref));
  const refsJ = new Set(conjuntos.map((c) => c.ref)), refsA = new Set(anuncios.map((a) => a.ref));
  return {
    ...b, campanhas, conjuntos, anuncios,
    insights: {
      campanha: b.insights.campanha.filter((i) => refsC.has(i.ref)),
      conjunto: b.insights.conjunto.filter((i) => refsJ.has(i.ref)),
      anuncio: b.insights.anuncio.filter((i) => refsA.has(i.ref)),
    },
  };
}

/** Gasto de campanha por projeto: com sigla, só as campanhas etiquetadas (de qualquer conta escolhida); sem campanha etiquetada = null (não inventa zero).
 *  Também devolve o gasto das campanhas que não têm sigla de nenhum projeto, para o aviso "gasto sem sigla". */
export function gastoPorSigla(
  projetos: { id: string; sigla: string; contas: string[]; ligadas?: string[] }[],
  campanhas: { ref: string; nome: string; conta: string }[],
  insights: (InsightDia & { conta_ref?: string })[],
  de: string, ate: string,
): { porProjeto: Map<string, { campanhas: number; insights: InsightDia[] }>; semSigla: { campanhas: number; gasto: number; nomes: string[] } } {
  const porProjeto = new Map<string, { campanhas: number; insights: InsightDia[] }>();
  const donos = new Map<string, string>();   // campanha → projeto
  for (const p of projetos) {
    const minhas = campanhas.filter((c) => p.contas.includes(c.conta) && daCampanha(c, p.sigla, p.ligadas));
    porProjeto.set(p.id, { campanhas: minhas.length, insights: [] });
    for (const c of minhas) if (!donos.has(c.ref)) donos.set(c.ref, p.id);
  }
  const gastoRef = new Map<string, number>();
  for (const i of insights) {
    if (i.dia < de || i.dia > ate) continue;
    const dono = donos.get(i.ref);
    if (dono) porProjeto.get(dono)!.insights.push(i);
    else gastoRef.set(i.ref, (gastoRef.get(i.ref) ?? 0) + (+i.gasto || 0));
  }
  const contasEnvolvidas = new Set(projetos.flatMap((p) => p.contas));
  const nome = new Map(campanhas.filter((c) => contasEnvolvidas.has(c.conta)).map((c) => [c.ref, c.nome]));
  const soltas = [...gastoRef].filter(([ref, g]) => g > 0 && nome.has(ref));
  return { porProjeto, semSigla: { campanhas: soltas.length, gasto: soltas.reduce((s, [, g]) => s + g, 0), nomes: soltas.map(([ref]) => nome.get(ref)!) } };
}
