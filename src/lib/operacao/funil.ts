/** Funil da Operação low ticket (29/12/2026, Davi: "ver quem está avançando, vendo, comprando"): passos das páginas (funil_eventos) + vendas da plataforma + cliques da Meta. */
export interface PassoFunil { sessao: string; passo: string; utm: Record<string, string> | null; criado_em: string }
export interface VendaFunil { transacao_id: string; tipo: string; data: string; produto_id: string; utm_content: string | null; oferta_tipo: string | null }
export interface AnuncioFunil { ref: string; nome: string }
export interface Etapa { rotulo: string; n: number | null; taxa: number | null; detalhe?: string }
export interface Funil {
  principal: Etapa[];
  bumps: { nome: string; n: number; taxa: number | null }[];
  upsells: { titulo: string; etapas: Etapa[] }[];
  medindoDesde: string | null;
  piorQueda: number | null;
}

/** "nome do anúncio|id" (padrão das UTMs da Meta) → só o nome. */
export const nomeDoCriativo = (utm: string | null | undefined): string => String(utm ?? "").split("|")[0].trim();
/** Dia em Brasília de um instante ISO. */
export const diaBr = (iso: string): string => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);

export function criativosDoFunil(passos: PassoFunil[], vendas: VendaFunil[]): string[] {
  const s = new Set<string>();
  for (const p of passos) s.add(nomeDoCriativo(p.utm?.utm_content));
  for (const v of vendas) s.add(nomeDoCriativo(v.utm_content));
  s.delete("");
  return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

const sessoes = (passos: PassoFunil[], ...nomes: string[]): number => new Set(passos.filter((p) => nomes.includes(p.passo)).map((p) => p.sessao)).size;
const unicas = (l: VendaFunil[]): number => new Set(l.map((v) => v.transacao_id)).size;
/** Só mostra a porcentagem quando faz sentido (há base e a etapa não é maior que a anterior, o que acontece quando parte do período é de antes da medição). */
const taxa = (n: number | null, base: number | null | undefined): number | null => (n === null || !base || n > base ? null : n / base);
const emCadeia = (l: Omit<Etapa, "taxa">[]): Etapa[] => l.map((e, i) => ({ ...e, taxa: i ? taxa(e.n, l[i - 1].n) : null }));

export function montarFunil(e: {
  passos: PassoFunil[]; vendas: VendaFunil[]; produtos: { id: string; nome: string }[]; cliques: number | null;
  de: string; ate: string; criativo?: string;
}): Funil {
  const doCriativo = (utm: string | null | undefined) => !e.criativo || nomeDoCriativo(utm) === e.criativo;
  const passos = e.passos.filter((p) => { const d = diaBr(p.criado_em); return d >= e.de && d <= e.ate && doCriativo(p.utm?.utm_content); });
  // o tipo da oferta vem da Cakto; linhas antigas sem tipo herdam o do mesmo produto
  const tipoDoProduto = new Map<string, string>();
  for (const v of e.vendas) if (v.oferta_tipo) tipoDoProduto.set(v.produto_id, v.oferta_tipo);
  const tipo = (v: VendaFunil) => v.oferta_tipo ?? tipoDoProduto.get(v.produto_id) ?? "main";
  const noPeriodo = e.vendas.filter((v) => v.data >= e.de && v.data <= e.ate && doCriativo(v.utm_content) && (v.tipo === "venda" || v.tipo === "pendente"));
  const nome = new Map(e.produtos.map((p) => [p.id, p.nome]));
  const principais = noPeriodo.filter((v) => tipo(v) === "main");
  const pagas = principais.filter((v) => v.tipo === "venda");

  const medindo = passos.length ? true : e.passos.length > 0;
  const n = (...nomes: string[]) => (medindo ? sessoes(passos, ...nomes) : null);
  const porProduto = (l: VendaFunil[]) => [...new Set(l.map((v) => v.produto_id))].map((id) => ({ nome: nome.get(id) ?? "Produto", n: unicas(l.filter((v) => v.produto_id === id)) })).sort((a, b) => b.n - a.n);
  const basico = n("checkout_basico"), completo = n("checkout_completo");
  const principal = emCadeia([
    { rotulo: "Cliques no anúncio", n: e.cliques },
    { rotulo: "Abriu a página", n: n("pagina_abriu") },
    { rotulo: "Viu os planos", n: n("pagina_planos") },
    { rotulo: "Clicou em comprar", n: n("checkout_basico", "checkout_completo"), detalhe: basico === null ? undefined : `${completo} no completo · ${basico} no básico` },
    { rotulo: "Gerou Pix ou pagou no cartão", n: unicas(principais) },
    { rotulo: "Comprou", n: unicas(pagas), detalhe: porProduto(pagas).map((p) => `${p.n} ${p.nome}`).join(" · ") || undefined },
  ]);

  const compradores = unicas(pagas);
  const bumps = porProduto(noPeriodo.filter((v) => tipo(v) === "orderbump" && v.tipo === "venda")).map((b) => ({ ...b, taxa: taxa(b.n, compradores) }));

  const doUpsell = noPeriodo.filter((v) => tipo(v) === "upsell");
  const upsells = [
    { titulo: "Upsell 1 · Insta Insights", etapas: emCadeia([
      { rotulo: "Abriu a oferta", n: n("insta_abriu") },
      { rotulo: "Clicou em Sim", n: n("insta_sim"), detalhe: medindo ? `${n("insta_nao")} clicaram em Não` : undefined },
    ]) },
    { titulo: "Upsell 2 · Instalivros", etapas: emCadeia([
      { rotulo: "Abriu a oferta", n: n("livros_abriu") },
      { rotulo: "Ligou o som do vídeo", n: n("livros_video") },
      { rotulo: "Chegou na oferta do vídeo", n: n("livros_oferta") },
      { rotulo: "Clicou em Sim", n: n("livros_sim"), detalhe: medindo ? `${n("livros_nao")} clicaram em Não` : undefined },
      { rotulo: "Gerou Pix ou pagou no cartão", n: unicas(doUpsell) },
      { rotulo: "Comprou", n: unicas(doUpsell.filter((v) => v.tipo === "venda")) },
    ]) },
  ];

  // pior queda: só com pelo menos 20 pessoas na etapa anterior, senão é ruído
  let piorQueda: number | null = null;
  if (principal.filter((x) => x.taxa !== null).length >= 2) principal.forEach((et, i) => { if (et.taxa !== null && (principal[i - 1].n ?? 0) >= 20 && (piorQueda === null || et.taxa < principal[piorQueda].taxa!)) piorQueda = i; });
  const medindoDesde = e.passos.length ? diaBr(e.passos.reduce((m, p) => (p.criado_em < m ? p.criado_em : m), e.passos[0].criado_em)) : null;
  return { principal, bumps, upsells, medindoDesde, piorQueda };
}
