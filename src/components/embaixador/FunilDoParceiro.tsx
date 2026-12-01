// Abas "Funil" e "Ao vivo" do embaixador (30/11/2026, Davi: "preciso que tenha aquela minha visualização"): as MESMAS telas do
// painel do quiz, alimentadas pela função embaixador_funil, que só devolve o quiz dele. Robôs da Meta ficam fora das contas.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2, RefreshCw } from "lucide-react";
import { VendasUtm, type FonteInvestimento } from "@/components/quiz/VendasUtm";
import type { VendaUtm } from "@/lib/quiz/vendasUtm";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { montarPassos, rotuloDoPasso, type EstruturaQuiz } from "@/lib/quiz/quiz";
import { calcularPainel, estadoDosLeads, resumoConversao, type EstadoCompra, type EventoQuiz, type LeadQuiz, type PassoInfo, type StatusLead, type VendaPlataforma } from "@/lib/quiz/painel";
import { separarRobos } from "@/lib/quiz/robos";
import { foneBr } from "@/lib/whatsapp/ficha";
import { FunilCompleto, Leads, Metricas, Respostas } from "@/components/quiz/PainelQuiz";
import { AoVivoQuiz, type BuscaAoVivo } from "@/components/quiz/AoVivoQuiz";
import { ChamarLead } from "@/components/quiz/ChamarLead";
import { DonoDoLead } from "@/components/quiz/SeloDoLead";
import type { EventoAoVivo } from "@/lib/quiz/aoVivo";

const db = supabase as unknown as SupabaseClient;
const DIA_MS = 86_400_000;
const PERIODOS = [["hoje", "Hoje"], ["ontem", "Ontem"], [7, "7 dias"], [14, "14 dias"], [30, "30 dias"], [0, "Tudo"]] as const;
type Periodo = (typeof PERIODOS)[number][0] | { de: string; ate: string };
interface Dados { estrutura: EstruturaQuiz | null; eventos: EventoQuiz[]; leads: LeadQuiz[]; vendas: VendaPlataforma[] }

export type AbaDoPainel = "metricas" | "aovivo" | "leads" | "vendas" | "respostas" | "funil";

const investimento: FonteInvestimento = {
  ler: async () => ((await db.rpc("embaixador_investimentos")).data ?? []) as { chave: string; valor: number }[],
  salvar: async (p_chave, p_valor) => !(await db.rpc("embaixador_investimento_salvar", { p_chave, p_valor })).error,
};

