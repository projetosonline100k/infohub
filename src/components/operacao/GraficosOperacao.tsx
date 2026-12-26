import { Area, AreaChart, Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { brl, nf } from "@/components/trafego/formato";
import { rankingProjetos, type BarraProjeto, type PontoOperacao } from "@/lib/operacao/graficos";

/** Visual da Operação low ticket (26/12/2026, referência do Davi): cards com mini-gráfico e variação, faturamento por produto,
 *  ranking e evolução do ROAS. Usa só os tokens do tema, então vale nos temas claro e escuro. */

export interface ProjetoCor { id: string; nome: string; cor: string }
const EIXO = { fontSize: 11, fill: "hsl(var(--muted-foreground))" } as const;
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const compacto = (v: number) => (Math.abs(v) >= 1000 ? `${nf(v / 1000, 1)}k` : nf(v, 0));

/** Card de métrica com o mini-gráfico do período e a variação contra o período anterior. */
export function CardMetrica({ rotulo, valor, delta, subirEhBom = true, serie, cor, dica }: {
  rotulo: string; valor: string; delta?: number | null; subirEhBom?: boolean; serie?: (number | null)[]; cor: string; dica?: string;
}) {
  const bom = delta == null ? null : subirEhBom ? delta >= 0 : delta <= 0;
  const pontos = (serie ?? []).map((v, i) => ({ i, v }));
  const temSerie = pontos.some((p) => p.v !== null && p.v !== 0);
  return (
    <div className="flex min-h-[128px] flex-col justify-between gap-1 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium uppercase leading-tight tracking-wide text-muted-foreground">{rotulo}</p>
        {delta != null && Number.isFinite(delta) && (
          <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums", bom ? "bg-status-success/15 text-status-success" : "bg-status-danger/15 text-status-danger")}>
            {delta >= 0 ? "+" : "−"}{nf(Math.abs(delta) * 100, 0)}%
          </span>
        )}
      </div>
      <div>
        <p className="whitespace-nowrap text-xl font-bold leading-tight tabular-nums text-foreground">{valor}</p>
        {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
      </div>
      {temSerie && (
        <div className="h-8 w-full" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={pontos} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs><linearGradient id={`g-${rotulo}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={cor} stopOpacity={0.35} /><stop offset="100%" stopColor={cor} stopOpacity={0} /></linearGradient></defs>
              <Area type="monotone" dataKey="v" stroke={cor} strokeWidth={1.75} fill={`url(#g-${rotulo})`} dot={false} isAnimationActive={false} connectNulls />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

const Cartao = ({ titulo, sub, children, className }: { titulo: string; sub?: string; children: React.ReactNode; className?: string }) => (
  <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
    <div className="mb-3"><h3 className="text-sm font-semibold">{titulo}</h3>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>
    {children}
  </div>
);
const Vazio = ({ texto }: { texto: string }) => <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">{texto}</div>;

interface TipProps { active?: boolean; label?: string; payload?: { payload: PontoOperacao }[] }
/** Tooltip do faturamento: quem vendeu no dia (cada produto com a sua cor), o total e o gasto. */
function DicaFaturamento({ projetos }: { projetos: ProjetoCor[] }) {
  const Tip = ({ active, payload }: TipProps) => {
    const d = payload?.[0]?.payload;
    if (!active || !d) return null;
    const quem = projetos.filter((p) => (d.porProjeto[p.id] ?? 0) > 0);
    return (
      <div className="min-w-[180px] rounded-lg border border-border bg-popover p-3 text-xs shadow-md">
        <p className="mb-1.5 font-semibold">{diaCurto(d.dia)}</p>
        {quem.length === 0 ? <p className="text-muted-foreground">Sem vendas</p> : quem.map((p) => (
          <p key={p.id} className="flex items-center justify-between gap-4"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: p.cor }} />{p.nome}</span><b className="tabular-nums">{brl(d.porProjeto[p.id])}</b></p>
        ))}
        <p className="mt-1.5 flex justify-between border-t border-border pt-1.5"><span className="text-muted-foreground">Total · {d.vendas} {d.vendas === 1 ? "venda" : "vendas"}</span><b className="tabular-nums">{brl(d.faturamento)}</b></p>
        <p className="flex justify-between"><span className="text-muted-foreground">Gasto</span><b className="tabular-nums">{d.gasto === null ? "—" : brl(d.gasto)}</b></p>
      </div>
    );
  };
  return Tip;
}

export function GraficoFaturamento({ serie, projetos }: { serie: PontoOperacao[]; projetos: ProjetoCor[] }) {
  const algo = serie.some((p) => p.faturamento > 0 || (p.gasto ?? 0) > 0);
  const Tip = DicaFaturamento({ projetos });
  return (
    <Cartao titulo="Faturamento por produto vs Gasto" sub="Cada cor é um produto; a linha é o gasto em anúncios do dia." className="lg:col-span-2">
      {!algo ? <Vazio texto="Sem vendas nem gasto neste período" /> : (
        <>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={serie} margin={{ top: 6, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis dataKey="dia" tickFormatter={diaCurto} tick={EIXO} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                <YAxis tickFormatter={compacto} tick={EIXO} tickLine={false} axisLine={false} width={46} />
                <Tooltip content={<Tip />} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />
                {projetos.map((p) => <Bar key={p.id} dataKey={`porProjeto.${p.id}`} stackId="f" fill={p.cor} radius={0} maxBarSize={34} isAnimationActive={false} />)}
                <Line type="monotone" dataKey="gasto" stroke="hsl(var(--status-danger))" strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {projetos.map((p) => <span key={p.id} className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: p.cor }} />{p.nome}</span>)}
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 rounded" style={{ background: "hsl(var(--status-danger))" }} />Gasto</span>
          </div>
        </>
      )}
    </Cartao>
  );
}

export function RankingProdutos({ itens, cores }: { itens: BarraProjeto[]; cores: Record<string, string> }) {
  const l = rankingProjetos(itens);
  const max = Math.max(...l.map((x) => x.faturamento), 0);
  return (
    <Cartao titulo="Principais produtos" sub="Faturamento do período">
      {l.length === 0 ? <Vazio texto="Nenhum produto marcado" /> : (
        <ul className="space-y-3">
          {l.map((x) => (
            <li key={x.id}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm"><span className="truncate font-medium">{x.nome}</span><span className="shrink-0 tabular-nums"><b>{brl(x.faturamento)}</b> <span className="text-xs text-muted-foreground">· {x.vendas} {x.vendas === 1 ? "venda" : "vendas"}</span></span></div>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full transition-all" style={{ width: `${max > 0 ? Math.max(x.faturamento > 0 ? 3 : 0, (x.faturamento / max) * 100) : 0}%`, background: cores[x.id] }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

export function EvolucaoRoas({ serie }: { serie: PontoOperacao[] }) {
  const tem = serie.some((p) => p.roas !== null);
  return (
    <Cartao titulo="Evolução do ROAS" sub="Receita líquida ÷ gasto de cada dia. Acima de 1x a venda paga o anúncio; dia sem gasto fica sem ponto.">
      {!tem ? <Vazio texto="Sem gasto da Meta neste período" /> : (
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={serie} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
              <XAxis dataKey="dia" tickFormatter={diaCurto} tick={EIXO} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
              <YAxis tickFormatter={(v: number) => `${nf(v, 1)}x`} tick={EIXO} tickLine={false} axisLine={false} width={44} />
              <ReferenceLine y={1} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" label={{ value: "Equilíbrio 1x", position: "insideTopRight", fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
              <Tooltip formatter={(v: number) => [`${nf(v, 2)}x`, "ROAS"]} labelFormatter={diaCurto} contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
              <Line type="monotone" dataKey="roas" stroke="#06b6d4" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Cartao>
  );
}

/** Filtro no topo: marca/desmarca o produto que aparece nos números, nos gráficos e na tabela. */
export function FiltroProjetos({ projetos, ocultos, aoAlternar, aoTodos, aoNenhum }: {
  projetos: ProjetoCor[]; ocultos: ReadonlySet<string>; aoAlternar: (id: string) => void; aoTodos: () => void; aoNenhum: () => void;
}) {
  const marcados = projetos.filter((p) => !ocultos.has(p.id)).length;
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Produtos que aparecem">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Produtos</span>
      {projetos.map((p) => {
        const on = !ocultos.has(p.id);
        return (
          <button key={p.id} type="button" aria-pressed={on} onClick={() => aoAlternar(p.id)}
            className={cn("flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition-colors", on ? "text-foreground" : "border-border text-muted-foreground line-through opacity-60 hover:opacity-100")}
            style={on ? { borderColor: p.cor, background: `${p.cor}1a` } : undefined}>
            <i className="h-2.5 w-2.5 rounded-full border" style={{ borderColor: p.cor, background: on ? p.cor : "transparent" }} />{p.nome}
          </button>
        );
      })}
      <span className="mx-1 h-4 w-px bg-border" />
      <button type="button" onClick={aoTodos} disabled={marcados === projetos.length} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40 disabled:no-underline">Todos</button>
      <button type="button" onClick={aoNenhum} disabled={marcados === 0} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40 disabled:no-underline">Nenhum</button>
    </div>
  );
}
