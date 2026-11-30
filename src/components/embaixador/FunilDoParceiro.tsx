// Abas "Funil" e "Ao vivo" do embaixador (30/11/2026, Davi: "preciso que tenha aquela minha visualização"): as MESMAS telas do
// painel do quiz, alimentadas pela função embaixador_funil, que só devolve o quiz dele. Robôs da Meta ficam fora das contas.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { montarPassos, rotuloDoPasso, type EstruturaQuiz } from "@/lib/quiz/quiz";
import { calcularPainel, estadoDosLeads, resumoConversao, type EstadoCompra, type EventoQuiz, type LeadQuiz, type PassoInfo, type VendaPlataforma } from "@/lib/quiz/painel";
import { separarRobos } from "@/lib/quiz/robos";
import { foneBr } from "@/lib/whatsapp/ficha";
import { FunilCompleto, Metricas } from "@/components/quiz/PainelQuiz";
import { AoVivoQuiz, type BuscaAoVivo } from "@/components/quiz/AoVivoQuiz";
import { ChamarLead } from "@/components/quiz/ChamarLead";
import type { EventoAoVivo } from "@/lib/quiz/aoVivo";

const db = supabase as unknown as SupabaseClient;
const DIA_MS = 86_400_000;
const PERIODOS = [["hoje", "Hoje"], ["ontem", "Ontem"], [7, "7 dias"], [14, "14 dias"], [30, "30 dias"], [0, "Tudo"]] as const;
type Periodo = (typeof PERIODOS)[number][0] | { de: string; ate: string };
interface Dados { estrutura: EstruturaQuiz | null; eventos: EventoQuiz[]; leads: LeadQuiz[]; vendas: VendaPlataforma[] }

