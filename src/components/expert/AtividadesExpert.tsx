import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CalendarDays, Check, ChevronDown, ChevronRight, Flag, Loader2, Plus, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { confirmar } from "@/components/DialogosGlobais";

const db = supabase as unknown as SupabaseClient;

interface Coluna { chave: string; nome: string; conclusao: boolean }
export interface Tarefa {
  id: string; titulo: string; descricao: string | null; status: string; concluida: boolean; vence: string | null;
  responsavel: string | null; prioridade: string; ordem: number; criada_em: string; concluida_em: string | null;
}

const hojeISO = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
function rotuloData(d: string) {
  const hoje = hojeISO();
  if (d === hoje) return "Hoje";
  const amanha = new Date(Date.parse(`${hoje}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (d === amanha) return "Amanhã";
  return new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");
}

/** Quadro de atividades do projeto para a expert (13/12/2026): colunas do projeto, marcar como feito, criar, arrastar e editar. */
export function AtividadesExpert({ previa }: { previa?: string } = {}) {
  const px = useMemo(() => (previa ? { p_expert: previa } : {}), [previa]);
  const [colunas, setColunas] = useState<Coluna[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[] | null>(null);
  const [abrir, setAbrir] = useState<Tarefa | null>(null);
  const [novaEm, setNovaEm] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [verFeitas, setVerFeitas] = useState(false);

  const ler = useCallback(async () => {
    const { data, error } = await db.rpc("expert_atividades", px);
    if (error) { toast.error(error.message); return; }
    const j = data as { colunas: Coluna[]; atividades: Tarefa[] };
    setColunas(j.colunas); setTarefas(j.atividades);
  }, [px]);
  useEffect(() => { void ler(); const t = window.setInterval(() => { if (!document.hidden) void ler(); }, 60_000); return () => window.clearInterval(t); }, [ler]);

  const salvar = useCallback(async (p: Record<string, unknown>, otimista?: (l: Tarefa[]) => Tarefa[]) => {
    if (otimista) setTarefas((l) => (l ? otimista(l) : l));
    const { error } = await db.rpc("expert_atividade_salvar", { p, ...px });
    if (error) toast.error(error.message);
    await ler();
    return !error;
  }, [ler, px]);

  const fim = colunas.find((c) => c.conclusao);
  const abertas = colunas.filter((c) => !c.conclusao);
  const porColuna = useMemo(() => {
    const m = new Map<string, Tarefa[]>();
    for (const t of tarefas ?? []) { const l = m.get(t.status) ?? []; l.push(t); m.set(t.status, l); }
    for (const l of m.values()) l.sort((a, b) => a.ordem - b.ordem || a.criada_em.localeCompare(b.criada_em));
    return m;
  }, [tarefas]);

  const concluir = (t: Tarefa) => {
    if (!fim) return;
    void salvar({ id: t.id, status: fim.chave }, (l) => l.map((x) => (x.id === t.id ? { ...x, status: fim.chave, concluida: true } : x)));
  };
  const reabrir = (t: Tarefa) => {
    const primeira = abertas[0]; if (!primeira) return;
    void salvar({ id: t.id, status: primeira.chave }, (l) => l.map((x) => (x.id === t.id ? { ...x, status: primeira.chave, concluida: false } : x)));
  };
  const soltar = (chave: string) => {
    const id = arrastando; setArrastando(null); setSobre(null);
    const t = tarefas?.find((x) => x.id === id);
    if (!t || t.status === chave) return;
    const conclui = colunas.find((c) => c.chave === chave)?.conclusao ?? false;
    void salvar({ id: t.id, status: chave }, (l) => l.map((x) => (x.id === t.id ? { ...x, status: chave, concluida: conclui } : x)));
  };

  if (!tarefas) return <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-white/50" />;
  const feitas = fim ? porColuna.get(fim.chave) ?? [] : [];

  return (
    <div className="space-y-6">
      <div className="flex gap-5 overflow-x-auto pb-4">
        {abertas.map((c) => {
          const lista = porColuna.get(c.chave) ?? [];
          return (
            <section key={c.chave} onDragOver={(e) => { e.preventDefault(); setSobre(c.chave); }} onDragLeave={() => setSobre((s) => (s === c.chave ? null : s))} onDrop={() => soltar(c.chave)}
              className={cn("w-[300px] shrink-0 rounded-2xl p-1 transition-colors", sobre === c.chave && "bg-white/[0.04]")}>
              <h3 className="mb-3 flex items-center gap-2 px-2 text-base font-bold">{c.nome}<span className="text-sm font-normal text-white/40">{lista.length}</span></h3>
              <div className="space-y-2.5">
                {lista.map((t) => <Cartao key={t.id} t={t} onAbrir={() => setAbrir(t)} onCheck={() => concluir(t)} onArrastar={() => setArrastando(t.id)} />)}
                {novaEm === c.chave
                  ? <NovaTarefa onCancelar={() => setNovaEm(null)} onCriar={async (titulo) => { const ok = await salvar({ titulo, status: c.chave }); if (ok) setNovaEm(null); }} />
                  : <button type="button" onClick={() => setNovaEm(c.chave)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-white/50 hover:bg-white/5 hover:text-white/80"><Plus className="h-4 w-4 text-rose-400" />Adicionar tarefa</button>}
              </div>
            </section>
          );
        })}
      </div>

      {fim && (
        <section onDragOver={(e) => { e.preventDefault(); setSobre(fim.chave); }} onDrop={() => soltar(fim.chave)} className={cn("rounded-2xl p-1", sobre === fim.chave && "bg-white/[0.04]")}>
          <button type="button" onClick={() => setVerFeitas((v) => !v)} className="flex items-center gap-2 px-2 text-sm font-semibold text-white/60 hover:text-white">
            {verFeitas ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{fim.nome} <span className="font-normal text-white/40">{feitas.length} nos últimos 30 dias</span>
          </button>
          {verFeitas && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[...feitas].sort((a, b) => (b.concluida_em ?? "").localeCompare(a.concluida_em ?? "")).map((t) => (
                <div key={t.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                  <button type="button" title="Reabrir" onClick={() => reabrir(t)} className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"><Check className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => setAbrir(t)} className="min-w-0 flex-1 truncate text-left text-sm text-white/50 line-through">{t.titulo}</button>
                </div>))}
            </div>)}
        </section>)}

      {abrir && <Detalhe t={abrir} colunas={colunas} onFechar={() => setAbrir(null)}
        onSalvar={async (p) => { const ok = await salvar({ id: abrir.id, ...p }); if (ok) setAbrir(null); }}
        onApagar={async () => { if (!(await confirmar(`Apagar “${abrir.titulo}”?`, { botao: "Apagar" }))) return; const { error } = await db.rpc("expert_atividade_apagar", { p_id: abrir.id, ...px }); if (error) toast.error(error.message); setAbrir(null); await ler(); }} />}
    </div>
  );
}

function Cartao({ t, onAbrir, onCheck, onArrastar }: { t: Tarefa; onAbrir: () => void; onCheck: () => void; onArrastar: () => void }) {
  const atrasada = !!t.vence && t.vence < hojeISO();
  const alta = t.prioridade === "alta";
  return (
    <div draggable onDragStart={onArrastar} onClick={onAbrir} className="group cursor-pointer rounded-2xl border border-white/10 bg-[#262626] px-4 py-3.5 shadow-sm hover:border-white/20">
      <div className="flex items-start gap-3">
        <button type="button" title="Concluir" onClick={(e) => { e.stopPropagation(); onCheck(); }}
          className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 text-transparent hover:text-white/70", alta ? "border-rose-400" : "border-white/40")}><Check className="h-3 w-3" /></button>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-snug text-white/90">{t.titulo}</p>
          {t.descricao && <p className="mt-0.5 truncate text-sm text-white/50">{t.descricao}</p>}
          {(t.vence || t.responsavel) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
              {t.vence && <span className={cn("inline-flex items-center gap-1", atrasada ? "text-rose-400" : t.vence === hojeISO() ? "text-emerald-400" : "text-white/50")}><CalendarDays className="h-3.5 w-3.5" />{rotuloData(t.vence)}</span>}
              {t.responsavel && <span className="inline-flex items-center gap-1 text-white/55"><Tag className="h-3.5 w-3.5" />{t.responsavel}</span>}
            </div>)}
        </div>
      </div>
    </div>
  );
}

function NovaTarefa({ onCriar, onCancelar }: { onCriar: (titulo: string) => Promise<void>; onCancelar: () => void }) {
  const [titulo, setTitulo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const criar = async () => { if (!titulo.trim() || enviando) return; setEnviando(true); await onCriar(titulo.trim()); setEnviando(false); setTitulo(""); };
  return (
    <div className="rounded-2xl border border-white/20 bg-[#262626] p-3">
      <input autoFocus value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Nome da tarefa"
        onKeyDown={(e) => { if (e.key === "Enter") void criar(); if (e.key === "Escape") onCancelar(); }} className="w-full bg-transparent text-[15px] text-white outline-none placeholder:text-white/35" />
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="rounded-lg px-3 py-1.5 text-xs text-white/60 hover:bg-white/10">Cancelar</button>
        <button type="button" onClick={() => void criar()} disabled={!titulo.trim() || enviando} className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50">Adicionar</button>
      </div>
    </div>
  );
}

function Detalhe({ t, colunas, onFechar, onSalvar, onApagar }: { t: Tarefa; colunas: Coluna[]; onFechar: () => void; onSalvar: (p: Record<string, unknown>) => Promise<void>; onApagar: () => Promise<void> }) {
  const [f, setF] = useState({ titulo: t.titulo, descricao: t.descricao ?? "", status: t.status, vence: t.vence ?? "", responsavel: t.responsavel ?? "", prioridade: t.prioridade === "alta" ? "alta" : "media" });
  const [salvando, setSalvando] = useState(false);
  const campo = "w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-white/40";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onFechar}>
      <div className="w-full max-w-lg space-y-3 rounded-2xl border border-white/15 bg-[#1e1e1e] p-5 text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          <input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} className="flex-1 bg-transparent text-lg font-semibold outline-none" />
          <button type="button" onClick={onFechar} className="rounded-lg p-1 text-white/50 hover:bg-white/10"><X className="h-5 w-5" /></button>
        </div>
        <textarea value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Descrição" rows={4} className={campo} />
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs text-white/55">Coluna
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={campo}>{colunas.map((c) => <option key={c.chave} value={c.chave}>{c.nome}</option>)}</select></label>
          <label className="space-y-1 text-xs text-white/55">Data
            <input type="date" value={f.vence} onChange={(e) => setF({ ...f, vence: e.target.value })} className={campo} /></label>
          <label className="space-y-1 text-xs text-white/55">Responsável
            <input value={f.responsavel} onChange={(e) => setF({ ...f, responsavel: e.target.value })} placeholder="Ex.: Mariah" className={campo} /></label>
          <label className="space-y-1 text-xs text-white/55">Prioridade
            <button type="button" onClick={() => setF({ ...f, prioridade: f.prioridade === "alta" ? "media" : "alta" })} className={cn(campo, "flex items-center gap-2 text-left", f.prioridade === "alta" && "border-rose-400/60 text-rose-300")}>
              <Flag className="h-4 w-4" />{f.prioridade === "alta" ? "Alta" : "Normal"}</button></label>
        </div>
        <div className="flex items-center justify-between pt-2">
          <button type="button" onClick={() => void onApagar()} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" />Apagar</button>
          <button type="button" disabled={!f.titulo.trim() || salvando} onClick={async () => { setSalvando(true); await onSalvar({ ...f, titulo: f.titulo.trim() }); setSalvando(false); }}
            className="rounded-xl bg-rose-500 px-5 py-2 text-sm font-semibold hover:bg-rose-400 disabled:opacity-50">{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
      </div>
    </div>
  );
}
