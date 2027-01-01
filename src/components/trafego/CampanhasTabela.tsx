// Aba Campanhas do Tráfego no estilo UTMify (06/12/2026): filtros, cartões do topo, abas Campanhas / Conjuntos / Anúncios
// em tabela plana, seleção que filtra o nível de baixo, liga/pausa e verba no próprio quadro.
import { Fragment, useCallback, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownUp, Eye, EyeOff, Settings2, BarChart3, Database, FolderPlus, LayoutGrid, Pencil, Search, ShoppingCart, Smartphone, Target, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { type DiaHistorico, type LinhaTrafego, type Nivel, type Tabela } from "@/lib/trafego/atribuicao";
import { METRICA, METRICAS, colunasValidas, incluirNova, somarBase, type GrupoMetrica, type Metrica } from "@/lib/trafego/metricas";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { brl, nf } from "./formato";

type FiltroStatus = "todos" | "ativos" | "pausados";
interface Props {
  tabela: Tabela; moeda: string; miniaturas: Record<string, string | null>;
  statusDe: (l: LinhaTrafego) => string | null | undefined;
  mudarStatus: (l: LinhaTrafego, ligar: boolean) => Promise<void>;
  mudarVerba: (l: LinhaTrafego, valor: string) => Promise<boolean>;
  produtos: string[]; produto: string; setProduto: (p: string) => void;
  sincronizadaEm: string | null | undefined;
  /** "nivel:ref" → últimos 7 dias (vendas, faturamento, gasto). */
  historico: Map<string, DiaHistorico[]>;
  /** "nivel:ref" → vendas do período (mais nova primeiro), para o selo "+1". */
  vendasDaLinha: Map<string, VendaNova[]>;
  /** "nivel:ref" → mudanças feitas (liga/pausa/verba), mais nova primeiro. */
  mudancas: Map<string, Mudanca[]>;
  /** "nivel:ref" → 21 dias até hoje (dia a dia), base do ROAS/ROI antes e depois da última mudança de verba. */
  historicoLongo: Map<string, DiaHistorico[]>;
  /** Há quantos dias roda e quando a próxima automação entra (null = nada a mostrar). */
  automacaoDe?: (l: LinhaTrafego) => { rodando: string | null; proxima: string | null; detalhe: string | null; tom: "ok" | "espera" | "neutro" } | null;
  /** Mapa de cópias da linha (null = essa linha não tem conjunto duplicado). */
  copiasDe?: (l: LinhaTrafego) => ReactNode;
  /** Mapa dos conjuntos que estão na tela (aba Conjuntos). */
  mapaConjuntos?: (refs: string[]) => ReactNode;
}
/** Números da linha no instante em que a verba foi mudada (período que estava na tela). */
export interface FotoVerba { gasto: number | null; faturamento: number | null; liquido: number | null; vendas: number | null; de: string; ate: string; dados_em: string }
export interface Mudanca { quando: string; acao: string; texto: string; verba?: { de: number | null; para: number; foto?: FotoVerba } }

/** ROAS e ROI (mesma conta da tabela: líquido ÷ gasto; (líquido − gasto) ÷ gasto) de um grupo de dias. */
function leitura(dias: DiaHistorico[]) {
  const t = dias.reduce((a, d) => ({ gasto: a.gasto + d.gasto, liquido: a.liquido + d.liquido, vendas: a.vendas + d.vendas }), { gasto: 0, liquido: 0, vendas: 0 });
  return { ...t, lucro: t.liquido - t.gasto, n: dias.length, roas: t.gasto > 0 ? t.liquido / t.gasto : null, roi: t.gasto > 0 ? (t.liquido - t.gasto) / t.gasto : null };
}
/** Antes = até 7 dias COMPLETOS antes do dia da mudança com gasto; depois = dias completos depois dela. O dia da mudança fica de fora (metade rodou com cada verba). */
function antesDepoisVerba(dias: DiaHistorico[] | undefined, quando: string, hoje: string) {
  const dia = diaBr(quando);
  const lista = dias ?? [];
  const antes = leitura(lista.filter((d) => d.dia < dia && d.gasto > 0).slice(-7));
  const depois = leitura(lista.filter((d) => d.dia > dia && d.dia < hoje && d.gasto > 0));
  return { dia, antes, depois, diaCompleto: dia < hoje };
}
/** Lucro, ROAS e ROI a partir da foto guardada (mesma conta da tabela). */
function fotoDe(f: FotoVerba | undefined) {
  if (!f) return null;
  const gasto = f.gasto ?? 0, liquido = f.liquido ?? 0;
  return { ...f, lucro: liquido - gasto, roas: gasto > 0 ? liquido / gasto : null, roi: gasto > 0 ? (liquido - gasto) / gasto : null };
}
const xr = (v: number | null) => (v == null ? "—" : `${v.toFixed(2).replace(".", ",")}x`);
const pr = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const diaBr = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);
const COR_ACAO: Record<string, string> = { ligar: "bg-emerald-400", pausar: "bg-rose-400", verba: "bg-amber-300" };
export interface VendaNova { id: string; quando: string; comprador: string | null; valor: number; produto: string | null; metodo: string | null; anuncio: string | null; herdada: boolean }

const CHAVE_VISTAS = "trafego:vendas-vistas", CHAVE_DESDE = "trafego:vendas-novas-desde";
/** Vendas já vistas (passou o mouse no "+1"). Só conta como nova a venda que chegou depois da 1ª vez que esta tela abriu com o selo. */
function useVendasVistas() {
  const [desde] = useState(() => { let d = localStorage.getItem(CHAVE_DESDE); if (!d) { d = new Date().toISOString(); localStorage.setItem(CHAVE_DESDE, d); } return d; });
  const [vistas, setVistas] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(CHAVE_VISTAS) ?? "[]") as string[]); } catch { return new Set(); } });
  const marcar = useCallback((novas: string[]) => setVistas((v) => {
    const n = new Set(v); for (const id of novas) n.add(id);
    localStorage.setItem(CHAVE_VISTAS, JSON.stringify([...n].slice(-3000))); return n;
  }), []);
  const ehNova = useCallback((v: VendaNova) => Date.parse(v.quando) > Date.parse(desde) && !vistas.has(v.id), [desde, vistas]);
  return { ehNova, marcar };
}