export function FunilDoParceiro({ aoVivo, codigo, nome, onChamar }: { aoVivo: boolean; codigo: string; nome: string; onChamar?: (chave: string) => void }) {
  const [dados, setDados] = useState<Dados | null | undefined>(undefined);
  const [estrutura, setEstrutura] = useState<EstruturaQuiz | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>(7);
  const [vista, setVista] = useState<"metricas" | "funil">("metricas");
  const [contarRobos, setContarRobos] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let vivo = true;
    const ler = async () => {
      const { data, error } = await db.rpc("embaixador_funil");
      if (!vivo) return;
      if (error) { setErro(true); return; }
      setErro(false);
      const d = data as Dados | null;
      setDados(d);
      if (d?.estrutura) setEstrutura(d.estrutura);
    };
    void ler();
    const t = window.setInterval(() => { if (!document.hidden) void ler(); }, 60_000);
    return () => { vivo = false; window.clearInterval(t); };
  }, []);

  const buscar = useCallback<BuscaAoVivo>(async (desde) => {
    const { data, error } = await db.rpc("embaixador_funil", { p_desde: desde });
    const d = data as Dados | null;
    if (error || !d) return { eventos: null, contatos: null };
    return { eventos: d.eventos as unknown as EventoAoVivo[], contatos: d.leads.map((l) => ({ sessao: l.sessao ?? null, nome: l.nome ?? null, email: l.email ?? null, whatsapp: l.whatsapp ?? null })) };
  }, []);

  const filtrado = useMemo(() => (dados ? separarRobos(dados.eventos) : null), [dados]);
  const eventos = useMemo(() => (dados ? (contarRobos ? dados.eventos : filtrado!.limpos) : []), [dados, filtrado, contarRobos]);
  const leads = useMemo(() => dados?.leads ?? [], [dados]);
  const passos = useMemo<PassoInfo[]>(() => {
    if (!estrutura) return [];
    return montarPassos(estrutura, estrutura.captura?.ativa !== false && !!estrutura.captura?.pedir?.length)
      .map((p) => ({ rotulo: rotuloDoPasso(estrutura, p), tipo: p.tipo, livros: p.tipo === "tela" && estrutura.telas?.[p.indice]?.tipo === "curtir_livros" }));
  }, [estrutura]);
  const perguntas = useMemo(() => (estrutura?.perguntas ?? []).map((q) => q.texto), [estrutura]);
  const janela = useMemo<{ de: number; ate: number } | null>(() => {
    if (periodo === "ontem") { const h = new Date(); h.setHours(0, 0, 0, 0); return { de: h.getTime() - DIA_MS, ate: h.getTime() }; }
    if (typeof periodo === "object") { const de = new Date(`${periodo.de}T00:00:00`).getTime(); return { de, ate: de + DIA_MS }; }
    return null;
  }, [periodo]);
  const dias = useMemo(() => {
    if (janela) return (janela.ate - janela.de) / DIA_MS;
    if (periodo === "hoje") { const i = new Date(); i.setHours(0, 0, 0, 0); return Math.max(0.01, (Date.now() - i.getTime()) / DIA_MS); }
    return periodo as number;
  }, [periodo, janela, eventos]);   // eslint-disable-line react-hooks/exhaustive-deps
  const painel = useMemo(() => (dados ? calcularPainel({ passos, eventos, leads, dias: janela ? 0 : dias, de: janela?.de, ate: janela?.ate, pulouIntro: !!estrutura?.intro?.pular }) : null), [dados, passos, eventos, leads, dias, janela, estrutura]);
  const estados = useMemo(() => (dados ? estadoDosLeads(leads, eventos, dados.vendas) : new Map<string, EstadoCompra>()), [dados, leads, eventos]);
  const conversao = useMemo(() => resumoConversao(leads, estados, janela ? 0 : dias, undefined, janela ?? undefined), [leads, estados, dias, janela]);
  const afiliados = useMemo(() => new Map([[codigo.toLowerCase(), nome]]), [codigo, nome]);

  const chamar = useCallback((telefone: string) => {
    const chave = foneBr(telefone);
    if (onChamar && chave) onChamar(chave);
    else toast.info("Para falar com a pessoa, use o telefone dela na aba Leads.");
  }, [onChamar]);

  const aviso = (t: string) => <p className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">{t}</p>;
  if (erro && !dados) return aviso("Não consegui carregar os números agora. Tente de novo em instantes.");
  if (dados === undefined) return <div className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>;
  if (!dados || !painel || !estrutura) return aviso("Seu quiz ainda não foi criado. Peça ao dono do projeto.");

  const de = janela ? janela.de : dias ? Date.now() - dias * DIA_MS : 0;
  const robos = (filtrado?.robos ?? []).filter((r) => r.t >= de && (!janela || r.t < janela.ate)).length;

  return (
    <ChamarLead.Provider value={chamar}>
      <div className="dark space-y-4 rounded-2xl bg-[#060a12] p-3 text-foreground sm:p-4">
        {aoVivo ? <AoVivoQuiz quizId="" buscar={buscar} passos={passos} leads={leads} estados={estados} nomesAfiliados={afiliados} /> : <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl border border-white/10 bg-[#0a1520] p-1 text-sm">
              {([["metricas", "Visão geral"], ["funil", "Funil completo"]] as const).map(([v, r]) => (
                <button key={v} type="button" onClick={() => setVista(v)} className={cn("rounded-xl px-3.5 py-1.5", vista === v ? "bg-cyan-400/10 font-semibold text-cyan-200" : "text-white/60 hover:text-white")}>{r}</button>))}
            </div>
            <div className="ml-auto flex flex-wrap rounded-full border border-white/10 bg-[#0a1520] p-0.5 text-xs">
              {PERIODOS.map(([d, r]) => <button key={r} type="button" onClick={() => setPeriodo(d)} className={cn("rounded-full px-3 py-1", periodo === d ? "bg-cyan-400/15 font-semibold text-cyan-200" : "text-white/55 hover:text-white")}>{r}</button>)}
              {typeof periodo === "object" && <span className="rounded-full bg-cyan-400/15 px-3 py-1 font-semibold text-cyan-200">{periodo.de.split("-").reverse().join("/")}</span>}
            </div>
          </div>
          {robos > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0a1520] px-3 py-2 text-xs text-white/60">
              <span className="flex-1">🤖 {robos} {robos === 1 ? "visita" : "visitas"} com cara de robô da Meta neste período {contarRobos ? "estão entrando nas contas." : "ficaram fora das contas."} Chegam com “+” no nome da campanha e não passam da primeira tela.</span>
              <button type="button" onClick={() => setContarRobos((v) => !v)} className="rounded-full border border-white/15 px-3 py-1 text-white/80 hover:bg-white/5">{contarRobos ? "Tirar os robôs" : "Contar mesmo assim"}</button>
            </div>
          )}
          {vista === "funil" ? <FunilCompleto painel={painel} />
            : <Metricas janela={janela} alteracoes={[]} onDia={(d) => setPeriodo({ de: d, ate: d })} painel={painel} leads={leads} dias={dias} perguntas={perguntas} conversao={conversao} ondeAbordar="pelo WhatsApp"
                onFunil={() => setVista("funil")} onLeads={() => toast.info("A lista completa está na aba Leads, no topo.")} onQuentes={() => toast.info("A lista completa está na aba Leads, no topo.")}
                onStatus={() => toast.info("O status do lead é mudado pelo dono do projeto.")} />}
        </>}
      </div>
    </ChamarLead.Provider>
  );
}