export function FunilDoParceiro({ aba, irPara, codigo, nome, onChamar }: { aba: AbaDoPainel; irPara: (a: AbaDoPainel) => void; codigo: string; nome: string; onChamar?: (chave: string) => void }) {
  const [dados, setDados] = useState<Dados | null | undefined>(undefined);
  const [estrutura, setEstrutura] = useState<EstruturaQuiz | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>(7);
  const soLeads = aba === "leads";
  const [escolhendoData, setEscolhendoData] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [volta, setVolta] = useState(0);
  const [contarRobos, setContarRobos] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let vivo = true;
    const ler = async () => {
      setCarregando(true);
      const { data, error } = await db.rpc("embaixador_funil");
      if (!vivo) return;
      setCarregando(false);
      if (error) { setErro(true); return; }
      setErro(false);
      const d = data as Dados | null;
      setDados(d);
      if (d?.estrutura) setEstrutura(d.estrutura);
    };
    void ler();
    const t = window.setInterval(() => { if (!document.hidden) void ler(); }, soLeads ? 15_000 : 60_000);
    return () => { vivo = false; window.clearInterval(t); };
  }, [soLeads, volta]);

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
  const donos = useMemo(() => ({ nomes: afiliados, souEu: true }), [afiliados]);
  const minhaOrigem = useMemo(() => new Map([[codigo.toLowerCase(), `🤝 ${nome}`]]), [codigo, nome]);

  // O telefone abre a conversa só quando o contato é dele (quem já era do projeto continua só com o dono).
  const chamar = useCallback((telefone: string) => {
    const chave = foneBr(telefone);
    if (!onChamar || !chave) { toast.info("O WhatsApp do projeto não está liberado na sua conta."); return; }
    void db.rpc("embaixador_wa_conversas").then(({ data }) => {
      if (((data ?? []) as { chave: string }[]).some((c) => c.chave === chave)) onChamar(chave);
      else toast.info("Esse número já era do projeto antes: a conversa fica com o dono.");
    });
  }, [onChamar]);

  const mudarStatus = async (l: LeadQuiz, status: StatusLead) => {
    const trocar = (s: StatusLead) => setDados((d) => (d ? { ...d, leads: d.leads.map((x) => (x.id === l.id ? { ...x, status: s } : x)) } : d));
    trocar(status);
    const { error } = await db.rpc("embaixador_lead_status", { p_id: l.id, p_status: status });
    if (error) { trocar(l.status); toast.error("Não consegui mudar o status"); }
  };

  const aviso = (t: string) => <p className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">{t}</p>;
  if (erro && !dados) return aviso("Não consegui carregar os números agora. Tente de novo em instantes.");
  if (dados === undefined) return <div className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>;
  if (!dados || !painel || !estrutura) return aviso("Seu quiz ainda não foi criado. Peça ao dono do projeto.");

  const de = janela ? janela.de : dias ? Date.now() - dias * DIA_MS : 0;
  const robos = (filtrado?.robos ?? []).filter((r) => r.t >= de && (!janela || r.t < janela.ate)).length;

  const comPeriodo = aba !== "aovivo";
  return (
    <DonoDoLead.Provider value={donos}>
    <ChamarLead.Provider value={chamar}>
      <div className="dark space-y-4 text-foreground">
        {comPeriodo && (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <div className="flex flex-wrap rounded-full border border-white/10 bg-[#0a1520] p-0.5 text-xs">
              {PERIODOS.map(([d, r]) => <button key={r} type="button" onClick={() => { setPeriodo(d); setEscolhendoData(false); }} className={cn("rounded-full px-3 py-1", periodo === d ? "bg-cyan-400/15 font-semibold text-cyan-200" : "text-white/55 hover:text-white")}>{r}</button>)}
              <button type="button" onClick={() => setEscolhendoData((v) => !v)} className={cn("rounded-full px-3 py-1", typeof periodo === "object" || escolhendoData ? "bg-cyan-400/15 font-semibold text-cyan-200" : "text-white/55 hover:text-white")}>Datas</button>
            </div>
            {escolhendoData && <input type="date" aria-label="Dia" value={typeof periodo === "object" ? periodo.de : ""} onChange={(ev) => { const v = ev.target.value; if (v) setPeriodo({ de: v, ate: v }); }} className="rounded-full border border-cyan-400/30 bg-[#0a1520] px-3 py-1 text-xs text-white/70 [color-scheme:dark]" />}
            <button type="button" onClick={() => setVolta((v) => v + 1)} title="Atualizar agora" className="rounded-full border border-white/10 p-2 text-white/60 hover:text-white"><RefreshCw className={cn("h-3.5 w-3.5", carregando && "animate-spin")} /></button>
          </div>
        )}
        {(aba === "metricas" || aba === "funil") && robos > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0a1520] px-3 py-2 text-xs text-white/60">
            <span className="flex-1">🤖 {robos} {robos === 1 ? "visita" : "visitas"} com cara de robô da Meta neste período {contarRobos ? "estão entrando nas contas." : "ficaram fora das contas."} Chegam com “+” no nome da campanha e não passam da primeira tela.</span>
            <button type="button" onClick={() => setContarRobos((v) => !v)} className="rounded-full border border-white/15 px-3 py-1 text-white/80 hover:bg-white/5">{contarRobos ? "Tirar os robôs" : "Contar mesmo assim"}</button>
          </div>
        )}
        {aba === "metricas" && <Metricas janela={janela} alteracoes={[]} onDia={(d) => { setPeriodo({ de: d, ate: d }); setEscolhendoData(true); }} painel={painel} leads={leads} dias={dias} perguntas={perguntas} conversao={conversao} ondeAbordar="no X1"
          onFunil={() => irPara("funil")} onLeads={() => irPara("leads")} onQuentes={() => irPara("leads")} onStatus={(l, s) => void mudarStatus(l, s)} />}
        {aba === "aovivo" && <AoVivoQuiz quizId="" buscar={buscar} passos={passos} leads={leads} estados={estados} nomesAfiliados={minhaOrigem} />}
        {aba === "leads" && <Leads leads={leads} estados={estados} perguntas={perguntas} eventos={eventos} passos={passos} perfis={estrutura.perfis.map((p) => ({ id: p.id, nome: p.nome }))} onStatus={(l, s) => void mudarStatus(l, s)} nomesAfiliados={minhaOrigem} />}
        {aba === "vendas" && <VendasUtm quizId="" fonte={investimento} eventos={eventos} leads={leads} vendas={dados.vendas as VendaUtm[]} dias={dias} />}
        {aba === "respostas" && <Respostas leads={leads} />}
        {aba === "funil" && <FunilCompleto painel={painel} />}
      </div>
    </ChamarLead.Provider>
    </DonoDoLead.Provider>
  );
}
