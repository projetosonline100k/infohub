import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  aplicarUtmHerdada, funilZero, hojeBrasilia, intervalo, montarTabela, somarDias,
  type EventoSimples, type InsightDia, type LeadSimples, type Nivel, type PeriodoId,
} from "@/lib/trafego/atribuicao";
import { custosValidos, custosZero, periodoAnterior, type Custos, type EventoVenda } from "@/lib/trafego/painel";
import { separarRobos } from "@/lib/quiz/robos";
import { PainelResultados, lerVisao, gravarVisao, type Visao as VisaoCaixa } from "@/components/trafego/PainelResultados";
import { RankingCriativos } from "@/components/trafego/RankingCriativos";
import { FunilAnuncios } from "@/components/trafego/FunilAnuncios";

const db = supabase as unknown as SupabaseClient;

/** O que expert_dados devolve (mesmos formatos que a aba Tráfego do dono lê das tabelas). */
interface Dados {
  moeda: string; sincronizada_em: string | null;
  custos: { taxa_plataforma_pct: number | string; imposto_pct: number | string; outros_custos_dia: number | string } | null;
  vendas: EventoVenda[];
  campanhas: { ref: string; nome: string; status: string | null; orcamento: number | null }[];
  conjuntos: { ref: string; nome: string; campanha_ref: string; status: string | null; orcamento: number | null }[];
  anuncios: { ref: string; nome: string; conjunto_ref: string; campanha_ref: string; status: string | null; miniatura: string | null }[];
  insights: (InsightDia & { nivel: Nivel })[];
  quizzes: { slug: string; status: string; variante_de: string | null; pular_intro: boolean }[];
  /** Uma linha por sessão do quiz: s = sessão, t = 1º evento, v = visitou, u = UTM da visita, p = passo máximo, f = terminou, c = clicou na oferta. */
  sessoes: { s: string; t: string; v: boolean; u: EventoSimples["utm"]; p: number | null; f: boolean; c: boolean }[];
  leads: LeadSimples[];
}

/** Remonta os eventos do quiz a partir do resumo por sessão (o funil e o filtro de robôs só olham isso). */
function eventosDasSessoes(sessoes: Dados["sessoes"]): EventoSimples[] {
  const l: EventoSimples[] = [];
  for (const x of sessoes) {
    if (x.v) l.push({ sessao: x.s, tipo: "visita", passo: -1, criado_em: x.t, utm: x.u ?? null });
    if (x.p != null) l.push({ sessao: x.s, tipo: "passo", passo: x.p, criado_em: x.t });
    if (x.f) l.push({ sessao: x.s, tipo: "fim", passo: 0, criado_em: x.t });
    if (x.c) l.push({ sessao: x.s, tipo: "cta", passo: 0, criado_em: x.t });
  }
  return l;
}

export type AbaTrafego = "resultados" | "criativos" | "paginas";
const PERIODOS: { id: PeriodoId; r: string }[] = [{ id: "hoje", r: "Hoje" }, { id: "ontem", r: "Ontem" }, { id: "7d", r: "7 dias" }, { id: "30d", r: "30 dias" }];

