// Topo da aba Resultados (06/12/2026): resultado em destaque, CPA × ponto de equilíbrio, gráfico do período, funil,
// diagnóstico automático e a faixa de indicadores. Só apresenta: as contas ficam em src/lib/trafego/painel.ts.
import type { ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle, BarChart3, BadgeCheck, CircleDollarSign, Database, Filter, Info, MousePointerClick, Percent, RotateCcw, ShoppingCart, Sparkles, Tag, Target, TrendingUp, Users, Wallet, Waypoints,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Funil } from "@/lib/trafego/atribuicao";
import { cpaEquilibrio, diagnosticar, variacao, type Diagnostico, type PontoDia, type Resumo } from "@/lib/trafego/painel";
import { brl, nf, pct } from "./formato";

interface Props {
  r: Resumo; ra: Resumo; serie: PontoDia[]; funil: Funil; funilAnterior: Funil; moeda: string; herdadas: number;
  /** Visão Aquisição: reembolsos do período que ficaram fora da conta (só mostra). */
  reembolsosFora?: { n: number; valor: number } | null;
}

const vidro = "rounded-2xl border border-white/10 bg-gradient-to-b from-[#101a2c] to-[#0b1220] shadow-[0_0_0_1px_rgba(56,189,248,0.03)]";

/** Seta + % (verde quando é bom, vermelho quando é ruim). */
function Var({ v, menorMelhor, pilula, curto }: { v: number | null; menorMelhor?: boolean; pilula?: boolean; curto?: boolean }) {
  if (v === null) return <span className="text-xs text-white/30">sem comparação</span>;
  const bom = Math.abs(v) < 0.005 ? null : menorMelhor ? v < 0 : v > 0;
  const txt = `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const cor = bom === null ? "text-white/50" : bom ? "text-emerald-300" : "text-rose-300";
  const seta = Math.abs(v) < 0.005 ? "=" : v > 0 ? "▲" : "▼";
  if (pilula) return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold", bom === null ? "bg-white/10" : bom ? "bg-emerald-500/15" : "bg-rose-500/15", cor)}>{seta} {txt}</span>;
  return <span className={cn("text-xs font-semibold", cor)}>{seta} {txt}{!curto && <span className="font-normal text-white/50"> vs. período anterior</span>}</span>;
}

function Grande({ icone, titulo, valor, v, menorMelhor }: { icone: ReactNode; titulo: string; valor: string; v: number | null; menorMelhor?: boolean }) {
  return (
    <div className={cn(vidro, "flex flex-col justify-between p-5")}>
      <p className="flex items-center gap-2.5 text-sm font-semibold text-white/85"><span className="text-sky-300">{icone}</span>{titulo}</p>
      <p className="mt-3 text-3xl font-extrabold tabular-nums tracking-tight">{valor}</p>
      <div className="mt-2"><Var v={v} menorMelhor={menorMelhor} /></div>
    </div>
  );
}

function Mini({ icone, titulo, valor, v, menorMelhor, sub, negativo }: { icone: ReactNode; titulo: string; valor: string; v?: number | null; menorMelhor?: boolean; sub?: string; negativo?: boolean }) {
  return (
    <div className={cn(vidro, "p-3.5")}>
      <p className="flex items-center gap-2 text-xs font-medium text-white/70"><span className="text-sky-300">{icone}</span>{titulo}</p>
      <p className={cn("mt-2 text-xl font-bold tabular-nums", negativo ? "text-rose-300" : "text-white")}>{valor}</p>
      <div className="mt-1 min-h-[16px]">{v !== undefined ? <Var v={v} menorMelhor={menorMelhor} curto /> : sub && <span className="text-xs text-white/45">{sub}</span>}</div>
    </div>
  );
}

const ICONE_DIAG: Record<Diagnostico["tom"], { i: ReactNode; cor: string }> = {
  alerta: { i: <AlertTriangle className="h-5 w-5" />, cor: "bg-rose-500/15 text-rose-300" },
  bom: { i: <TrendingUp className="h-5 w-5" />, cor: "bg-emerald-500/15 text-emerald-300" },
  info: { i: <Info className="h-5 w-5" />, cor: "bg-sky-500/15 text-sky-300" },
};

export function ResumoVisual({ r, ra, serie, funil, funilAnterior, moeda, herdadas, reembolsosFora }: Props) {
  const m = (x: number | null) => brl(x, moeda);
  const dividir = (a: number | null, b: number) => (a !== null && b > 0 ? a / b : null);
  const conv = funil.visitas > 0 ? r.aprovadas / funil.visitas : null;
  const convAnt = funilAnterior.visitas > 0 ? ra.aprovadas / funilAnterior.visitas : null;
  const eq = cpaEquilibrio(r);
  const diag = diagnosticar(r, ra, conv, convAnt);
  const negativo = r.lucro !== null && r.lucro < 0;
  const escalaCpa = Math.max(r.cpa ?? 0, eq ?? 0, 1) * 1.15;
  const acimaEq = r.cpa !== null && eq !== null && eq > 0 ? r.cpa / eq - 1 : null;
  const dados = serie.map((s) => ({ ...s, rotulo: `${Number(s.dia.slice(8))}/${s.dia.slice(5, 7)}` }));
  const etapas = [
    { r: "Visitas no quiz", n: funil.visitas, sub: null as string | null },
    { r: "Leads", n: funil.leads, sub: funil.visitas ? `${pct(funil.leads / funil.visitas)} das visitas` : null },
    { r: "Vendas aprovadas", n: r.aprovadas, sub: conv !== null ? `${pct(conv)} de conversão` : null },
  ];
  const cores = ["from-sky-400 to-blue-600", "from-cyan-400 to-teal-600", "from-emerald-400 to-emerald-600"];

  return (
    <div className="space-y-4">
      {/* Linha 1: resultado em destaque + faturamento + gasto */}
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr_1fr]">
        <div className={cn("relative overflow-hidden rounded-2xl border p-5", negativo ? "border-rose-400/30 bg-gradient-to-br from-[#3a1420] via-[#1d1222] to-[#0e1424]" : "border-emerald-400/30 bg-gradient-to-br from-[#0f3326] via-[#0f1f24] to-[#0e1424]")}>
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2.5 text-base font-semibold"><Database className={cn("h-5 w-5", negativo ? "text-rose-300" : "text-emerald-300")} />Resultado líquido</p>
              <p className={cn("mt-2 text-5xl font-extrabold tabular-nums tracking-tight", r.lucro === null ? "text-white/60" : negativo ? "text-rose-400" : "text-emerald-300")}>{m(r.lucro)}</p>
              <p className="mt-2 text-sm text-white/70">{r.lucro === null ? "Precisa do gasto da Meta" : "Depois do gasto e dos custos"}</p>
            </div>
            <div className="text-right"><Var v={variacao(r.lucro, ra.lucro)} pilula /><p className="mt-2 text-xs text-white/50">vs. período anterior</p></div>
          </div>
          {dados.length > 1 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 opacity-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dados} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                  <defs><linearGradient id="gLucro" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={negativo ? "#fb7185" : "#34d399"} stopOpacity={0.35} /><stop offset="100%" stopColor={negativo ? "#fb7185" : "#34d399"} stopOpacity={0} /></linearGradient></defs>
                  <Area type="monotone" dataKey="faturamento" stroke={negativo ? "#fb7185" : "#34d399"} strokeWidth={1.5} fill="url(#gLucro)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <Grande icone={<BarChart3 className="h-5 w-5" />} titulo="Faturamento líquido" valor={m(r.receitaLiquida)} v={variacao(r.receitaLiquida, ra.receitaLiquida)} />
        <Grande icone={<Wallet className="h-5 w-5" />} titulo="Gasto com anúncios" valor={m(r.gasto)} v={variacao(r.gasto, ra.gasto)} menorMelhor />
      </div>

      {/* Linha 2: CPA × equilíbrio, gráfico do período, funil */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr_1.25fr]">
        <div className={cn(vidro, "flex flex-col p-5")}>
          <div className="flex items-start justify-between gap-2">
            <p className="flex items-center gap-2.5 text-sm font-semibold"><Target className="h-5 w-5 text-sky-300" />CPA <span className="text-xs font-normal text-white/50">(custo por venda)</span></p>
            <div className="text-right"><Var v={variacao(r.cpa, ra.cpa)} menorMelhor pilula /></div>
          </div>
          <p className="mt-2 text-4xl font-extrabold tabular-nums">{m(r.cpa)}</p>
          <div className="mt-4 space-y-3 text-sm">
            <div><div className="flex justify-between"><span className="text-white/70">CPA atual</span><b className="tabular-nums">{m(r.cpa)}</b></div>
              <div className="mt-1.5 h-2 rounded-full bg-white/10"><div className="h-2 rounded-full bg-gradient-to-r from-rose-500 to-rose-400" style={{ width: `${((r.cpa ?? 0) / escalaCpa) * 100}%` }} /></div></div>
            <div><div className="flex justify-between"><span className="text-white/70">Ponto de equilíbrio</span><b className="tabular-nums">{m(eq)}</b></div>
              <div className="mt-1.5 h-2 rounded-full bg-white/10"><div className="h-2 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${(Math.max(0, eq ?? 0) / escalaCpa) * 100}%` }} /></div></div>
          </div>
          {acimaEq !== null && (
            <p className={cn("mt-auto flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium", acimaEq > 0 ? "bg-rose-500/15 text-rose-200" : "bg-emerald-500/15 text-emerald-200")} style={{ marginTop: 16 }}>
              {acimaEq > 0 ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <BadgeCheck className="h-4 w-4 shrink-0" />}
              CPA {pct(Math.abs(acimaEq))} {acimaEq > 0 ? "acima" : "abaixo"} do ponto de equilíbrio
            </p>
          )}
          <p className="mt-2 text-[11px] text-white/40">Equilíbrio = o que cada venda deixa depois de reembolso, taxa, imposto e outros custos.</p>
        </div>

        <div className={cn(vidro, "p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2.5 text-sm font-semibold"><Waypoints className="h-5 w-5 text-sky-300" />Desempenho no período</p>
            <div className="flex gap-3 text-xs text-white/70">
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-sky-400" />Faturamento</span>
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-rose-400" />Investimento</span>
              <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-emerald-400" />Lucro líquido</span>
            </div>
          </div>
          <div className="mt-3 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dados} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="gFat" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#38bdf8" stopOpacity={0.35} /><stop offset="100%" stopColor="#38bdf8" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gInv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fb7185" stopOpacity={0.25} /><stop offset="100%" stopColor="#fb7185" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gLuc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34d399" stopOpacity={0.2} /><stop offset="100%" stopColor="#34d399" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                <XAxis dataKey="rotulo" tick={{ fill: "rgba(255,255,255,.5)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "rgba(255,255,255,.5)", fontSize: 11 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v: number) => brl(v, moeda).replace(/,00$/, "")} />
                <Tooltip contentStyle={{ background: "#0c1320", border: "1px solid rgba(255,255,255,.15)", borderRadius: 12, fontSize: 12 }} labelStyle={{ color: "#fff" }} formatter={(v: number | null) => (v === null || v === undefined ? "—" : brl(v, moeda))} />
                <Area type="monotone" dataKey="faturamento" name="Faturamento" stroke="#38bdf8" strokeWidth={2} fill="url(#gFat)" dot={{ r: 3, fill: "#38bdf8" }} />
                <Area type="monotone" dataKey="gasto" name="Investimento" stroke="#fb7185" strokeWidth={2} fill="url(#gInv)" dot={{ r: 3, fill: "#fb7185" }} connectNulls={false} />
                <Area type="monotone" dataKey="lucro" name="Lucro líquido" stroke="#34d399" strokeWidth={2} fill="url(#gLuc)" dot={{ r: 3, fill: "#34d399" }} connectNulls={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cn(vidro, "p-5")}>
          <p className="flex items-center gap-2.5 text-sm font-semibold"><Filter className="h-5 w-5 text-sky-300" />Funil de conversão</p>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-4">
            <div className="flex flex-col items-center gap-1.5">
              {etapas.map((e, i) => (
                <div key={e.r} className={cn("flex h-14 items-center justify-center bg-gradient-to-b text-lg font-extrabold tabular-nums shadow-lg", cores[i])}
                  style={{ width: `${100 - i * 22}%`, clipPath: "polygon(0 0, 100% 0, 88% 100%, 12% 100%)" }}>{nf(e.n)}</div>
              ))}
            </div>
            <div className="divide-y divide-white/10 text-sm">
              {etapas.map((e) => (
                <div key={e.r} className="flex items-baseline justify-between gap-2 py-2">
                  <div><p className="text-white/80">{e.r}</p>{e.sub && <p className="text-[11px] text-white/45">{e.sub}</p>}</div><b className="text-base tabular-nums">{nf(e.n)}</b>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-2 py-2"><p className="text-white/80">Taxa de aprovação</p><b className="text-base tabular-nums text-emerald-300">{pct(r.taxaAprovacao)}</b></div>
            </div>
          </div>
        </div>
      </div>

      {/* Inteligência da operação */}
      {diag.length > 0 && (
        <div className="grid gap-px overflow-hidden rounded-2xl border border-sky-400/20 bg-white/5 md:grid-cols-[1.1fr_repeat(4,1fr)]">
          <div className="flex items-center gap-3 bg-gradient-to-r from-sky-500/15 to-[#0e1828] p-4">
            <Sparkles className="h-8 w-8 shrink-0 text-sky-300" />
            <div><p className="text-base font-bold">Inteligência da operação</p><p className="text-xs text-white/55">Diagnóstico automático do seu tráfego</p></div>
          </div>
          {diag.map((d) => (
            <div key={d.titulo} className="flex items-start gap-3 bg-[#0e1828] p-4">
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", ICONE_DIAG[d.tom].cor)}>{ICONE_DIAG[d.tom].i}</span>
              <div><p className="text-sm font-semibold leading-snug">{d.titulo}</p><p className="mt-0.5 text-xs text-white/55">{d.detalhe}</p></div>
            </div>
          ))}
        </div>
      )}

      {/* Faixa de indicadores */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Mini icone={<Database className="h-4 w-4" />} titulo="ROAS" valor={r.roas === null ? "—" : `${nf(r.roas, 2)}x`} v={variacao(r.roas, ra.roas)} />
        <Mini icone={<Percent className="h-4 w-4" />} titulo="ROI" valor={r.roi === null ? "—" : `${nf(r.roi * 100, 1)}%`} v={variacao(r.roi, ra.roi)} negativo={r.roi !== null && r.roi < 0} />
        <Mini icone={<Tag className="h-4 w-4" />} titulo="Ticket médio" valor={m(r.ticketMedio)} v={variacao(r.ticketMedio, ra.ticketMedio)} />
        <Mini icone={<ShoppingCart className="h-4 w-4" />} titulo="Vendas aprovadas" valor={nf(r.aprovadas)} v={variacao(r.aprovadas, ra.aprovadas)} />
        <Mini icone={<BadgeCheck className="h-4 w-4" />} titulo="Taxa de aprovação" valor={pct(r.taxaAprovacao)} v={variacao(r.taxaAprovacao, ra.taxaAprovacao)} />
        <Mini icone={<TrendingUp className="h-4 w-4" />} titulo="Conversão visita → venda" valor={pct(conv)} v={variacao(conv, convAnt)} />
        <Mini icone={<Users className="h-4 w-4" />} titulo="Custo por lead" valor={m(dividir(r.gasto, funil.leads))} v={variacao(dividir(r.gasto, funil.leads), dividir(ra.gasto, funilAnterior.leads))} menorMelhor />
        {reembolsosFora
          ? <Mini icone={<RotateCcw className="h-4 w-4" />} titulo="Reembolsos (fora da conta)" valor={m(reembolsosFora.valor)} sub={`${nf(reembolsosFora.n)} · descontados só em Caixa`} />
          : <Mini icone={<RotateCcw className="h-4 w-4" />} titulo="Reembolsos" valor={m(r.reembolsosValor)} sub={`${nf(r.reembolsosN)} · ${pct(r.pctReembolso)} do faturado`} />}
      </div>

      {/* Mais números (os que não cabem no desenho principal) */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Mini icone={<CircleDollarSign className="h-4 w-4" />} titulo="Faturamento bruto" valor={m(r.bruto)} v={variacao(r.bruto, ra.bruto)} />
        <Mini icone={<Percent className="h-4 w-4" />} titulo="Margem" valor={pct(r.margem)} v={variacao(r.margem, ra.margem)} negativo={r.margem !== null && r.margem < 0} />
        <Mini icone={<Info className="h-4 w-4" />} titulo="Pendentes aguardando" valor={nf(r.pendentes)} sub={r.pendentesVencidas ? `${r.pendentesVencidas} vencidas (+24 h)` : "Pix/boleto/cartão < 24 h"} />
        <Mini icone={<Waypoints className="h-4 w-4" />} titulo="Fechadas fora do anúncio" valor={nf(herdadas)} sub="link sem UTM (ex.: WhatsApp)" />
        <Mini icone={<ShoppingCart className="h-4 w-4" />} titulo="Abandonos de checkout" valor={nf(r.abandonos)} v={variacao(r.abandonos, ra.abandonos)} menorMelhor />
        <Mini icone={<MousePointerClick className="h-4 w-4" />} titulo="Custo por visita" valor={m(dividir(r.gasto, funil.visitas))} v={variacao(dividir(r.gasto, funil.visitas), dividir(ra.gasto, funilAnterior.visitas))} menorMelhor />
        <Mini icone={<Target className="h-4 w-4" />} titulo="Custo por checkout" valor={m(dividir(r.gasto, funil.cliquesOferta))} v={variacao(dividir(r.gasto, funil.cliquesOferta), dividir(ra.gasto, funilAnterior.cliquesOferta))} menorMelhor />
      </div>
    </div>
  );
}
