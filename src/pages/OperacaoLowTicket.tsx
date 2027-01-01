import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowUpRight, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { confirmar } from "@/components/DialogosGlobais";
import { CardMetrica, EvolucaoRoas, FiltroProjetos, GraficoFaturamento, RankingProdutos } from "@/components/operacao/GraficosOperacao";
import { TrafegoProjeto } from "@/components/trafego/TrafegoProjeto";
import { GerenciadorDoProjeto, PaginaEInfo, type FichaProjeto } from "@/components/operacao/PaginaEInfo";
import { FunilProduto } from "@/components/operacao/FunilProduto";
import { RetencaoVideo } from "@/components/operacao/RetencaoVideo";
import { brl, nf, pct } from "@/components/trafego/formato";
import { chamarFacebook } from "@/lib/empresa/adsApi";
import { etiqueta, gastoPorSigla, limparSigla } from "@/lib/operacao/sigla";
import { cn } from "@/lib/utils";
import { aplicarUtmHerdada, hojeBrasilia, intervalo, somarDias, type InsightDia, type PeriodoId } from "@/lib/trafego/atribuicao";
import { periodoAnterior, preparar, variacao, type Custos, type EventoVenda, type Preparado } from "@/lib/trafego/painel";
import { resumirProjeto, totalDaOperacao, type ProjetoResumo, type Situacao } from "@/lib/operacao/resumo";
import { alternar, corDoProjeto, janelaDoGrafico, lerOcultos, serieOperacao, type EntradaSerie } from "@/lib/operacao/graficos";

const db = supabase as unknown as SupabaseClient;
const OPERACAO = "low_ticket";
const COLUNAS_VENDA = "produto_id, transacao_id, plataforma, tipo, valor, data, recebido_em, produto_plataforma, metodo_pagamento, comprador_nome, utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_atribuida, atribuicao, liquido_centavos:payload->Commissions->>my_commission";   // sem e-mail nem telefone do comprador
const PERIODOS: { id: PeriodoId; r: string }[] = [{ id: "hoje", r: "Hoje" }, { id: "ontem", r: "Ontem" }, { id: "7d", r: "7 dias" }, { id: "30d", r: "30 dias" }];
const SITUACAO: Record<Situacao, { r: string; cls: string }> = {
  lucrando: { r: "No verde", cls: "bg-status-success/15 text-status-success" },
  no_vermelho: { r: "No vermelho", cls: "bg-status-danger/15 text-status-danger" },
  sem_gasto: { r: "Sem gasto da Meta", cls: "bg-muted text-muted-foreground" },
  sem_vendas: { r: "Sem vendas", cls: "bg-muted text-muted-foreground" },
};

interface Projeto { id: string; nome: string; produtos: string[]; ficha: FichaProjeto; contas: string[]; aviso: string | null }
interface Cliente { id: string; nome_especialista: string; operacao_info: FichaProjeto | null }
type InsightConta = InsightDia & { conta_ref: string };
/** O que veio do banco (60 dias), sem depender do período: trocar período ou filtro não busca de novo. */
interface Bruto {
  clientes: Cliente[]; produtos: { id: string; cliente_id: string; nome_produto: string; status: string }[];
  vendasPor: Map<string, EventoVenda[]>; insights: InsightConta[]; campanhas: { ref: string; nome: string; conta: string }[];
  custoPor: Map<string, Partial<Custos>>; contasDe: Map<string, string[]>; carregadoEm: number;
  contasVelhas: { conta_ref: string; sincronizada_em: string | null }[];
}
interface Dados {
  projetos: Projeto[]; resumos: Map<string, ProjetoResumo>; anteriores: Map<string, ProjetoResumo>; carregadoEm: number;
  semSigla: { campanhas: number; gasto: number; nomes: string[] };
  contasVelhas: { conta_ref: string; sincronizada_em: string | null }[];
}
const CHAVE_OCULTOS = "operacao-low-ticket:ocultos";
const MIN_SYNC = 15;   // a Meta é puxada de novo quando a conta tem mais de 15 min (como na aba Tráfego)

