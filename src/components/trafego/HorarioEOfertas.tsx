// Aba Resultados (09/12/2026): horário das vendas (barras por hora de Brasília) e fluxo de ofertas
// (compraram o principal → order bump → upsell). As contas ficam em src/lib/trafego/painel.ts.
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Clock, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { BUMP_MAX_MIN, type EtapaOferta, type FluxoOfertas } from "@/lib/trafego/painel";
import { brl, nf, painel, pct } from "./formato";

interface Props { horas: { hora: number; vendas: number; faturamento: number }[]; fluxo: FluxoOfertas; moeda: string }

export function HorarioEOfertas({ horas, fluxo, moeda }: Props) {
  const m = (v: number | null) => brl(v, moeda);
  const total = horas.reduce((a, h) => a + h.vendas, 0);
  const max = Math.max(0, ...horas.map((h) => h.vendas));
  const melhores = horas.filter((h) => h.vendas === max && max > 0).map((h) => `${String(h.hora).padStart(2, "0")}h`);
  // faixas do dia, para leitura rápida
  const faixas = [["Madrugada", 0, 6], ["Manhã", 6, 12], ["Tarde", 12, 18], ["Noite", 18, 24]] as const;
  const base = fluxo.principal.compras;
  const etapas: { r: string; e: EtapaOferta; sub: string; cor: string }[] = [
    { r: "Compraram o principal", e: fluxo.principal, sub: "compra de entrada", cor: "from-sky-400 to-blue-600" },
    { r: "Order bump", e: fluxo.bump, sub: `outro produto junto, até ${BUMP_MAX_MIN} min depois`, cor: "from-violet-400 to-fuchsia-600" },
    { r: "Upsell", e: fluxo.upsell, sub: "outro produto depois, no mesmo dia", cor: "from-emerald-400 to-emerald-600" },
  ];

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className={`${painel} space-y-3 p-4`}>
        <div className="flex flex-wrap items-baseline gap-x-3"><h3 className="flex items-center gap-2 text-sm font-bold"><Clock className="h-4 w-4 text-sky-300" />Horário das vendas</h3>
          <p className="text-xs text-white/45">{total ? `${nf(total)} venda${total === 1 ? "" : "s"} · pico ${melhores.join(", ")}` : "Sem vendas no período"} · horário de Brasília</p></div>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={horas.map((h) => ({ ...h, rotulo: `${h.hora}h` }))} margin={{ left: -20, right: 4, top: 4 }}>
              <XAxis dataKey="rotulo" interval={1} tick={{ fill: "rgba(255,255,255,.5)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: "rgba(255,255,255,.4)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "rgba(255,255,255,.05)" }} contentStyle={{ background: "#0c1320", border: "1px solid rgba(255,255,255,.15)", borderRadius: 12, fontSize: 12 }} labelStyle={{ color: "#fff" }}
                formatter={(v: number, n: string) => (n === "vendas" ? [nf(v), "Vendas"] : [m(v), "Faturamento"])} />
              <Bar dataKey="vendas" radius={[4, 4, 0, 0]}>{horas.map((h) => <Cell key={h.hora} fill={h.vendas === max && max > 0 ? "#34d399" : "#38bdf8"} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {faixas.map(([r, a, b]) => { const n = horas.slice(a, b).reduce((s, h) => s + h.vendas, 0); return (
            <div key={r} className="rounded-xl bg-white/[0.04] p-2 text-center"><p className="text-[11px] text-white/50">{r} <span className="text-white/30">{a}h–{b}h</span></p><p className="text-lg font-bold tabular-nums">{nf(n)}</p><p className="text-[11px] text-white/40">{pct(total ? n / total : null)}</p></div>); })}
        </div>
      </section>

      <section className={`${painel} space-y-3 p-4`}>
        <div className="flex flex-wrap items-baseline gap-x-3"><h3 className="flex items-center gap-2 text-sm font-bold"><Layers className="h-4 w-4 text-sky-300" />Fluxo de ofertas</h3>
          <p className="text-xs text-white/45">Mesmo comprador comprando outro produto</p></div>
        <div className="space-y-2.5">
          {etapas.map((x, i) => {
            const taxa = i === 0 ? null : base ? x.e.compras / base : null;
            return (
              <div key={x.r} className="space-y-1">
                <div className="flex items-center gap-3">
                  <div className="h-11 rounded-xl bg-white/[0.04]" style={{ width: "100%" }}>
                    <div className={cn("flex h-full items-center rounded-xl bg-gradient-to-r px-3 text-sm font-extrabold", x.cor)} style={{ width: `${Math.max(8, base ? (x.e.compras / base) * 100 : 0)}%` }}>{nf(x.e.compras)}</div>
                  </div>
                  <div className="w-44 shrink-0 text-right">
                    <p className="text-sm font-semibold">{x.r}{taxa !== null && <span className={cn("ml-1.5 text-xs", taxa > 0 ? "text-emerald-300" : "text-white/40")}>{pct(taxa)}</span>}</p>
                    <p className="text-[11px] text-white/45">{m(x.e.faturamento)} · {x.sub}</p>
                  </div>
                </div>
                {i > 0 && x.e.produtos.length > 0 && <p className="pl-1 text-[11px] text-white/50">{x.e.produtos.map((p) => `${p.nome} (${p.compras})`).join(" · ")}</p>}
              </div>);
          })}
        </div>
        <p className="text-[11px] text-white/40">
          {fluxo.bump.compras === 0 && fluxo.upsell.compras === 0 ? "Ninguém comprou um segundo produto neste período. " : ""}
          Taxa = quantos dos compradores do principal levaram também. Faturamento extra das ofertas: <b className="text-white/70">{m(fluxo.bump.faturamento + fluxo.upsell.faturamento)}</b>.
        </p>
      </section>
    </div>
  );
}
