import { useEffect, useMemo, useState } from "react";
import { Bot, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { textoSituacao, type SituacaoEscala } from "@/lib/trafego/regras";
import { brl, painel } from "./formato";

export interface RegraTrafego {
  id: string; conta_ref: string; nome: string; tipo: string; dias: number; aumento_pct: number; teto_verba: number | null; ativa: boolean;
  roas_min?: number; gasto_min?: number; teste_reduzir?: number; teste_desligar?: number;
  ultima_execucao: string | null;
  ultimo_resultado: { ok: boolean; hoje?: string; erro?: string; decisoes?: { nome: string; subiu?: boolean; recuou?: boolean; vigiando?: boolean; verba: number; novo: number | null; motivo?: string }[] } | null;
}
export interface MudancaAuto { quando: string; nome: string; texto: string }
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const MS_DIA = 86_400_000;
/** Próxima checagem: 00:00 de Brasília = 03:00 UTC. */
function proximaChecagem(agora: number): number { const d = new Date(agora); d.setUTCHours(3, 0, 0, 0); return d.getTime() <= agora ? d.getTime() + MS_DIA : d.getTime(); }
const falta = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

/** Automações do Tráfego (17/12/2026, Davi: "as automações deveriam aparecer aqui"): regra ligada, quando roda de novo, o que está na fila e o que já mexeu. */
export function AutomacoesTrafego({ regras, situacoes, mudancas, moeda, hoje, nomeConta, alterar }: {
  regras: RegraTrafego[]; situacoes: Map<string, SituacaoEscala & { regraId: string }>; mudancas: MudancaAuto[]; moeda: string; hoje: string;
  nomeConta: (ref: string) => string; alterar: (id: string, p: Partial<Pick<RegraTrafego, "ativa" | "dias" | "aumento_pct" | "teto_verba">>) => Promise<void>;
}) {
  const [aberto, setAberto] = useState(() => { try { return localStorage.getItem("trafego:auto-aberto") !== "0"; } catch { return true; } });
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setAgora(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  const alternar = () => setAberto((a) => { const n = !a; try { localStorage.setItem("trafego:auto-aberto", n ? "1" : "0"); } catch { /* sem localStorage */ } return n; });
  const prox = proximaChecagem(agora);
  const ativas = regras.filter((r) => r.ativa);
  if (!regras.length) return null;
  return (
    <section className={cn(painel, "p-4")}>
      <button type="button" onClick={alternar} className="flex w-full items-center gap-3 text-left">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/30"><Bot className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">Automações <span className={cn("ml-2 rounded-full px-2 py-0.5 text-xs font-semibold", ativas.length ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/50")}>{ativas.length ? `${ativas.length} ligada${ativas.length > 1 ? "s" : ""}` : "desligadas"}</span></span>
          <span className="block text-xs text-white/55">{!ativas.length ? "Nenhuma regra ligada." : `${ativas.some((r) => r.tipo === "escalar") ? `Próxima checagem para aumentar: hoje à 00:00 (em ${falta(prox - agora)}). ` : ""}${ativas.some((r) => r.tipo === "recuar") ? "O recuo de verba é checado de hora em hora. " : ""}Roda no servidor, com o computador desligado.`}</span>
        </span>
        {aberto ? <ChevronUp className="h-4 w-4 text-white/50" /> : <ChevronDown className="h-4 w-4 text-white/50" />}
      </button>
      {aberto && (
        <div className="mt-3 space-y-3">
          {regras.map((r) => r.tipo === "proteger" ? <CartaoProtecao key={r.id} r={r} nomeConta={nomeConta(r.conta_ref)} alterar={alterar} moeda={moeda} /> : r.tipo === "recuar" ? <CartaoRecuo key={r.id} r={r} nomeConta={nomeConta(r.conta_ref)} alterar={alterar} moeda={moeda} /> : <CartaoRegra key={r.id} r={r} nomeConta={nomeConta(r.conta_ref)} alterar={alterar} situacoes={[...situacoes.values()].filter((s) => s.regraId === r.id)} moeda={moeda} hoje={hoje} />)}
          {mudancas.length > 0 && (
            <div className="rounded-xl bg-white/[0.04] p-3">
              <p className="mb-1.5 text-xs font-semibold text-white/70">O que as automações já mudaram</p>
              <ul className="space-y-1 text-xs text-white/75">{mudancas.map((m, i) => <li key={i}><span className="text-white/45">{quando(m.quando)}</span> · {m.nome}: <b className="text-amber-200">{m.texto}</b></li>)}</ul>
            </div>)}
        </div>)}
    </section>
  );
}

interface Simulacao { dia: string; ref: string; acao: string; nome: string; motivo: string; verba: number; novo: number | null; vendas_depois: number }
/** Regra "proteger" (31/12/2026): só simula. Mostra o que teria feito e quantas vendas vieram depois, para calibrar antes de ligar de verdade. */
function CartaoProtecao({ r, nomeConta, alterar, moeda }: { r: RegraTrafego; nomeConta: string; alterar: (id: string, p: Partial<Pick<RegraTrafego, "ativa">>) => Promise<void>; moeda: string }) {
  const [lista, setLista] = useState<Simulacao[]>([]);
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (supabase as any).from("trafego_simulacoes").select("dia, ref, acao, nome, motivo, verba, novo, vendas_depois").eq("regra_id", r.id).order("criado_em", { ascending: false }).limit(20)
      .then(({ data }: { data: Simulacao[] | null }) => setLista(data ?? []));
  }, [r.id, r.ultima_execucao]);
  return (
    <div className={cn("rounded-xl border p-3", r.ativa ? "border-amber-300/30 bg-amber-400/[0.05]" : "border-white/10 bg-white/[0.02]")}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" role="switch" aria-checked={r.ativa} aria-label={r.ativa ? "Desligar simulação" : "Ligar simulação"} onClick={() => void alterar(r.id, { ativa: !r.ativa })} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", r.ativa ? "bg-violet-500" : "bg-white/20")}>
          <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.ativa ? "left-[22px]" : "left-0.5")} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Proteger verba <span className="ml-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">só simulação</span> <span className="font-normal text-white/45">· conta {nomeConta}</span></p>
          <p className="text-xs text-white/70">Não mexe em nada. Em teste (sem venda): reduziria à metade com {brl(Number(r.teste_reduzir ?? 45), moeda)} gastos e desligaria com {brl(Number(r.teste_desligar ?? 60), moeda)}; com checkout, 50% de folga. Depois da primeira venda: julga pelo dia.</p>
        </div>
      </div>
      {r.ultimo_resultado && !r.ultimo_resultado.ok && <p className="mt-2 text-xs text-rose-300">Última checagem falhou: {r.ultimo_resultado.erro}</p>}
      {lista.length === 0 ? <p className="mt-2 text-xs text-white/45">Ainda não sugeriu nada.</p> : (
        <ul className="mt-2 space-y-1">
          {lista.map((s) => <li key={`${s.dia}${s.ref}${s.acao}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="text-white/45">{s.dia.slice(8)}/{s.dia.slice(5, 7)}</span>
            <b className={s.acao === "desligar" ? "text-rose-300" : "text-amber-200"}>{s.acao === "desligar" ? "desligaria" : `reduziria ${brl(Number(s.verba), moeda)} → ${brl(Number(s.novo), moeda)}`}</b>
            <span className="max-w-[320px] truncate font-medium text-white/85">{s.nome}</span>
            <span className="text-white/55">{s.motivo}</span>
            {s.vendas_depois > 0 && <span className="text-emerald-300">vendeu {s.vendas_depois} depois</span>}
          </li>)}
        </ul>)}
    </div>
  );
}

function CartaoRecuo({ r, nomeConta, alterar, moeda }: { r: RegraTrafego; nomeConta: string; alterar: (id: string, p: Partial<Pick<RegraTrafego, "ativa">>) => Promise<void>; moeda: string }) {
  const res = r.ultimo_resultado;
  const vigiados = (res?.decisoes ?? []).filter((d) => d.vigiando || d.recuou);
  return (
    <div className={cn("rounded-xl border p-3", r.ativa ? "border-violet-400/30 bg-violet-500/[0.06]" : "border-white/10 bg-white/[0.02]")}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" role="switch" aria-checked={r.ativa} aria-label={r.ativa ? "Desligar automação" : "Ligar automação"} onClick={() => void alterar(r.id, { ativa: !r.ativa })} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", r.ativa ? "bg-violet-500" : "bg-white/20")}>
          <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.ativa ? "left-[22px]" : "left-0.5")} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Voltar a verba quando o ROAS cai <span className="font-normal text-white/45">· conta {nomeConta}</span></p>
          <p className="text-xs text-white/70">Aumentou a verba e o ROAS do dia da campanha/conjunto ficou abaixo de {String(r.roas_min ?? 1.5).replace(".", ",")} → volta ao valor de antes. Julga depois de {brl(Number(r.gasto_min ?? 20), moeda)} gastos no dia. Campanhas com bid cap ficam de fora.</p>
        </div>
      </div>
      {res && <p className={cn("mt-2 text-xs", res.ok ? "text-white/55" : "text-rose-300")}>Última checagem: {r.ultima_execucao ? quando(r.ultima_execucao) : "—"} — {res.ok ? (vigiados.length ? `${vigiados.length} aumento(s) em observação` : "nenhum aumento em observação") : `erro: ${res.erro}`}</p>}
      {r.ativa && vigiados.length > 0 && (
        <ul className="mt-2 space-y-1">
          {vigiados.map((d, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-xs"><span className="max-w-[420px] truncate font-medium text-white/85">{d.nome}</span><span className={d.recuou ? "text-amber-200" : "text-white/60"}>{d.recuou ? `voltou para ${brl(d.novo, moeda)} · ` : ""}{d.motivo}</span></li>)}
        </ul>)}
    </div>
  );
}

function CartaoRegra({ r, nomeConta, alterar, situacoes, moeda, hoje }: { r: RegraTrafego; nomeConta: string; alterar: (id: string, p: Partial<Pick<RegraTrafego, "ativa" | "dias" | "aumento_pct" | "teto_verba">>) => Promise<void>; situacoes: SituacaoEscala[]; moeda: string; hoje: string }) {
  const [dias, setDias] = useState(String(r.dias)), [pct, setPct] = useState(String(r.aumento_pct)), [teto, setTeto] = useState(r.teto_verba != null ? String(r.teto_verba) : "");
  useEffect(() => { setDias(String(r.dias)); setPct(String(r.aumento_pct)); setTeto(r.teto_verba != null ? String(r.teto_verba) : ""); }, [r.dias, r.aumento_pct, r.teto_verba]);
  const regra = { dias: r.dias, aumento_pct: r.aumento_pct, teto_verba: r.teto_verba };
  const res = r.ultimo_resultado;
  const subiram = (res?.decisoes ?? []).filter((d) => d.subiu);
  const fila = useMemo(() => [...situacoes].sort((a, b) => (a.estado === "sobe_hoje" ? 0 : a.estado === "falta_hoje" ? 1 : 2) - (b.estado === "sobe_hoje" ? 0 : b.estado === "falta_hoje" ? 1 : 2)), [situacoes]);
  const salvar = (campo: "dias" | "aumento_pct" | "teto_verba", v: string) => {
    if (campo === "teto_verba") { const n = v.trim() === "" ? null : Number(v.replace(",", ".")); if (n !== null && !(n > 0)) return; if (n !== r.teto_verba) void alterar(r.id, { teto_verba: n }); return; }
    const n = Number(v.replace(",", ".")); if (!(n > 0) || n === r[campo] || (campo === "dias" && (n < 1 || n > 14 || !Number.isInteger(n))) || (campo === "aumento_pct" && n > 100)) return;
    void alterar(r.id, { [campo]: n });
  };
  const campoNum = (v: string, set: (s: string) => void, campo: "dias" | "aumento_pct" | "teto_verba", w: string, ph?: string) =>
    <input value={v} onChange={(e) => set(e.target.value)} onBlur={() => salvar(campo, v)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} placeholder={ph} className={cn("rounded-md border border-white/20 bg-black/40 px-1.5 py-0.5 text-center", w)} inputMode="decimal" />;
  return (
    <div className={cn("rounded-xl border p-3", r.ativa ? "border-violet-400/30 bg-violet-500/[0.06]" : "border-white/10 bg-white/[0.02]")}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" role="switch" aria-checked={r.ativa} aria-label={r.ativa ? "Desligar automação" : "Ligar automação"} onClick={() => void alterar(r.id, { ativa: !r.ativa })} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", r.ativa ? "bg-violet-500" : "bg-white/20")}>
          <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.ativa ? "left-[22px]" : "left-0.5")} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Escalar quem vende com lucro <span className="font-normal text-white/45">· conta {nomeConta}</span></p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-white/70">
            Passou {campoNum(dias, setDias, "dias", "w-9")} dias seguidos com venda e lucro → aumenta {campoNum(pct, setPct, "aumento_pct", "w-11")}% da verba, à 00:00. Teto por campanha/conjunto: R$ {campoNum(teto, setTeto, "teto_verba", "w-16", "sem teto")}
          </p>
        </div>
      </div>
      {res && <p className={cn("mt-2 text-xs", res.ok ? "text-white/55" : "text-rose-300")}>Última checagem: {r.ultima_execucao ? quando(r.ultima_execucao) : "—"} — {res.ok ? (subiram.length ? `aumentou ${subiram.length} (${subiram.map((d) => `${d.nome}: ${brl(d.verba, moeda)} → ${brl(d.novo, moeda)}`).join("; ")})` : "nada para aumentar") : `erro: ${res.erro}`}</p>}
      {r.ativa && fila.length > 0 && (
        <ul className="mt-2 space-y-1">
          {fila.slice(0, 8).map((s) => { const t = textoSituacao(s, regra, hoje); return (
            <li key={`${s.dono.nivel}:${s.dono.ref}`} className="flex flex-wrap items-baseline gap-x-2 text-xs" title={t.detalhe}>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", t.tom === "ok" ? "bg-emerald-400" : t.tom === "espera" ? "bg-amber-300" : "bg-white/30")} />
              <span className="max-w-[420px] truncate font-medium text-white/85">{s.dono.nome}</span>
              <span className="text-white/60">{t.curto}</span>
            </li>); })}
        </ul>)}
      {r.ativa && fila.length === 0 && <p className="mt-2 text-xs text-white/45">Nenhuma campanha ou conjunto ligado com verba nesta conta agora.</p>}
      <p className="mt-1 text-[11px] text-white/35">Dia de hoje conta como em andamento: {hoje.slice(8)}/{hoje.slice(5, 7)}. A regra só aumenta de novo {r.dias} dias depois da última mudança de verba.</p>
    </div>
  );
}