/** Operação low ticket (24/12/2026, Davi: "estou testando vários produtos"): os projetos de ticket baixo juntos, com as
 *  mesmas contas do painel Resultados do Tráfego (lucro líquido, ROAS, CPA) e o Tráfego completo de cada projeto logo abaixo. */
export default function OperacaoLowTicket() {
  const navigate = useNavigate();
  const [busca] = useSearchParams();   // /operacao?projeto=<id>&aba=trafego abre direto num projeto
  const [periodo, setPeriodo] = useState<PeriodoId>("7d");
  const [bruto, setBruto] = useState<Bruto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aberto, setAberto] = useState<string | null>(busca.get("projeto"));
  const [aba, setAba] = useState<"ficha" | "funil" | "trafego">(busca.get("aba") === "trafego" ? "trafego" : busca.get("aba") === "funil" ? "funil" : "ficha");
  const [adicionando, setAdicionando] = useState(false);
  const [fora, setFora] = useState<{ id: string; nome_especialista: string }[]>([]);
  // filtro de produtos: guarda só os ocultos (projeto novo na operação aparece marcado) e lembra a escolha neste navegador
  const [ocultos, setOcultos] = useState<Set<string>>(() => lerOcultos(typeof localStorage === "undefined" ? null : localStorage.getItem(CHAVE_OCULTOS)));
  const mudarOcultos = (n: Set<string>) => { setOcultos(n); try { localStorage.setItem(CHAVE_OCULTOS, JSON.stringify([...n])); } catch { /* sem armazenamento: vale só nesta visita */ } };

  const ler = useCallback(async () => {
    setCarregando(true); setErro(null);
    try {
      const hoje = hojeBrasilia();
      const de60 = somarDias(hoje, -59);   // 30 dias + os 30 anteriores, para a variação contra o período anterior
      const { data: cl, error: e1 } = await db.from("clientes").select("id, nome_especialista, operacao_info").eq("operacao", OPERACAO).eq("arquivado", false).order("nome_especialista");
      if (e1) throw new Error(e1.message);
      const clientes = (cl ?? []) as Cliente[];
      const ids = clientes.map((c) => c.id);
      if (!ids.length) { setBruto({ clientes: [], produtos: [], vendasPor: new Map(), insights: [], campanhas: [], custoPor: new Map(), contasDe: new Map(), carregadoEm: Date.now(), contasVelhas: [] }); return; }

      const [prods, contas, custos] = await Promise.all([
        db.from("produtos_cliente").select("id, cliente_id, nome_produto, status").in("cliente_id", ids),
        db.from("ads_contas").select("conta_ref, cliente_id, sincronizada_em"),
        db.from("trafego_custos").select("cliente_id, taxa_plataforma_pct, imposto_pct, outros_custos_dia").in("cliente_id", ids),
      ]);
      const produtos = (prods.data ?? []) as Bruto["produtos"];
      const todasContas = (contas.data ?? []) as { conta_ref: string; cliente_id: string | null; sincronizada_em: string | null }[];
      // contas do projeto: as escolhidas na ficha (várias ofertas na mesma conta) + as ligadas pelo cadastro antigo (ads_contas.cliente_id)
      const contasDe = new Map<string, string[]>();
      for (const c of clientes) contasDe.set(c.id, [...new Set([...(c.operacao_info?.contas ?? []), ...todasContas.filter((x) => x.cliente_id === c.id).map((x) => x.conta_ref)])]);
      const prodIds = produtos.map((p) => p.id);
      const refs = [...new Set([...contasDe.values()].flat())];
      const [vs, ins, camp] = await Promise.all([
        prodIds.length ? db.from("vendas_plataforma_eventos").select(COLUNAS_VENDA).in("produto_id", prodIds).gte("data", de60).order("recebido_em", { ascending: false }).limit(20000) : Promise.resolve({ data: [], error: null }),
        refs.length ? db.from("ads_insights_diarios").select("conta_ref, ref, dia, gasto, impressoes, cliques, resultados").eq("nivel", "campanha").in("conta_ref", refs).gte("dia", de60).limit(50000) : Promise.resolve({ data: [], error: null }),
        refs.length ? db.from("ads_campanhas").select("campanha_ref, nome, conta").in("conta", refs) : Promise.resolve({ data: [], error: null }),
      ]);
      if (vs.error) throw new Error(vs.error.message);
      const clienteDoProduto = new Map(produtos.map((p) => [p.id, p.cliente_id]));
      const vendasPor = new Map<string, EventoVenda[]>();
      for (const v of (vs.data ?? []) as (EventoVenda & { produto_id: string })[]) {
        const c = clienteDoProduto.get(v.produto_id); if (!c) continue;
        (vendasPor.get(c) ?? vendasPor.set(c, []).get(c)!).push(v);
      }
      const insights = ((ins.data ?? []) as InsightConta[]).map((x) => ({ conta_ref: x.conta_ref, ref: x.ref, dia: x.dia, gasto: +x.gasto, impressoes: +x.impressoes, cliques: +x.cliques, resultados: +(x.resultados ?? 0) }));
      const campanhas = ((camp.data ?? []) as { campanha_ref: string; nome: string; conta: string }[]).map((x) => ({ ref: x.campanha_ref, nome: x.nome, conta: x.conta }));
      const custoPor = new Map(((custos.data ?? []) as { cliente_id: string; taxa_plataforma_pct: number | string; imposto_pct: number | string; outros_custos_dia: number | string }[])
        .map((c): [string, Partial<Custos>] => [c.cliente_id, { taxaPct: +c.taxa_plataforma_pct, impostoPct: +c.imposto_pct, outrosDia: +c.outros_custos_dia }]));
      const velhas = todasContas.filter((x) => refs.includes(x.conta_ref) && (!x.sincronizada_em || Date.now() - Date.parse(x.sincronizada_em) > MIN_SYNC * 60_000)).map((x) => ({ conta_ref: x.conta_ref, sincronizada_em: x.sincronizada_em }));
      setBruto({ clientes, produtos, vendasPor, insights, campanhas, custoPor, contasDe, carregadoEm: Date.now(), contasVelhas: velhas });
    } catch (e) { setErro(e instanceof Error ? e.message : "Não consegui carregar a operação"); }
    finally { setCarregando(false); }
  }, []);

  useEffect(() => { void ler(); }, [ler]);

  /** Gasto de campanha de cada projeto numa janela: com sigla (ou campanha ligada à mão), só as campanhas dele; sem sigla, o gasto inteiro das contas dele. */
  const gastoNaJanela = useCallback((b: Bruto, de: string, ate: string) => {
    const comSigla = b.clientes.filter((c) => limparSigla(c.operacao_info?.sigla) || c.operacao_info?.campanhas?.length).map((c) => ({ id: c.id, sigla: c.operacao_info?.sigla ?? "", contas: b.contasDe.get(c.id) ?? [], ligadas: c.operacao_info?.campanhas ?? [] }));
    const g = gastoPorSigla(comSigla, b.campanhas, b.insights, de, ate);
    const gastoDo = (id: string): InsightDia[] => {
      const sig = g.porProjeto.get(id);
      if (sig) return sig.campanhas === 0 ? [] : sig.insights.length ? sig.insights : [{ ref: "zero", dia: de, gasto: 0, impressoes: 0, cliques: 0 }];   // campanha etiquetada sem gasto = R$ 0, não "—"
      const minhas = new Set(b.contasDe.get(id) ?? []);
      return b.insights.filter((x) => minhas.has(x.conta_ref) && x.dia >= de && x.dia <= ate);
    };
    return { g, gastoDo, comSiglaN: comSigla.length };
  }, []);

  const hoje = hojeBrasilia();   // re-lido a cada atualização (1 min): o "hoje" acompanha a virada do dia
  const periodoAtual = useMemo(() => intervalo(periodo, hoje), [periodo, hoje]);
  const dados = useMemo<Dados | null>(() => {
    if (!bruto) return null;
    const { de, ate } = periodoAtual, ant = periodoAnterior(de, ate);
    const atual = gastoNaJanela(bruto, de, ate), anterior = gastoNaJanela(bruto, ant.de, ant.ate);
    const resumos = new Map<string, ProjetoResumo>(), anteriores = new Map<string, ProjetoResumo>();
    for (const c of bruto.clientes) {
      const vendas = bruto.vendasPor.get(c.id) ?? [], custos = bruto.custoPor.get(c.id) ?? null;
      resumos.set(c.id, resumirProjeto({ id: c.id, vendas, gastoCampanhas: atual.gastoDo(c.id), custos }, de, ate));
      anteriores.set(c.id, resumirProjeto({ id: c.id, vendas, gastoCampanhas: anterior.gastoDo(c.id), custos }, ant.de, ant.ate));
    }
    const aviso = (c: Cliente): string | null => {
      const sig = limparSigla(c.operacao_info?.sigla), contas = bruto.contasDe.get(c.id) ?? [];
      if (!sig && c.operacao_info?.campanhas?.length) return contas.length ? null : "Campanha ligada, mas nenhuma conta escolhida";
      if (!sig) return contas.length ? null : "Sem sigla nem conta de anúncios";
      if (!contas.length) return `Sigla ${etiqueta(sig)}, mas nenhuma conta escolhida`;
      return atual.g.porProjeto.get(c.id)?.campanhas ? null : `Nenhuma campanha com ${etiqueta(sig)} no nome (ou ligada à mão)`;
    };
    return {
      projetos: bruto.clientes.map((c) => ({ id: c.id, nome: c.nome_especialista, produtos: bruto.produtos.filter((p) => p.cliente_id === c.id && p.status !== "Pausado").map((p) => p.nome_produto), ficha: c.operacao_info ?? {}, contas: bruto.contasDe.get(c.id) ?? [], aviso: aviso(c) })),
      resumos, anteriores, carregadoEm: bruto.carregadoEm, semSigla: atual.comSiglaN ? atual.g.semSigla : { campanhas: 0, gasto: 0, nomes: [] }, contasVelhas: bruto.contasVelhas,
    };
  }, [bruto, periodoAtual, gastoNaJanela]);

  // Meta: contas com mais de 15 min são puxadas aqui mesmo (como na aba Tráfego), no máximo 1 tentativa a cada 15 min por conta
  const tentouSync = useRef(new Map<string, number>());
  const [sincronizando, setSincronizando] = useState(false);
  useEffect(() => {
    const velhas = (dados?.contasVelhas ?? []).filter((c) => Date.now() - (tentouSync.current.get(c.conta_ref) ?? 0) > MIN_SYNC * 60_000);
    if (!velhas.length || sincronizando) return;
    velhas.forEach((c) => tentouSync.current.set(c.conta_ref, Date.now()));
    setSincronizando(true);
    void Promise.all(velhas.map(async (c) => {
      const antiga = !c.sincronizada_em || Date.now() - Date.parse(c.sincronizada_em) > 24 * 3600_000;
      try { await chamarFacebook("sync", { conta_ref: c.conta_ref, dias: antiga ? 30 : 3 }); } catch (e) { toast.error(`Meta: ${(e as Error).message}`); }
    })).finally(() => { setSincronizando(false); void ler(); });
  }, [dados, sincronizando, ler]);
  useEffect(() => {   // vendas novas aparecem sozinhas (a cada minuto e quando a janela volta ao foco)
    const t = setInterval(() => void ler(), 60_000);
    const f = () => void ler();
    window.addEventListener("focus", f);
    return () => { clearInterval(t); window.removeEventListener("focus", f); };
  }, [ler]);

  const todos = useMemo(() => dados?.projetos ?? [], [dados]);
  const ids = useMemo(() => todos.map((p) => p.id), [todos]);
  const visiveis = useMemo(() => todos.filter((p) => !ocultos.has(p.id)), [todos, ocultos]);
  useEffect(() => { if (dados && (!aberto || !visiveis.some((p) => p.id === aberto))) setAberto(visiveis[0]?.id ?? null); }, [dados, aberto, visiveis]);

  const lista = useMemo(() => (dados ? visiveis.map((p) => ({ p, x: dados.resumos.get(p.id)! })) : []), [dados, visiveis]);
  const total = useMemo(() => totalDaOperacao(lista.map((l) => l.x)), [lista]);
  const totalAnt = useMemo(() => totalDaOperacao(dados ? visiveis.map((p) => dados.anteriores.get(p.id)!) : []), [dados, visiveis]);
  // gráficos: a janela é o período (Hoje/Ontem mostram a semana que termina no dia, senão não há o que comparar)
  const serie = useMemo(() => {
    if (!bruto) return [];
    const { de, ate } = janelaDoGrafico(periodoAtual.de, periodoAtual.ate);
    const { gastoDo } = gastoNaJanela(bruto, de, ate);
    const entradas: EntradaSerie[] = bruto.clientes.filter((c) => !ocultos.has(c.id)).map((c) => ({ id: c.id, p: preparar((bruto.vendasPor.get(c.id) ?? []).map(aplicarUtmHerdada), Date.now()) as Preparado, custos: bruto.custoPor.get(c.id) ?? null, gastoCampanhas: gastoDo(c.id) }));
    return serieOperacao(entradas, de, ate);
  }, [bruto, periodoAtual, ocultos, gastoNaJanela]);
  const projetosCor = useMemo(() => todos.map((p) => ({ id: p.id, nome: p.nome, cor: corDoProjeto(ids, p.id) })), [todos, ids]);
  const coresPor = useMemo(() => Object.fromEntries(projetosCor.map((p) => [p.id, p.cor])), [projetosCor]);
  const projetosVisiveisCor = useMemo(() => projetosCor.filter((p) => !ocultos.has(p.id)), [projetosCor, ocultos]);
  const sp = (f: (p: (typeof serie)[number]) => number | null) => serie.map(f);

  const abrirAdicionar = async () => {
    const { data } = await db.from("clientes").select("id, nome_especialista").is("operacao", null).eq("arquivado", false).order("nome_especialista");
    setFora((data ?? []) as { id: string; nome_especialista: string }[]); setAdicionando(true);
  };
  const adicionar = async (id: string) => {
    const { error } = await db.from("clientes").update({ operacao: OPERACAO }).eq("id", id);
    if (error) { toast.error("Não consegui adicionar o projeto"); return; }
    setAdicionando(false); setAberto(id); toast.success("Projeto na operação"); void ler();
  };
  const tirar = async (id: string, nome: string) => {
    if (!(await confirmar(`Tirar "${nome}" da operação?`, { botao: "Tirar", destrutivo: false, descricao: "O projeto continua existindo; só deixa de aparecer aqui." }))) return;
    const { error } = await db.from("clientes").update({ operacao: null }).eq("id", id);
    if (error) toast.error("Não consegui tirar o projeto"); else { toast.success("Projeto fora da operação"); void ler(); }
  };

  const verde = (v: number | null) => (v === null ? "" : v > 0 ? "text-status-success" : v < 0 ? "text-status-danger" : "");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold md:text-2xl">Operação low ticket</h1>
          <p className="text-xs text-muted-foreground md:text-sm">Os produtos de ticket baixo juntos: faturamento, gasto, lucro e tráfego de cada um.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-1 rounded-lg border border-border p-0.5 md:flex-none">
            {PERIODOS.map((p) => (
              <button key={p.id} onClick={() => setPeriodo(p.id)} className={cn("flex-1 whitespace-nowrap rounded-md px-1.5 py-2 text-sm transition-colors md:flex-none md:px-3 md:py-1.5", periodo === p.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{p.r}</button>
            ))}
          </div>
          <Button variant="outline" size="icon" onClick={() => void ler()} disabled={carregando} aria-label="Atualizar">{carregando || sincronizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</Button>
          <Button onClick={() => void abrirAdicionar()} aria-label="Adicionar projeto" className="shrink-0 px-3"><Plus className="h-4 w-4 md:mr-1" /><span className="hidden md:inline">Adicionar projeto</span></Button>
        </div>
      </div>

      {erro && <div className="rounded-lg border border-status-danger/40 bg-status-danger/10 p-3 text-sm text-status-danger">{erro}</div>}
      {!dados && !erro && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando a operação…</div>}

      {dados && !dados.projetos.length && (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <p className="font-medium">Nenhum projeto na operação ainda</p>
          <p className="mt-1 text-sm text-muted-foreground">Adicione os projetos de ticket baixo para ver tudo junto.</p>
          <Button className="mt-4" onClick={() => void abrirAdicionar()}><Plus className="mr-1 h-4 w-4" />Adicionar projeto</Button>
        </div>
      )}

      {dados && dados.projetos.length > 0 && (
        <>
          <FiltroProjetos projetos={projetosCor} ocultos={ocultos} aoAlternar={(id) => mudarOcultos(alternar(ocultos, id))} aoTodos={() => mudarOcultos(new Set())} aoNenhum={() => mudarOcultos(new Set(ids))} />

          {visiveis.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhum produto marcado. Marque um acima para ver os números.</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <CardMetrica rotulo="Faturamento" valor={brl(total.faturamento)} delta={variacao(total.faturamento, totalAnt.faturamento)} cor="#22c55e" serie={sp((x) => x.faturamento)} dica={`${total.vendas} ${total.vendas === 1 ? "venda" : "vendas"}`} />
                <CardMetrica rotulo="Gasto em anúncios" valor={brl(total.gasto)} delta={variacao(total.gasto, totalAnt.gasto)} subirEhBom={false} cor="#6366f1" serie={sp((x) => x.gasto)} />
                <CardMetrica rotulo="Lucro líquido" valor={brl(total.lucro)} delta={variacao(total.lucro, totalAnt.lucro)} cor={total.lucro !== null && total.lucro < 0 ? "#ef4444" : "#22c55e"} serie={sp((x) => x.lucro)} dica={total.lucro === null ? "Sem gasto da Meta" : undefined} />
                <CardMetrica rotulo="ROAS" valor={total.roas === null ? "—" : `${nf(total.roas, 2)}x`} delta={variacao(total.roas, totalAnt.roas)} cor="#06b6d4" serie={sp((x) => x.roas)} />
                <CardMetrica rotulo="CPA" valor={brl(total.cpa)} delta={variacao(total.cpa, totalAnt.cpa)} subirEhBom={false} cor="#f59e0b" serie={sp((x) => x.cpa)} />
                <CardMetrica rotulo="Projetos" valor={`${total.lucrando}/${lista.length}`} cor="#a855f7" dica={total.noVermelho ? `${total.noVermelho} no vermelho` : "no verde"} />
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                <GraficoFaturamento serie={serie} projetos={projetosVisiveisCor} />
                <RankingProdutos itens={lista.map(({ p, x }) => ({ id: p.id, nome: p.nome, faturamento: x.r.faturamento, vendas: x.r.aprovadas }))} cores={coresPor} />
              </div>
              <EvolucaoRoas serie={serie} />
            </>
          )}

          {visiveis.length > 0 && <div className="space-y-2 md:hidden">
            {lista.map(({ p, x }) => (
              <button key={p.id} type="button" onClick={() => { setAberto(p.id); setTimeout(() => document.getElementById("operacao-detalhe")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}
                className={cn("w-full rounded-xl border border-border p-3 text-left transition-colors", aberto === p.id ? "border-primary bg-primary/5" : "bg-card")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 font-semibold"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: coresPor[p.id] }} /><span className="truncate">{p.nome}</span></span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", SITUACAO[x.situacao].cls)}>{SITUACAO[x.situacao].r}</span>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-x-2 gap-y-2 text-sm">
                  <div><p className="text-[10px] uppercase text-muted-foreground">Faturamento</p><p className="font-semibold tabular-nums">{brl(x.r.faturamento)}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground">Lucro</p><p className={cn("font-bold tabular-nums", verde(x.r.lucro))}>{brl(x.r.lucro)}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground">ROAS</p><p className="font-semibold tabular-nums">{x.r.roas === null ? "—" : `${nf(x.r.roas, 2)}x`}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground">Vendas</p><p className="font-semibold tabular-nums">{x.r.aprovadas}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground">Gasto</p><p className="font-semibold tabular-nums">{brl(x.r.gasto)}</p></div>
                  <div><p className="text-[10px] uppercase text-muted-foreground">CPA</p><p className="font-semibold tabular-nums">{brl(x.r.cpa)}</p></div>
                </div>
                {p.aviso && <p className="mt-2 text-xs text-status-warning">{p.aviso}</p>}
              </button>
            ))}
          </div>}
          {visiveis.length > 0 && <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Projeto</th><th className="px-3 py-3 text-right">Faturamento</th><th className="px-3 py-3 text-right">Vendas</th>
                  <th className="px-3 py-3 text-right">Gasto</th><th className="px-3 py-3 text-right">Lucro</th><th className="px-3 py-3 text-right">ROAS</th>
                  <th className="px-3 py-3 text-right">CPA</th><th className="px-3 py-3 text-right">Reembolso</th><th className="px-3 py-3 text-left">Situação</th><th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {lista.map(({ p, x }) => (
                  <tr key={p.id} onClick={() => setAberto(p.id)} className={cn("cursor-pointer border-t border-border transition-colors hover:bg-muted/40", aberto === p.id && "bg-primary/5")}>
                    <td className="px-4 py-3"><div className="flex items-center gap-2 font-medium"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: coresPor[p.id] }} />{p.nome}</div>{p.produtos.length > 0 && <div className="text-xs text-muted-foreground">{p.produtos.join(" · ")}{limparSigla(p.ficha.sigla) ? ` · ${etiqueta(p.ficha.sigla!)}` : ""}</div>}
                      {p.aviso && <div className="text-xs text-status-warning">{p.aviso}</div>}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{brl(x.r.faturamento)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{x.r.aprovadas}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{brl(x.r.gasto)}</td>
                    <td className={cn("px-3 py-3 text-right font-semibold tabular-nums", verde(x.r.lucro))}>{brl(x.r.lucro)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{x.r.roas === null ? "—" : `${nf(x.r.roas, 2)}x`}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{brl(x.r.cpa)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{pct(x.r.pctReembolso)}</td>
                    <td className="px-3 py-3"><span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", SITUACAO[x.situacao].cls)}>{SITUACAO[x.situacao].r}</span></td>
                    <td className="px-2 py-3"><button title="Tirar da operação" aria-label={`Tirar ${p.nome} da operação`} onClick={(e) => { e.stopPropagation(); void tirar(p.id, p.nome); }} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
          {dados.semSigla.campanhas > 0 && (
            <div className="rounded-lg border border-status-warning/40 bg-status-warning/10 p-3 text-sm" title={dados.semSigla.nomes.join("\n")}>
              <b>{brl(dados.semSigla.gasto)}</b> gastos neste período em {dados.semSigla.campanhas} {dados.semSigla.campanhas === 1 ? "campanha" : "campanhas"} <b>sem sigla</b> nas contas da operação, então não entram no lucro de nenhum projeto.
              Coloque a sigla entre colchetes no início do nome na Meta, ex.: <b>[croche] {dados.semSigla.nomes[0]}</b>.
            </div>
          )}
          <p className="text-xs text-muted-foreground">Lucro = vendas líquidas (descontados taxa da plataforma, imposto e reembolso) menos o gasto da Meta, com os custos de cada projeto. Com sigla, só entram as campanhas que levam a sigla entre colchetes no nome. Sem campanha da sigla (ou sem conta), gasto e lucro ficam "—". Atualiza sozinho a cada minuto.</p>

          {aberto && (() => {
            const proj = visiveis.find((p) => p.id === aberto);
            if (!proj) return null;
            return (
              <section id="operacao-detalhe" className="scroll-mt-3 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">{proj.nome}</h2>
                  <Button variant="outline" size="sm" onClick={() => navigate(`/clientes/${aberto}`)}>Abrir projeto<ArrowUpRight className="ml-1 h-4 w-4" /></Button>
                </div>
                <div className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&>*]:shrink-0">
                  {visiveis.map((p) => (
                    <button key={p.id} onClick={() => setAberto(p.id)} className={cn("rounded-full border px-3 py-1 text-sm", aberto === p.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>{p.nome}</button>
                  ))}
                  <span className="mx-1 h-5 w-px bg-border" />
                  {([["ficha", "Página e info"], ["funil", "Funil"], ["trafego", "Tráfego e criativos"]] as const).map(([id, r]) => (
                    <button key={id} onClick={() => setAba(id)} className={cn("rounded-md px-3 py-1 text-sm font-medium", aba === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{r}</button>
                  ))}
                </div>
                {aba === "ficha"
                  ? <div className="space-y-4">
                      <PaginaEInfo clienteId={proj.id} nome={proj.nome} produtos={proj.produtos} ficha={proj.ficha} resumo={dados.resumos.get(proj.id)} aoSalvar={() => void ler()} />
                      <GerenciadorDoProjeto clienteId={proj.id} ficha={proj.ficha} aoMudar={() => void ler()} />
                    </div>
                  : aba === "funil"
                  ? <div className="space-y-4">
                      <FunilProduto key={aberto} clienteId={aberto} de={periodoAtual.de} ate={periodoAtual.ate} contas={proj.contas} sigla={limparSigla(proj.ficha.sigla) || undefined} campanhasLigadas={proj.ficha.campanhas} />
                      <RetencaoVideo key={`video-${aberto}`} clienteId={aberto} de={periodoAtual.de} ate={periodoAtual.ate} />
                    </div>
                  : <TrafegoProjeto key={`${aberto}|${proj.ficha.sigla ?? ""}|${proj.contas.join(",")}|${(proj.ficha.campanhas ?? []).join(",")}`} clienteId={aberto} sigla={limparSigla(proj.ficha.sigla) || undefined} campanhasLigadas={proj.ficha.campanhas} contasRefs={proj.contas} />}
              </section>
            );
          })()}
        </>
      )}

      <Dialog open={adicionando} onOpenChange={setAdicionando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar à operação low ticket</DialogTitle>
            <DialogDescription>Escolha um projeto existente. Para um produto novo, crie o projeto em Projetos Milionários e volte aqui.</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {fora.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Todos os projetos já estão na operação.</p>}
            {fora.map((c) => (
              <button key={c.id} onClick={() => void adicionar(c.id)} className="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2.5 text-left text-sm hover:border-primary/50 hover:bg-muted/40">
                {c.nome_especialista}<Plus className="h-4 w-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