/** Tráfego e páginas da expert (13/12/2026): mesmas contas da aba Tráfego do dono, só leitura. */
export function TrafegoExpert({ aba, previa }: { aba: AbaTrafego; previa?: string }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [periodo, setPeriodo] = useState<PeriodoId>("hoje");
  const [atualizadoEm, setAtualizadoEm] = useState(Date.now());
  const [visaoCaixa, setVisaoCaixa] = useState<VisaoCaixa>(lerVisao);

  const ler = useCallback(async () => {
    setLendo(true);
    const { data, error } = await db.rpc("expert_dados", { p_dias: 62, ...(previa ? { p_expert: previa } : {}) });
    setLendo(false);
    if (error) { setErro(error.message); return; }
    setErro(""); setDados(data as Dados); setAtualizadoEm(Date.now());
  }, [previa]);
  useEffect(() => { void ler(); const t = window.setInterval(() => { if (!document.hidden) void ler(); }, 120_000); return () => window.clearInterval(t); }, [ler]);

  const base = useMemo(() => {
    if (!dados) return null;
    const insights: Record<Nivel, InsightDia[]> = { campanha: [], conjunto: [], anuncio: [] };
    for (const x of dados.insights) insights[x.nivel]?.push({ ref: x.ref, dia: x.dia, gasto: +x.gasto, impressoes: +x.impressoes, cliques: +x.cliques, resultados: +x.resultados });
    const custos: Custos = dados.custos ? custosValidos({ taxaPct: +dados.custos.taxa_plataforma_pct, impostoPct: +dados.custos.imposto_pct, outrosDia: +dados.custos.outros_custos_dia }) : custosZero();
    return {
      ...dados, insights, custos,
      vendas: dados.vendas.map(aplicarUtmHerdada),
      eventos: separarRobos(eventosDasSessoes(dados.sessoes)).limpos,
      minimoComecou: dados.quizzes.length > 0 && dados.quizzes.every((q) => q.pular_intro) ? 2 : 1,
    };
  }, [dados]);

  const { de, ate } = useMemo(() => intervalo(periodo, hojeBrasilia(), { de: somarDias(hojeBrasilia(), -6), ate: hojeBrasilia() }), [periodo]);
  const vendasVisao = useMemo(() => (!base ? [] : visaoCaixa === "caixa" ? base.vendas : base.vendas.filter((v) => v.tipo !== "reembolso")), [base, visaoCaixa]);
  const est = useMemo(() => ({ campanhas: base?.campanhas ?? [], conjuntos: base?.conjuntos ?? [], anuncios: base?.anuncios ?? [] }), [base]);
  const tabela = useMemo(() => {
    if (!base) return null;
    const statusDe: Record<string, { status: string | null; orcamento: number | null }> = {};
    for (const c of base.campanhas) statusDe[`campanha:${c.ref}`] = { status: c.status, orcamento: c.orcamento };
    for (const c of base.conjuntos) statusDe[`conjunto:${c.ref}`] = { status: c.status, orcamento: c.orcamento };
    for (const a of base.anuncios) statusDe[`anuncio:${a.ref}`] = { status: a.status, orcamento: null };
    return montarTabela({ est: { ...est, statusDe }, insights: base.insights, vendas: vendasVisao, eventos: base.eventos, leads: base.leads, de, ate, minimoComecou: base.minimoComecou });
  }, [base, est, vendasVisao, de, ate]);
  const tabelaAnt = useMemo(() => {
    if (!base) return null;
    const ant = periodoAnterior(de, ate);
    return montarTabela({ est: { campanhas: [], conjuntos: [], anuncios: [] }, insights: { campanha: [], conjunto: [], anuncio: [] }, vendas: base.vendas, eventos: base.eventos, leads: base.leads, de: ant.de, ate: ant.ate, minimoComecou: base.minimoComecou });
  }, [base, de, ate]);
  const miniaturas = useMemo(() => Object.fromEntries((base?.anuncios ?? []).map((a) => [a.ref, a.miniatura])), [base]);
  const moeda = base?.moeda ?? "BRL";
  const minutos = base?.sincronizada_em ? Math.max(0, Math.floor((Date.now() - Date.parse(base.sincronizada_em)) / 60_000)) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {PERIODOS.map((p) => <button key={p.id} type="button" onClick={() => setPeriodo(p.id)} className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold", periodo === p.id ? "bg-white text-black" : "border border-white/15 text-white/70 hover:bg-white/10")}>{p.r}</button>)}
        <span className="ml-auto text-xs text-white/45">{minutos === null ? "" : `anúncios atualizados há ${minutos < 60 ? `${minutos} min` : `${Math.floor(minutos / 60)} h`}`}</span>
        <button type="button" onClick={() => void ler()} disabled={lendo} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:bg-white/10 disabled:opacity-50">
          {lendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Atualizar
        </button>
      </div>
      {erro && <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-100">Não consegui carregar: {erro}</p>}
      {!base ? <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-white/50" />
        : aba === "resultados" ? (
          <PainelResultados vendas={base.vendas} est={est} insights={base.insights} temMeta={base.insights.campanha.length > 0}
            funil={tabela?.total.funil ?? funilZero()} funilAnterior={tabelaAnt?.total.funil ?? funilZero()} de={de} ate={ate} moeda={moeda}
            custos={base.custos} custosDisponivel salvarCustos={async () => {}} atualizadoEm={atualizadoEm}
            visao={visaoCaixa} escolherVisao={(v) => { setVisaoCaixa(v); gravarVisao(v); }} somenteLeitura />)
        : aba === "criativos" ? (
          <RankingCriativos linhas={tabela?.linhas ?? []} custos={base.custos} ticketMedio={tabela && tabela.total.vendas > 0 ? tabela.total.faturamento / tabela.total.vendas : null} miniaturas={miniaturas} moeda={moeda} />)
        : <FunilAnuncios linhas={tabela?.linhas ?? []} extras={tabela?.extras ?? []} moeda={moeda} />}
    </div>
  );
}
