import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, Clapperboard, Clock, Loader2, Plus, RotateCcw, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { RoteiroClone as Linha } from "@/lib/empresa/roteirosClone";

// Roteiros → vídeo no Core Clone → bruto do Danilo (17/11/2026, Davi: "dentro do editor do instalivros, eu preciso conseguir subir somente o roteiro,
// tanto sozinho quanto vários, e você já começar a gerar os vídeos, aguardar, baixar e aí sim começar a editar").
// O Mac (scripts/clone_roteiros.py) manda ao clone.corestudio.ai pelo Chrome do Davi, espera ficar pronto, baixa e o Danilo edita.
const db = supabase as unknown as SupabaseClient;
const PERFIL = "BookMan-1-Dia";
const ETAPA: Record<string, { rotulo: string; cor: string; ativo?: boolean }> = {
  fila: { rotulo: "Na fila", cor: "bg-white/10 text-white/70" },
  enviando: { rotulo: "Enviando ao Core Clone", cor: "bg-sky-500/20 text-sky-200", ativo: true },
  gerando: { rotulo: "Gerando no Core Clone", cor: "bg-amber-500/20 text-amber-200", ativo: true },
  conferir: { rotulo: "Conferindo e baixando", cor: "bg-sky-500/20 text-sky-200", ativo: true },
  baixando: { rotulo: "Baixando", cor: "bg-sky-500/20 text-sky-200", ativo: true },
  baixado: { rotulo: "Baixado · Danilo vai editar", cor: "bg-emerald-500/20 text-emerald-200" },
  erro: { rotulo: "Deu erro", cor: "bg-rose-500/20 text-rose-200" },
  cancelado: { rotulo: "Cancelado", cor: "bg-white/10 text-white/40" },
};

const tituloDe = (t: string) => { const l = t.replace(/\s+/g, " ").trim(); return (l.length > 80 ? `${l.slice(0, 80)}…` : l) || "Roteiro"; };
/** Texto colado com vários roteiros separados por uma linha "---" (ou "===") vira um campo por roteiro. */
const dividirRoteiros = (t: string) => t.split(/\n\s*(?:-{3,}|={3,})\s*\n/).map((x) => x.trim()).filter(Boolean);

/** Os roteiros dos últimos 3 dias e o que dá para fazer com cada um. `clienteId` nulo = projeto sem Core Clone. */
export function useRoteirosClone(clienteId: string | null) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const carregar = useCallback(async () => {
    if (!clienteId) { setLinhas([]); return; }
    const desde = new Date(Date.now() - 3 * 86400_000).toISOString();
    const { data } = await db.from("clone_roteiros").select("id, titulo, status, mensagem, criado_em, lote_id, video_url").eq("cliente_id", clienteId).gte("criado_em", desde).neq("status", "cancelado").order("criado_em", { ascending: false }).limit(60);
    setLinhas((data ?? []) as Linha[]);
  }, [clienteId]);
  useEffect(() => {
    void carregar();
    const t = window.setInterval(() => void carregar(), 8000);
    return () => window.clearInterval(t);
  }, [carregar]);
  // Se o vídeo já ficou pronto (só o download falhou), tentar de novo é baixar: nunca gera outro vídeo.
  const tentarDeNovo = async (l: Linha) => { const { error } = await db.from("clone_roteiros").update({ status: l.video_url ? "conferir" : "fila", mensagem: null }).eq("id", l.id); if (error) toast.error("Não consegui"); else void carregar(); };
  const cancelar = async (id: string) => { const { error } = await db.from("clone_roteiros").update({ status: "cancelado" }).eq("id", id); if (error) toast.error("Só dá para cancelar o que ainda está na fila"); else void carregar(); };
  // O servidor confere sozinho de tempos em tempos; isto só adianta a conferência.
  const conferirAgora = async () => {
    const { error } = await db.from("clone_roteiros").update({ status: "conferir", mensagem: null }).eq("cliente_id", clienteId!).eq("status", "gerando");
    if (error) { toast.error("Não consegui pedir agora"); return; }
    toast.success("Vou conferir no Core Clone e baixar os que estiverem prontos");
    void carregar();
  };
  const apagar = async (id: string) => { await db.from("clone_roteiros").delete().eq("id", id); void carregar(); };
  return { linhas, carregar, tentarDeNovo, cancelar, conferirAgora, apagar };
}
export type AcoesRoteiro = ReturnType<typeof useRoteirosClone>;