/** Selo verde "+N" ao lado das vendas; passando o mouse mostra de onde veio cada uma; ao tirar o mouse, some. */
function SeloNovas({ novas, m, marcar }: { novas: VendaNova[]; m: (v: number | null) => string; marcar: (ids: string[]) => void }) {
  if (!novas.length) return null;
  return (
    <HoverCard openDelay={80} closeDelay={150} onOpenChange={(aberto) => { if (!aberto) marcar(novas.map((v) => v.id)); }}>
      <HoverCardTrigger asChild>
        <span className="ml-2 inline-flex animate-pulse cursor-default items-center rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-extrabold text-black">+{novas.length}</span>
      </HoverCardTrigger>
      <HoverCardContent side="left" align="center" className="w-[380px] border-white/15 bg-[#0c1320] p-3 text-white">
        <p className="mb-2 text-xs font-semibold text-white/70">{novas.length === 1 ? "Venda nova" : `${novas.length} vendas novas`}</p>
        <div className="max-h-[320px] space-y-2 overflow-y-auto">
          {novas.map((v) => (
            <div key={v.id} className="rounded-lg bg-white/[0.04] p-2.5 text-left text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-300">{m(v.valor)}</span>
                <span className="text-white/60">{new Date(v.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              <p className="mt-1 text-sm font-medium">{v.comprador || "Comprador sem nome"}</p>
              <p className="text-white/55">{[v.produto, v.metodo].filter(Boolean).join(" · ")}</p>
              {v.anuncio && <p className="mt-1 truncate text-white/70" title={v.anuncio}>Anúncio: <b>{v.anuncio}</b></p>}
              {v.herdada && <p className="mt-1 text-amber-200/80">Fechou fora do anúncio (link sem UTM); origem herdada do comprador</p>}
            </div>))}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}


const hojeBr = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
/** Linha miúda sob a verba: "↑ de R$ 10 · antes ROAS 1,98x · ROI 98%" da última mudança de verba (até 14 dias atrás). */
function ResumoVerba({ mud, dias, m, largo }: { mud: Mudanca | undefined; dias: DiaHistorico[] | undefined; m: (v: number | null) => string; largo?: boolean }) {
  if (!mud?.verba || Date.now() - Date.parse(mud.quando) > 14 * 86_400_000) return null;
  const { antes, depois } = antesDepoisVerba(dias, mud.quando, hojeBr());
  const foto = fotoDe(mud.verba.foto);
  const subiu = mud.verba.de != null ? mud.verba.para > mud.verba.de : null;
  const quando = new Date(mud.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <span className={cn("mt-1 block text-[11px] leading-tight text-amber-200/90", largo ? "text-left" : "max-w-[190px] text-right")} title={`Verba ${mud.verba.de != null ? m(mud.verba.de) : "?"} → ${m(mud.verba.para)} em ${quando}. Antes = até 7 dias completos antes da mudança; o dia da mudança fica de fora.`}>
      {subiu == null ? "Verba mudou" : subiu ? "↑ subiu" : "↓ baixou"}{mud.verba.de != null ? ` de ${m(mud.verba.de)}` : ""} · {quando}
      {foto && <span className="block text-white/75" title={`Números do período ${foto.de === foto.ate ? foto.de : `${foto.de} a ${foto.ate}`} no momento da mudança${foto.dados_em ? `, com dados da Meta de ${new Date(foto.dados_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}` : ""}.`}>
        nessa hora: lucro {m(foto.lucro)} · ROAS {xr(foto.roas)} · ROI {pr(foto.roi)}
        <span className="block text-white/45">{foto.vendas ?? 0} {foto.vendas === 1 ? "venda" : "vendas"} · gasto {m(foto.gasto)}{foto.dados_em ? ` · dados das ${new Date(foto.dados_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}` : ""}</span></span>}
      {(!foto || antes.n > 0) && <span className="block text-white/55">{foto ? "7 dias antes" : "antes"}: {antes.n > 0 ? `lucro ${m(antes.lucro)} · ` : ""}ROAS {xr(antes.roas)} · ROI {pr(antes.roi)}</span>}
      {!foto && <span className="block text-white/40">sem o lucro da hora: a verba foi mudada antes deste registro existir (as próximas mudanças guardam)</span>}
      {depois.n > 0 && <span className="block text-white/80">depois: lucro {m(depois.lucro)} · ROAS {xr(depois.roas)} · ROI {pr(depois.roi)}</span>}
    </span>
  );
}

const GRUPOS: GrupoMetrica[] = ["Resultado", "Anúncio (Meta)", "Funil do quiz"];
/** Engrenagem: marcar/desmarcar métricas e mudar a ordem das colunas (fica salvo neste computador). */
function SeletorColunas({ colunas, setColunas }: { colunas: string[]; setColunas: (c: string[]) => void }) {
  const alternar = (id: string) => setColunas(colunas.includes(id) ? colunas.filter((x) => x !== id) : [...colunas, id]);
  const mover = (id: string, d: -1 | 1) => { const i = colunas.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= colunas.length) return; const n = [...colunas]; [n[i], n[j]] = [n[j], n[i]]; setColunas(n); };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm text-white/80 hover:bg-white/10"><Settings2 className="h-4 w-4" />Métricas</button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[560px] border-white/15 bg-[#0c1320] p-4 text-white">
        <div className="grid grid-cols-[1fr_200px] gap-4">
          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {GRUPOS.map((g) => (
              <div key={g} className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wide text-white/40">{g}</p>
                {METRICAS.filter((x) => x.grupo === g).map((x) => (
                  <label key={x.id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1 hover:bg-white/5">
                    <input type="checkbox" checked={colunas.includes(x.id)} onChange={() => alternar(x.id)} className="mt-0.5 h-4 w-4 accent-sky-500" />
                    <span className="text-sm leading-tight">{x.rotulo}<span className="block text-[11px] text-white/40">{x.ajuda}</span></span>
                  </label>))}
              </div>))}
          </div>
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-white/40">Ordem na tabela</p>
            <div className="max-h-[380px] space-y-1 overflow-y-auto">
              {colunas.map((id, i) => (
                <div key={id} className="flex items-center gap-1 rounded-lg bg-white/[0.04] px-2 py-1 text-sm">
                  <span className="flex-1 truncate">{METRICA[id].rotulo}</span>
                  <button type="button" disabled={i === 0} onClick={() => mover(id, -1)} className="px-1 text-white/60 hover:text-white disabled:opacity-20" aria-label="Subir">↑</button>
                  <button type="button" disabled={i === colunas.length - 1} onClick={() => mover(id, 1)} className="px-1 text-white/60 hover:text-white disabled:opacity-20" aria-label="Descer">↓</button>
                </div>))}
            </div>
            <button type="button" onClick={() => setColunas([])} className="pt-1 text-xs text-sky-300 underline">Voltar ao padrão</button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** Cartão dos últimos 7 dias, enfileirados (passar o mouse no nome). */
/** Métricas dia a dia (e no total) do cartão dos 7 dias: o que a tabela principal mostra, mas por dia, para ver o efeito de cada mudança. */
type BaseDia = { vendas: number; liquido: number; gasto: number; impressoes: number; cliques: number };
function TabelaMetricasDia({ dias, tot, m }: { dias: DiaHistorico[]; tot: BaseDia; m: (v: number | null) => string }) {
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  const LINHAS: { r: string; f: (d: BaseDia) => number | null; txt: (v: number) => string; cor?: (v: number) => string }[] = [
    { r: "CPA", f: (d) => div(d.gasto, d.vendas), txt: (v) => m(v) },
    { r: "CPC", f: (d) => div(d.gasto, d.cliques), txt: (v) => m(v) },
    { r: "CPM", f: (d) => (d.impressoes > 0 ? (d.gasto / d.impressoes) * 1000 : null), txt: (v) => m(v) },
    { r: "CTR", f: (d) => div(d.cliques, d.impressoes), txt: (v) => `${nf(v * 100, 2)}%` },
    { r: "ROAS", f: (d) => div(d.liquido, d.gasto), txt: (v) => xr(v), cor: (v) => (v >= 1 ? "text-emerald-300" : "text-rose-300") },
    { r: "ROI", f: (d) => (d.gasto > 0 ? (d.liquido - d.gasto) / d.gasto : null), txt: (v) => pr(v), cor: (v) => (v >= 0 ? "text-emerald-300" : "text-rose-300") },
  ];
  const cabeca = "px-1.5 py-1 text-right text-[10px] font-semibold uppercase text-white/45";
  return (
    <div className="overflow-x-auto rounded-lg bg-white/[0.04] p-2">
      <table className="w-full min-w-[520px] text-xs tabular-nums">
        <thead><tr><th className={cn(cabeca, "text-left")}>Métrica</th>{dias.map((d) => <th key={d.dia} className={cabeca}>{SEMANA[new Date(`${d.dia}T12:00:00Z`).getUTCDay()]} {d.dia.slice(8)}</th>)}<th className={cn(cabeca, "text-white/70")}>7 dias</th></tr></thead>
        <tbody>
          {LINHAS.map((l) => (
            <tr key={l.r} className="border-t border-white/5">
              <td className="px-1.5 py-1 font-semibold text-white/70">{l.r}</td>
              {dias.map((d) => { const v = d.gasto > 0 || l.r === "CPA" ? l.f(d) : null; return <td key={d.dia} className={cn("px-1.5 py-1 text-right", v == null ? "text-white/25" : l.cor ? l.cor(v) : "text-white/85")}>{v == null ? "—" : l.txt(v)}</td>; })}
              {(() => { const v = l.f(tot); return <td className={cn("px-1.5 py-1 text-right font-bold", v == null ? "text-white/25" : l.cor ? l.cor(v) : "text-white")}>{v == null ? "—" : l.txt(v)}</td>; })()}
            </tr>))}
        </tbody>
      </table>
    </div>
  );
}

export function Ultimos7({ nome, dias, longo, m, mudancas = [] }: { nome: string; dias: DiaHistorico[] | undefined; longo?: DiaHistorico[]; m: (v: number | null) => string; mudancas?: Mudanca[] }) {
  const diasComMudanca = new Set(mudancas.map((x) => diaBr(x.quando)));
  const lista = dias ?? [];
  const tot = lista.reduce((a, d) => ({ vendas: a.vendas + d.vendas, faturamento: a.faturamento + d.faturamento, liquido: a.liquido + d.liquido, gasto: a.gasto + d.gasto, impressoes: a.impressoes + (d.impressoes ?? 0), cliques: a.cliques + (d.cliques ?? 0) }), { vendas: 0, faturamento: 0, liquido: 0, gasto: 0, impressoes: 0, cliques: 0 });
  const maxV = Math.max(1, ...lista.map((d) => d.vendas));
  return (
    <div className="space-y-3">
      <p className="line-clamp-2 text-xs font-semibold text-white/80">{nome} · últimos 7 dias</p>
      <div className="grid grid-cols-7 gap-1.5">
        {lista.map((d) => {
          const lucro = d.liquido - d.gasto;
          const sem = SEMANA[new Date(`${d.dia}T12:00:00Z`).getUTCDay()];
          return (
            <div key={d.dia} className="flex flex-col items-center gap-1 rounded-lg bg-white/[0.04] px-1 py-2 text-center">
              <span className="text-[10px] uppercase text-white/45">{sem}</span>
              <span className={cn("rounded px-1 text-[10px]", diasComMudanca.has(d.dia) ? "bg-amber-300/20 font-bold text-amber-200" : "text-white/45")} title={diasComMudanca.has(d.dia) ? "Teve mudança neste dia" : undefined}>{d.dia.slice(8)}/{d.dia.slice(5, 7)}</span>
              <div className="flex h-10 w-full items-end justify-center"><div className={cn("w-4 rounded-t", d.vendas > 0 ? "bg-emerald-400" : "bg-white/10")} style={{ height: `${Math.max(8, (Math.max(0, d.vendas) / maxV) * 100)}%` }} /></div>
              <span className={cn("text-base font-bold tabular-nums", d.vendas > 0 ? "text-white" : "text-white/35")}>{d.vendas}</span>
              <span className="text-[10px] tabular-nums text-white/55">{d.gasto > 0 ? `gasto ${m(d.gasto).replace("R$", "").trim()}` : "sem gasto"}</span>
              <span className={cn("text-[10px] font-semibold tabular-nums", lucro < 0 ? "text-rose-300" : lucro > 0 ? "text-emerald-300" : "text-white/35")}>{lucro === 0 ? "—" : m(lucro).replace("R$", "").trim()}</span>
            </div>);
        })}
      </div>
      <p className="text-xs text-white/60">Total: <b className="text-white">{tot.vendas} venda{tot.vendas === 1 ? "" : "s"}</b> · {m(tot.faturamento)} · gasto {m(tot.gasto)} · <span className={tot.liquido - tot.gasto < 0 ? "text-rose-300" : "text-emerald-300"}>lucro {m(tot.liquido - tot.gasto)}</span></p>
      <TabelaMetricasDia dias={lista} tot={tot} m={m} />
      <div className="space-y-1.5 border-t border-white/10 pt-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wide text-white/45">Histórico de mudanças</p>
        {mudancas.length === 0 ? <p className="text-xs text-white/40">Nenhuma mudança feita pelo Hub nos últimos 60 dias.</p> : (
          <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
            {mudancas.slice(0, 20).map((x, i) => (
              <li key={i} className="flex items-center gap-2 text-xs">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", COR_ACAO[x.acao] ?? "bg-sky-400")} />
                <span className="w-24 shrink-0 tabular-nums text-white/50">{new Date(x.quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="text-white/85">{x.texto}
                  {x.verba && (() => { const r = antesDepoisVerba(longo, x.quando, hojeBr()); return (
                    <span className="block text-[11px] text-white/55">
                      {(() => { const f = fotoDe(x.verba?.foto); return f ? <span className="block text-white/80">nessa hora: lucro {m(f.lucro)} · ROAS {xr(f.roas)} · ROI {pr(f.roi)} ({f.vendas ?? 0} {f.vendas === 1 ? "venda" : "vendas"}, gasto {m(f.gasto)})</span> : null; })()}
                      antes: ROAS {xr(r.antes.roas)} · ROI {pr(r.antes.roi)} ({r.antes.n} {r.antes.n === 1 ? "dia" : "dias"}, {r.antes.vendas} {r.antes.vendas === 1 ? "venda" : "vendas"})
                      {r.depois.n > 0 ? <span className="text-white/85"> · depois: ROAS {xr(r.depois.roas)} · ROI {pr(r.depois.roi)} ({r.depois.n} {r.depois.n === 1 ? "dia" : "dias"})</span> : <span> · depois: aguardando o 1º dia completo</span>}
                    </span>); })()}
                </span>
              </li>))}
          </ul>)}
      </div>
    </div>
  );
}

const caixa = "rounded-2xl border border-white/10 bg-gradient-to-b from-[#101a2c] to-[#0b1220]";
const seletor = "w-full appearance-none rounded-xl border border-white/15 bg-[#0b1220] px-3 py-2.5 text-sm outline-none focus:border-sky-400/60";
const NIVEIS: { id: Nivel; r: string; plural: string; icone: ReactNode }[] = [
  { id: "campanha", r: "Campanhas", plural: "campanhas", icone: <FolderPlus className="h-5 w-5" /> },
  { id: "conjunto", r: "Conjuntos", plural: "conjuntos", icone: <LayoutGrid className="h-5 w-5" /> },
  { id: "anuncio", r: "Anúncios", plural: "anúncios", icone: <Smartphone className="h-5 w-5" /> },
];

function haQuanto(iso: string | null | undefined): string {
  if (!iso) return "Nunca atualizado";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 2) return "Atualizado agora mesmo";
  if (min < 60) return `Atualizado há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `Atualizado há ${h} h` : `Atualizado em ${new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
}

export function CampanhasTabela({ tabela, moeda, miniaturas, statusDe, mudarStatus, mudarVerba, produtos, produto, setProduto, sincronizadaEm, historico, historicoLongo, vendasDaLinha, mudancas, automacaoDe, copiasDe, mapaConjuntos }: Props) {
  const [verMapa, setVerMapa] = useState(false);   // o olho da aba Conjuntos: troca as linhas pelo mapa de cópias
  const [abertas, setAbertas] = useState<Set<string>>(new Set());   // campanhas com o mapa de cópias aberto
  const olho = (l: LinhaTrafego) => {
    if (!copiasDe?.(l)) return null;
    const aberta = abertas.has(l.ref);
    return <button type="button" aria-pressed={aberta} onClick={() => setAbertas((a) => { const n = new Set(a); if (!n.delete(l.ref)) n.add(l.ref); return n; })} className={cn("mt-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold", aberta ? "bg-sky-500 text-white" : "border border-white/15 text-white/70 hover:bg-white/10")}>{aberta ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}Cópias</button>;
  };
  const [nivel, setNivel] = useState<Nivel>("campanha");
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>("todos");
  const [ordem, setOrdem] = useState<{ campo: string; desc: boolean }>({ campo: "gasto", desc: true });
  const [colunas, setColunasEstado] = useState<string[]>(() => {
    let c: string[]; try { c = colunasValidas(JSON.parse(localStorage.getItem("trafego:colunas") ?? "null")); } catch { c = colunasValidas(null); }
    if (!localStorage.getItem("trafego:colunas-roi")) { localStorage.setItem("trafego:colunas-roi", "1"); c = incluirNova(c, "roi", "roas"); localStorage.setItem("trafego:colunas", JSON.stringify(c)); }
    return c;
  });
  const setColunas = (c: string[]) => { const v = colunasValidas(c); setColunasEstado(v); localStorage.setItem("trafego:colunas", JSON.stringify(v)); };
  const cols = colunas.map((id) => METRICA[id]);
  const { ehNova, marcar: marcarVistas } = useVendasVistas();
  const [selCamp, setSelCamp] = useState<Set<string>>(new Set());
  const [selConj, setSelConj] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<string | null>(null);
  const [verParados, setVerParados] = useState(false);
  const [valorVerba, setValorVerba] = useState("");
  const mobile = useIsMobile();
  const [detalhe7, setDetalhe7] = useState<string | null>(null);
  const m = (v: number | null) => brl(v, moeda);

  const nomeDe = useMemo(() => {
    const mapa: Record<string, string> = {};
    for (const l of tabela.linhas) mapa[`${l.nivel}:${l.ref}`] = l.nome;
    return mapa;
  }, [tabela]);
  const campDoConj = useMemo(() => Object.fromEntries(tabela.linhas.filter((l) => l.nivel === "conjunto").map((l) => [l.ref, l.pai ?? ""])), [tabela]);

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    let ls = tabela.linhas.filter((l) => l.nivel === nivel);
    if (nivel === "conjunto" && selCamp.size) ls = ls.filter((l) => selCamp.has(l.pai ?? ""));
    if (nivel === "anuncio") {
      if (selConj.size) ls = ls.filter((l) => selConj.has(l.pai ?? ""));
      else if (selCamp.size) ls = ls.filter((l) => selCamp.has(campDoConj[l.pai ?? ""] ?? ""));
    }
    if (termo) ls = ls.filter((l) => l.nome.toLowerCase().includes(termo));
    if (filtroStatus !== "todos") ls = ls.filter((l) => (statusDe(l) === "ACTIVE") === (filtroStatus === "ativos"));
    const parado = (l: LinhaTrafego) => statusDe(l) !== "ACTIVE" && l.gasto === 0 && l.vendas === 0 && l.leads === 0;
    const escondidos = verParados || termo ? 0 : ls.filter(parado).length;
    if (!verParados && !termo) ls = ls.filter((l) => !parado(l));
    const met = METRICA[ordem.campo];
    const ordenadas = [...ls].sort((a, b) => {
      if (!met) return ordem.desc ? b.nome.localeCompare(a.nome, "pt-BR") : a.nome.localeCompare(b.nome, "pt-BR");
      const x = met.valor(a), y = met.valor(b);
      if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1;
      return ordem.desc ? y - x : x - y;
    });
    return { ls: ordenadas, escondidos };
  }, [tabela, nivel, selCamp, selConj, campDoConj, busca, filtroStatus, ordem, statusDe, verParados]);
  const linhas = filtradas.ls;

  // Cartões e rodapé: soma do que está na tela (com filtro), como a UTMify.
  const total = useMemo(() => somarBase(linhas), [linhas]);
  const soma = useMemo(() => {
    let orcamento = 0, temOrcamento = false;
    for (const l of linhas) if (l.orcamento != null) { orcamento += l.orcamento; temOrcamento = true; }
    const lucro = total.liquido - total.gasto;
    return { gasto: total.gasto, vendas: total.vendas, faturamento: total.faturamento, lucro, cpa: total.vendas ? total.gasto / total.vendas : null, orcamento, temOrcamento };
  }, [linhas, total]);
  const semOrigem = tabela.extras.find((x) => x.chave === "sem_origem")?.vendas ?? 0;
  const naoIdent = (tabela.extras.find((x) => x.chave === "nao_identificada")?.vendas ?? 0) + (tabela.extras.find((x) => x.chave === "ambiguo")?.vendas ?? 0);
  const naoTrackeadas = semOrigem + naoIdent;

  const sel = nivel === "campanha" ? selCamp : nivel === "conjunto" ? selConj : null;
  const setSel = nivel === "campanha" ? setSelCamp : setSelConj;
  const marcar = (ref: string) => setSel((s) => { const n = new Set(s); if (n.has(ref)) n.delete(ref); else n.add(ref); return n; });
  const todosMarcados = !!sel && linhas.length > 0 && linhas.every((l) => sel.has(l.ref));
  const marcarTodos = () => setSel(todosMarcados ? new Set() : new Set(linhas.map((l) => l.ref)));
  const filtrosAtivos = nivel !== "campanha" && (selCamp.size > 0 || (nivel === "anuncio" && selConj.size > 0));

  const ordenarPor = (c: string) => setOrdem((o) => ({ campo: c, desc: o.campo === c ? !o.desc : c !== "nome" }));
  const th = (r: string, c?: string, esquerda?: boolean, ajuda?: string) => (
    <th className={cn("whitespace-nowrap px-3 py-3.5 text-xs font-bold uppercase tracking-wide text-white/85", esquerda ? "text-left" : "text-right", c && "cursor-pointer select-none hover:text-white")} onClick={c ? () => ordenarPor(c) : undefined} title={ajuda}>
      <span className="inline-flex items-center gap-1.5">{r}{c && <ArrowDownUp className={cn("h-3.5 w-3.5", ordem.campo === c ? "text-sky-300" : "text-white/40")} />}</span>
    </th>
  );
  const mapaLigado = nivel === "conjunto" && verMapa && !!mapaConjuntos;
  const olhoMapa = mapaConjuntos && (
    <button type="button" aria-pressed={verMapa} onClick={() => setVerMapa((v) => !v)} title="Organizar em mapa: originais e cópias" aria-label="Organizar em mapa" className={cn("inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold normal-case", verMapa ? "bg-sky-500 text-white" : "border border-white/20 text-white/75 hover:bg-white/10")}>{verMapa ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}Mapa</button>
  );
  const td = (v: string, cls?: string) => <td className={cn("px-3 py-3 text-right tabular-nums", cls)}>{v}</td>;
  const celula = (c: Metrica, v: number | null) => {
    if (v === null) return td(c.formato === "vezes" ? "—" : "N/A", "text-white/40");
    const txt = c.formato === "moeda" ? m(v) : c.formato === "pct" ? `${nf(v * 100, 1)}%` : c.formato === "vezes" ? `${nf(v, 2)}x` : nf(v);
    return td(txt, cn(c.cor === "lucro" && cn("font-semibold", v < 0 ? "text-rose-400" : v > 0 ? "text-emerald-300" : "text-white/60"), c.id === "roas" && "font-bold"));
  };
  const cartao = (icone: ReactNode, titulo: string, valor: string, ruim?: boolean, bom?: boolean) => (
    <div className={cn(caixa, "flex items-center gap-3 p-3.5", ruim && "border-rose-400/20 from-[#2a1420] to-[#160f1c]")}>
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", ruim ? "bg-rose-500/15 text-rose-300" : "bg-sky-500/15 text-sky-300")}>{icone}</span>
      <div className="min-w-0"><p className="text-sm text-white/75">{titulo}</p><p className={cn("whitespace-nowrap text-xl font-extrabold tabular-nums 2xl:text-2xl", ruim ? "text-rose-400" : bom ? "text-emerald-300" : "text-white")}>{valor}</p></div>
    </div>
  );

  const salvarVerba = async (l: LinhaTrafego) => { if (await mudarVerba(l, valorVerba)) setEditando(null); };

  return (
    <div className="space-y-4">
      {/* Barra de filtros */}
      <section className={cn(caixa, "space-y-3 p-3 sm:space-y-4 sm:p-4")}>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {naoTrackeadas > 0 && (
            <span className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-3.5 py-1.5 text-sm font-bold text-black" title={`${semOrigem} sem UTM e ${naoIdent} com UTM que não bate com nenhum anúncio (ou com nome repetido). Venda fechada por link do WhatsApp herda a origem do comprador e não entra aqui.`}>
              <AlertTriangle className="h-4 w-4" />{naoTrackeadas} {naoTrackeadas === 1 ? "venda não trackeada" : "vendas não trackeadas"}
            </span>)}
          <span className="ml-auto text-sm text-white/60">{haQuanto(sincronizadaEm)}</span>
          <SeletorColunas colunas={colunas} setColunas={setColunas} />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <label className="col-span-2 space-y-1.5 text-sm text-white/80 lg:col-span-1">Nome {nivel === "campanha" ? "da campanha" : nivel === "conjunto" ? "do conjunto" : "do anúncio"}
            <span className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar por nome" className={cn(seletor, "pl-9")} /></span>
          </label>
          <label className="space-y-1.5 text-sm text-white/80">Status
            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as FiltroStatus)} className={seletor}><option value="todos">Qualquer</option><option value="ativos">Ativos</option><option value="pausados">Pausados</option></select>
          </label>
          <label className="space-y-1.5 text-sm text-white/80">Produto
            <select value={produto} onChange={(e) => setProduto(e.target.value)} className={seletor}><option value="">Qualquer</option>{produtos.map((p) => <option key={p} value={p}>{p}</option>)}</select>
          </label>
        </div>
      </section>

      {/* Cartões */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cartao(<Database className="h-5 w-5" />, "Gasto", m(soma.gasto))}
        {cartao(<ShoppingCart className="h-5 w-5" />, "Vendas", nf(soma.vendas))}
        {cartao(<BarChart3 className="h-5 w-5" />, "Faturamento", m(soma.faturamento))}
        {cartao(<TrendingUp className="h-5 w-5" />, "Lucro", m(soma.lucro), soma.lucro < 0, soma.lucro > 0)}
        {cartao(<Target className="h-5 w-5" />, "CPA", m(soma.cpa))}
      </div>

      {/* Abas de nível */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
        {NIVEIS.map((n) => {
          const qtd = n.id === "conjunto" ? selCamp.size : n.id === "anuncio" ? selConj.size || selCamp.size : 0;
          return (
            <button key={n.id} type="button" onClick={() => setNivel(n.id)} className={cn("flex items-center justify-center gap-2 rounded-t-2xl border border-b-[3px] px-2 py-3 text-center text-sm font-semibold sm:justify-start sm:gap-3 sm:px-5 sm:text-left sm:text-base [&>svg]:hidden sm:[&>svg]:block", nivel === n.id ? "border-white/15 border-b-sky-400 bg-[#12203a] text-sky-300" : "border-white/10 border-b-transparent bg-[#0e1626] text-white/80 hover:bg-[#13203a]")}>
              {n.icone}{n.r}{n.id !== "campanha" && qtd > 0 && <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs text-sky-200"><span className="sm:hidden">{qtd}</span><span className="hidden sm:inline">{qtd} selecionad{qtd === 1 ? "o" : "os"}</span></span>}
            </button>);
        })}
      </div>
      {filtrosAtivos && <p className="-mt-2 text-xs text-white/50">Mostrando só o que pertence ao que você marcou. <button type="button" className="text-sky-300 underline" onClick={() => { setSelCamp(new Set()); setSelConj(new Set()); }}>Limpar seleção</button></p>}

      {/* Celular: um cartão por linha, com liga/pausa, números e verba com atalhos (+10%, +20%…) */}
      {mobile ? (
        <section className="space-y-3">
          {nivel === "conjunto" && olhoMapa}
          {mapaLigado && mapaConjuntos(linhas.map((l) => l.ref))}
          {linhas.length === 0 && <p className={cn(caixa, "p-8 text-center text-sm text-white/50")}>Nada aqui com esses filtros.</p>}
          {!mapaLigado && linhas.map((l) => {
            const ativo = statusDe(l) === "ACTIVE", chaveL = `${l.nivel}:${l.ref}`;
            const pai = nivel === "conjunto" ? nomeDe[`campanha:${l.pai}`] : nivel === "anuncio" ? nomeDe[`conjunto:${l.pai}`] : null;
            const mini = nivel === "anuncio" ? miniaturas[l.ref] : null;
            const roi = METRICA.roi.valor(l);
            const a = automacaoDe?.(l);
            const cor = (v: number | null) => (v == null ? "text-white/40" : v < 0 ? "text-rose-400" : v > 0 ? "text-emerald-300" : "text-white/70");
            const stat = (rot: ReactNode, valor: ReactNode, cls?: string) => (
              <div className="min-w-0 rounded-lg bg-white/[0.05] px-2 py-1.5"><p className="text-[10px] uppercase tracking-wide text-white/45">{rot}</p><p className={cn("truncate text-sm font-bold tabular-nums", cls)}>{valor}</p></div>);
            const novoValor = Number(valorVerba.replace(",", "."));
            return (
              <article key={l.chave} className={cn(caixa, "space-y-3 p-3.5", !ativo && "opacity-80")}>
                <div className="flex items-start gap-3">
                  <button type="button" role="switch" aria-checked={ativo} aria-label={ativo ? `Pausar ${l.nome}` : `Ligar ${l.nome}`} onClick={() => void mudarStatus(l, !ativo)} className={cn("relative mt-0.5 h-8 w-14 shrink-0 rounded-full transition", ativo ? "bg-sky-500" : "bg-white/20")}>
                    <span className={cn("absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all", ativo ? "left-7" : "left-1")} />
                  </button>
                  {mini && <img src={mini} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-3 break-words text-sm font-semibold leading-snug">{l.nome}</p>
                    {pai && <p className="truncate text-xs text-white/45">{pai}</p>}
                    {olho(l)}
                    {a && (a.rodando || a.proxima) && <p className="mt-0.5 text-xs text-white/55">{a.rodando}{a.rodando && a.proxima && " · "}{a.proxima && <span className={a.tom === "ok" ? "text-emerald-300" : a.tom === "espera" ? "text-amber-200" : ""}>🤖 {a.proxima}</span>}</p>}
                  </div>
                  {sel && <input type="checkbox" checked={sel.has(l.ref)} onChange={() => marcar(l.ref)} className="mt-1 h-5 w-5 shrink-0 accent-sky-500" aria-label={`Marcar ${l.nome}`} />}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {stat("Gasto", m(l.gasto))}
                  {stat("Vendas", <>{nf(l.vendas)}<SeloNovas novas={(vendasDaLinha.get(chaveL) ?? []).filter(ehNova)} m={m} marcar={marcarVistas} /></>)}
                  {stat("Lucro", m(l.lucro), cor(l.lucro))}
                  {stat("ROAS", l.roas == null ? "—" : `${nf(l.roas, 2)}x`, l.roas != null && l.roas >= 1 ? "text-emerald-300" : l.roas != null ? "text-rose-400" : "text-white/40")}
                  {stat("ROI", roi == null ? "—" : `${nf(roi * 100, 0)}%`, cor(roi))}
                  {stat("CPA", l.custoPorVenda == null ? "—" : m(l.custoPorVenda))}
                </div>
                {nivel !== "anuncio" && (
                  <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                    {l.orcamento == null ? <p className="text-sm text-white/45">Verba: N/A (fica no conjunto)</p>
                      : editando === l.chave ? (
                        <div className="space-y-2.5">
                          <p className="text-xs text-white/60">Verba diária de agora: <b className="text-white">{m(l.orcamento)}</b></p>
                          <div className="flex items-center gap-2"><span className="text-sm text-white/60">R$</span><input autoFocus inputMode="decimal" value={valorVerba} onChange={(e) => setValorVerba(e.target.value)} className="h-12 min-w-0 flex-1 rounded-xl border border-white/20 bg-black/40 px-3 text-right text-lg font-bold tabular-nums" /></div>
                          <div className="grid grid-cols-5 gap-1.5">
                            {[-0.2, 0.1, 0.2, 0.3, 0.5].map((pc) => (
                              <button key={pc} type="button" onClick={() => setValorVerba(String(Math.max(6, Math.round((l.orcamento ?? 0) * (1 + pc)))))} className={cn("rounded-lg py-2.5 text-xs font-bold", pc < 0 ? "bg-rose-500/20 text-rose-200" : "bg-emerald-500/20 text-emerald-200")}>{pc > 0 ? "+" : "−"}{Math.abs(pc * 100)}%</button>))}
                          </div>
                          {Number.isFinite(novoValor) && novoValor > 0 && l.orcamento > 0 && <p className="text-center text-xs text-white/60">Fica {m(novoValor)}/dia ({novoValor >= l.orcamento ? "+" : "−"}{nf(Math.abs((novoValor / l.orcamento - 1) * 100), 0)}%)</p>}
                          <div className="flex gap-2">
                            <button type="button" onClick={() => void salvarVerba(l)} className="h-11 flex-1 rounded-xl bg-sky-500 text-sm font-bold">Salvar verba</button>
                            <button type="button" onClick={() => setEditando(null)} className="h-11 rounded-xl bg-white/10 px-4 text-sm">Cancelar</button>
                          </div>
                        </div>)
                      : (
                        <button type="button" onClick={() => { setValorVerba(String(l.orcamento ?? "")); setEditando(l.chave); }} className="flex w-full items-center justify-between gap-3 text-left">
                          <span><span className="block text-[10px] uppercase tracking-wide text-white/45">Verba diária</span><span className="text-lg font-extrabold tabular-nums">{m(l.orcamento)}</span></span>
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-2 text-sm font-semibold text-sky-200"><Pencil className="h-3.5 w-3.5" />Mudar verba</span>
                        </button>)}
                    <ResumoVerba largo mud={(mudancas.get(chaveL) ?? []).find((x) => x.acao === "verba")} dias={historicoLongo.get(chaveL)} m={m} />
                  </div>)}
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" onClick={() => setDetalhe7((d) => (d === chaveL ? null : chaveL))} className="rounded-lg bg-white/10 px-3 py-2 font-medium">{detalhe7 === chaveL ? "Esconder 7 dias" : "Ver 7 dias e histórico"}</button>
                  {nivel !== "anuncio" && <button type="button" onClick={() => { if (nivel === "campanha") { setSelCamp(new Set([l.ref])); setSelConj(new Set()); setNivel("conjunto"); } else { setSelConj(new Set([l.ref])); setNivel("anuncio"); } window.scrollTo?.({ top: 0 }); }} className="rounded-lg bg-white/10 px-3 py-2 font-medium">{nivel === "campanha" ? "Ver conjuntos ›" : "Ver anúncios ›"}</button>}
                </div>
                {detalhe7 === chaveL && <div className="rounded-xl border border-white/10 bg-[#0c1320] p-3"><Ultimos7 nome={l.nome} dias={historico.get(chaveL)} longo={historicoLongo.get(chaveL)} m={m} mudancas={mudancas.get(chaveL)} /></div>}
              {abertas.has(l.ref) && copiasDe?.(l)}
              </article>);
          })}
        </section>
      ) : (
      <section className={cn(caixa, "overflow-x-auto")}>
        <table className="w-full min-w-[1250px] text-sm">
          <thead className="bg-[#14213a]"><tr>
            <th className="w-12 px-3 py-3.5">{sel && <input type="checkbox" checked={todosMarcados} onChange={marcarTodos} className="h-4 w-4 accent-sky-500" aria-label="Marcar todos" />}</th>
            {th("Status", undefined, true)}
            {nivel === "conjunto" && olhoMapa
              ? <th className="whitespace-nowrap px-3 py-3.5 text-left text-xs font-bold uppercase tracking-wide text-white/85"><span className="inline-flex items-center gap-3"><button type="button" className="inline-flex items-center gap-1.5 uppercase hover:text-white" onClick={() => ordenarPor("nome")}>Conjunto<ArrowDownUp className={cn("h-3.5 w-3.5", ordem.campo === "nome" ? "text-sky-300" : "text-white/40")} /></button>{olhoMapa}</span></th>
              : th(nivel === "campanha" ? "Campanha" : nivel === "conjunto" ? "Conjunto" : "Anúncio", "nome", true)}
            {nivel !== "anuncio" && th("Orçamento")}
            {cols.map((c) => <Fragment key={c.id}>{th(c.rotulo, c.id, false, c.ajuda)}</Fragment>)}
          </tr></thead>
          <tbody>
            {linhas.length === 0 && <tr><td colSpan={4 + cols.length} className="px-3 py-10 text-center text-white/50">Nada aqui com esses filtros.</td></tr>}
            {mapaLigado && <tr><td colSpan={4 + cols.length} className="bg-black/30 p-0"><div className="sticky left-0 w-[min(1100px,calc(100vw-4rem))] p-3">{mapaConjuntos(linhas.map((l) => l.ref))}</div></td></tr>}
            {!mapaLigado && linhas.map((l) => {
              const ativo = statusDe(l) === "ACTIVE";
              const pai = nivel === "conjunto" ? nomeDe[`campanha:${l.pai}`] : nivel === "anuncio" ? nomeDe[`conjunto:${l.pai}`] : null;
              const mini = nivel === "anuncio" ? miniaturas[l.ref] : null;
              return (
                <Fragment key={l.chave}><tr className={cn("border-t border-white/5 hover:bg-white/[0.03]", sel?.has(l.ref) && "bg-sky-500/[0.06]")}>
                  <td className="px-3 py-3 text-center">{sel && <input type="checkbox" checked={sel.has(l.ref)} onChange={() => marcar(l.ref)} className="h-4 w-4 accent-sky-500" aria-label={`Marcar ${l.nome}`} />}</td>
                  <td className="px-3 py-3">
                    <button type="button" role="switch" aria-checked={ativo} aria-label={ativo ? `Pausar ${l.nome}` : `Ligar ${l.nome}`} onClick={() => void mudarStatus(l, !ativo)} className={cn("relative h-7 w-12 rounded-full transition", ativo ? "bg-sky-500" : "bg-white/20")}>
                      <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", ativo ? "left-6" : "left-1")} />
                    </button>
                  </td>
                  <td className="min-w-[280px] max-w-[380px] px-3 py-3">
                    <div className="flex items-center gap-3">
                      {nivel === "anuncio" && (mini ? <img src={mini} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <span className="h-10 w-10 shrink-0 rounded-lg bg-white/5" />)}
                      <div className="min-w-0">
                        <HoverCard openDelay={150} closeDelay={80}>
                          <HoverCardTrigger asChild><p className="line-clamp-2 cursor-default font-medium leading-snug decoration-white/30 underline-offset-4 hover:underline">{l.nome}</p></HoverCardTrigger>
                          <HoverCardContent side="right" align="start" collisionPadding={12} style={{ maxWidth: "var(--radix-hover-card-content-available-width)" }} className="w-[min(760px,92vw)] border-white/15 bg-[#0c1320] text-white"><Ultimos7 nome={l.nome} dias={historico.get(`${l.nivel}:${l.ref}`)} longo={historicoLongo.get(`${l.nivel}:${l.ref}`)} m={m} mudancas={mudancas.get(`${l.nivel}:${l.ref}`)} /></HoverCardContent>
                        </HoverCard>{pai && <p className="truncate text-xs text-white/45" title={pai}>{pai}</p>}
                        {olho(l) && <div>{olho(l)}</div>}
                        {(() => { const a = automacaoDe?.(l); return a ? (
                          <p className="mt-0.5 text-xs leading-snug" title={a.detalhe ?? undefined}>
                            {a.rodando && <span className="text-white/55">{a.rodando}</span>}
                            {a.rodando && a.proxima && <span className="text-white/25"> · </span>}
                            {a.proxima && <span className={cn("font-medium", a.tom === "ok" ? "text-emerald-300" : a.tom === "espera" ? "text-amber-200" : "text-white/50")}>🤖 {a.proxima}</span>}
                          </p>) : null; })()}</div>
                    </div>
                  </td>
                  {nivel !== "anuncio" && (
                    <td className="px-3 py-3 text-right tabular-nums">
                      {l.orcamento == null ? <span className="text-white/40">N/A</span>
                        : editando === l.chave ? (
                          <span className="inline-flex items-center gap-1"><input autoFocus value={valorVerba} onChange={(e) => setValorVerba(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void salvarVerba(l); if (e.key === "Escape") setEditando(null); }} className="w-20 rounded border border-white/20 bg-black/40 px-1.5 py-1 text-right" />
                            <button type="button" onClick={() => void salvarVerba(l)} className="rounded bg-sky-500 px-2 py-1 text-xs font-semibold">OK</button></span>)
                        : <button type="button" onClick={() => { setValorVerba(String(l.orcamento ?? "")); setEditando(l.chave); }} className="group text-right"><span className="inline-flex items-center gap-1">{m(l.orcamento)}<Pencil className="h-3 w-3 text-white/30 group-hover:text-white/70" /></span><span className="block text-xs text-white/45">Diário</span></button>}
                      <ResumoVerba mud={(mudancas.get(`${l.nivel}:${l.ref}`) ?? []).find((x) => x.acao === "verba")} dias={historicoLongo.get(`${l.nivel}:${l.ref}`)} m={m} />
                    </td>)}
                  {cols.map((c) => <Fragment key={c.id}>{c.id === "vendas"
                    ? <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{nf(l.vendas)}<SeloNovas novas={(vendasDaLinha.get(`${l.nivel}:${l.ref}`) ?? []).filter(ehNova)} m={m} marcar={marcarVistas} /></td>
                    : celula(c, c.valor(l))}</Fragment>)}
                </tr>
                {abertas.has(l.ref) && copiasDe?.(l) && <tr><td colSpan={4 + cols.length} className="bg-black/30 p-0"><div className="sticky left-0 w-[min(1000px,calc(100vw-4rem))] p-3">{copiasDe(l)}</div></td></tr>}
                </Fragment>);
            })}
          </tbody>
          {linhas.length > 0 && (
            <tfoot className="bg-[#14213a] font-bold"><tr>
              <td className="px-3 py-3.5" /><td className="px-3 py-3.5" />
              <td className="px-3 py-3.5 uppercase">{linhas.length} {NIVEIS.find((n) => n.id === nivel)?.plural}</td>
              {nivel !== "anuncio" && td(soma.temOrcamento ? m(soma.orcamento) : "N/A")}
              {cols.map((c) => <Fragment key={c.id}>{celula(c, c.valor(total))}</Fragment>)}
            </tr></tfoot>)}
        </table>
      </section>
      )}
      {(filtradas.escondidos > 0 || verParados) && (
        <button type="button" onClick={() => setVerParados((v) => !v)} className="text-xs text-sky-300 underline">{verParados ? "Esconder os pausados sem movimento" : `Mostrar ${filtradas.escondidos} pausado(s) sem gasto nem venda no período`}</button>)}
      {naoTrackeadas > 0 && (
        <p className="text-xs text-white/45">
          Fora da tabela: {semOrigem > 0 && <>{nf(semOrigem)} venda(s) sem UTM</>}{semOrigem > 0 && naoIdent > 0 && " e "}{naoIdent > 0 && <>{nf(naoIdent)} com UTM que não bate com nenhum anúncio</>}. Venda fechada por link sem UTM (ex.: WhatsApp) já herda o anúncio do comprador e entra na linha certa.
        </p>)}
    </div>
  );
}