/** O roteiro como um bloco da grade (ou uma linha, na lista), do mesmo jeito que os vídeos. */
export function BlocoRoteiro({ l, acoes, emLista }: { l: Linha; acoes: AcoesRoteiro; emLista?: boolean }) {
  const e = ETAPA[l.status] ?? ETAPA.fila;
  const Icone = l.status === "erro" ? TriangleAlert : l.status === "baixado" ? CheckCircle2 : e.ativo ? Loader2 : Clock;
  const icone = (cls: string) => <Icone className={cn(cls, e.ativo && "animate-spin", l.status === "erro" ? "text-rose-300" : l.status === "baixado" ? "text-emerald-300" : "text-fuchsia-200")} />;
  const selo = <span className={cn("inline-flex shrink-0 items-center rounded-lg px-2.5 py-1 text-xs font-semibold", e.cor)}>{e.rotulo}</span>;
  const botao = "inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11px] text-white/75 hover:bg-white/10";
  const botoes = (
    <>
      {l.status === "gerando" && <button type="button" onClick={() => void acoes.conferirAgora()} className={botao} title="Eu confiro sozinho; isto só adianta (vale para todos que estão gerando)"><CheckCircle2 className="h-3 w-3" />Conferir agora</button>}
      {l.status === "erro" && <button type="button" onClick={() => void acoes.tentarDeNovo(l)} className={botao}><RotateCcw className="h-3 w-3" />Tentar de novo</button>}
      {l.status === "fila" && <button type="button" onClick={() => void acoes.cancelar(l.id)} className={botao}><X className="h-3 w-3" />Cancelar</button>}
      {(l.status === "erro" || l.status === "baixado") && <button type="button" onClick={() => void acoes.apagar(l.id)} className={botao} title="Tirar da lista" aria-label="Tirar da lista"><Trash2 className="h-3 w-3" /></button>}
    </>
  );
  const recado = l.status === "erro" && l.mensagem ? <p className="mt-1.5 line-clamp-3 text-[11px] text-rose-200/80" title={l.mensagem}>{l.mensagem}</p> : null;
  if (emLista) {
    return (
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
        <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2a1650] to-[#101830]">{icone("h-5 w-5")}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold" title={l.titulo}>{l.titulo}</span><span className="text-xs text-white/45">Roteiro → Core Clone</span>{recado}</span>
        {botoes}{selo}
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-fuchsia-300/25 bg-[#0c1320]">
      <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#2a1650] to-[#101830] px-4 text-center">
        {icone("h-8 w-8")}
        <span className="text-[11px] font-semibold uppercase tracking-wide text-white/55">Roteiro → Core Clone</span>
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-semibold" title={l.titulo}>{l.titulo}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">{selo}{botoes}</div>
        {recado}
      </div>
    </div>
  );
}

export function BotaoRoteiros({ clienteId, acoes }: { clienteId: string; acoes: AcoesRoteiro }) {
  const { linhas, carregar } = acoes;
  const [aberto, setAberto] = useState(false);
  const [campos, setCampos] = useState<string[]>([""]);
  const [enviando, setEnviando] = useState(false);

  const mudarCampo = (i: number, v: string) => {
    const partes = dividirRoteiros(v);
    setCampos((c) => (partes.length > 1 && /\n\s*(?:-{3,}|={3,})\s*\n/.test(v) ? [...c.slice(0, i), ...partes, ...c.slice(i + 1)] : c.map((x, j) => (j === i ? v : x))));
  };
  const validos = campos.map((c) => c.trim()).filter((c) => c.length >= 20);
  const enviar = async () => {
    if (!validos.length || enviando) return;
    setEnviando(true);
    const lote = crypto.randomUUID();
    const { error } = await db.from("clone_roteiros").insert(validos.map((r) => ({ cliente_id: clienteId, lote_id: lote, titulo: tituloDe(r), roteiro: r.slice(0, 12000), perfil: PERFIL })));
    setEnviando(false);
    if (error) { toast.error("Não consegui guardar os roteiros"); return; }
    toast.success(validos.length === 1 ? "Roteiro na fila: já vou gerar o vídeo" : `${validos.length} roteiros na fila: já vou gerar os vídeos`);
    setCampos([""]); setAberto(false); void carregar();
  };

  const emAndamento = linhas.filter((l) => ["fila", "enviando", "gerando", "conferir", "baixando"].includes(l.status)).length;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="inline-flex items-center gap-2 rounded-full border border-fuchsia-300/40 bg-fuchsia-500/15 px-5 py-2.5 text-sm font-semibold text-fuchsia-100 hover:bg-fuchsia-500/25"><Sparkles className="h-4 w-4" />Enviar roteiros{emAndamento > 0 && <span className="rounded-full bg-fuchsia-400 px-1.5 text-[11px] font-bold text-black">{emAndamento}</span>}</button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="dark max-h-[90vh] max-w-2xl overflow-y-auto border-white/10 bg-[#0c1320] text-white">
          <DialogTitle className="flex items-center gap-2 text-lg"><Clapperboard className="h-5 w-5 text-fuchsia-300" />Gerar vídeos a partir de roteiros</DialogTitle>
          <DialogDescription className="text-sm text-white/60">Cole o roteiro pronto (um, ou vários: um campo por roteiro, ou separe com uma linha <b>---</b>). Eu mando para o Core Clone, confiro sozinho e baixo para o Danilo editar. Cada roteiro aparece como um bloco junto dos vídeos.</DialogDescription>
          <div className="space-y-2.5">
            {campos.map((c, i) => (
              <div key={i} className="relative">
                <textarea value={c} onChange={(e) => mudarCampo(i, e.target.value)} rows={5} placeholder={`Roteiro ${i + 1}…`}
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#0a1520] p-3 pr-8 text-sm outline-none focus:border-fuchsia-300/60" />
                {campos.length > 1 && <button type="button" onClick={() => setCampos((x) => x.filter((_, j) => j !== i))} title="Tirar este roteiro" className="absolute right-2 top-2 text-white/40 hover:text-rose-300"><X className="h-4 w-4" /></button>}
                {c.trim() && c.trim().length < 20 && <p className="mt-0.5 text-[11px] text-amber-300">Muito curto para ser um roteiro.</p>}
              </div>
            ))}
            <button type="button" onClick={() => setCampos((c) => [...c, ""])} className="flex items-center gap-1 text-xs text-fuchsia-200 hover:underline"><Plus className="h-3.5 w-3.5" />Adicionar roteiro</button>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={() => setAberto(false)} className="rounded-full px-4 py-2 text-sm text-white/70 hover:bg-white/10">Cancelar</button>
            <button type="button" disabled={!validos.length || enviando} onClick={() => void enviar()} className="inline-flex items-center gap-2 rounded-full bg-fuchsia-500 px-5 py-2 text-sm font-semibold text-white hover:bg-fuchsia-400 disabled:opacity-40">{enviando && <Loader2 className="h-4 w-4 animate-spin" />}Gerar {validos.length > 1 ? `${validos.length} vídeos` : "vídeo"}</button>
          </div>
        </DialogContent>
      </Dialog>

    </>
  );
}
