import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { paginar } from "@/lib/quiz/paginar";
import { origemDoLead } from "@/lib/quiz/origem";
import { haQuanto, juntarEventos, visitantes, type EventoAoVivo, type Visitante } from "@/lib/quiz/aoVivo";
import type { EstadoCompra, LeadQuiz, PassoInfo } from "@/lib/quiz/painel";
import { separarRobos } from "@/lib/quiz/robos";

const db = supabase as unknown as SupabaseClient;
const DE_QUANTO_EM_QUANTO = 3_000;
const meiaNoite = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** De onde vêm os dados do "ao vivo" quando não é o dono lendo as tabelas (o embaixador usa uma função do banco). */
export type BuscaAoVivo = (desde: string) => Promise<{ eventos: EventoAoVivo[] | null; contatos: { sessao: string | null; nome: string | null; email: string | null; whatsapp: string | null }[] | null }>;

/** Busca os eventos de hoje e depois, a cada 3 s, só o que é novo. Com a janela escondida, não consulta. */
export function AoVivoQuiz({ quizId, passos, leads, estados, nomesAfiliados, buscar: buscarFora }: { buscar?: BuscaAoVivo; quizId: string; passos: PassoInfo[]; leads: LeadQuiz[]; estados: Map<string, EstadoCompra>; nomesAfiliados: Map<string, string> }) {
  const [eventos, setEventos] = useState<EventoAoVivo[] | null>(null);
  const [contatos, setContatos] = useState<Map<string, string>>(new Map());   // sessão → nome de quem já deixou o contato
  const [agora, setAgora] = useState(Date.now());
  const [falhou, setFalhou] = useState(false);
  const hoje = meiaNoite(agora);

  useEffect(() => {
    let vivo = true, buscando = false, acumulado: EventoAoVivo[] = [], ultimo = hoje;
    setEventos(null);
    const buscar = async () => {
      if (buscando || (document.hidden && acumulado.length)) return;
      buscando = true;
      const desde = new Date(Math.max(hoje, ultimo - 15_000)).toISOString();   // volta 15 s: evento que gravou atrasado não se perde
      let erroNosEventos = false;   // o paginar não devolve o erro: guardado aqui, para não mostrar "ninguém entrou" quando a consulta falhou
      let e: { data: EventoAoVivo[] }, l: { data: unknown; error: unknown };
      if (buscarFora) {
        const r = await buscarFora(desde).catch(() => ({ eventos: null, contatos: null }));
        if (!r.eventos) erroNosEventos = true;
        e = { data: r.eventos ?? [] };
        l = { data: r.contatos, error: r.contatos ? null : true };
      } else {
        [e, l] = await Promise.all([
          paginar<EventoAoVivo>(async (de, ate) => {
            const r = await db.from("quiz_eventos").select("sessao, tipo, passo, criado_em, utm").eq("quiz_id", quizId).gte("criado_em", desde).order("criado_em").order("id").range(de, ate);
            if (r.error) erroNosEventos = true;
            return { data: r.data as EventoAoVivo[] | null };
          }),
          db.from("quiz_respostas").select("sessao, nome, email, whatsapp").eq("quiz_id", quizId).gte("criada_em", new Date(hoje).toISOString()).limit(1000),
        ]);
      }
      buscando = false;
      if (!vivo) return;
      setFalhou(erroNosEventos || !!l.error);
      if (erroNosEventos) return;
      const novos = e.data;
      for (const n of novos) ultimo = Math.max(ultimo, Date.parse(n.criado_em));
      acumulado = juntarEventos(acumulado, novos);
      setEventos(acumulado);
      if (l.data) setContatos(new Map((l.data as { sessao: string | null; nome: string | null; email: string | null; whatsapp: string | null }[]).flatMap((x) => (x.sessao ? [[x.sessao, x.nome || x.email || x.whatsapp || ""] as [string, string]] : []))));
    };
    void buscar();
    const t = window.setInterval(() => void buscar(), DE_QUANTO_EM_QUANTO);
    return () => { vivo = false; window.clearInterval(t); };
  }, [quizId, hoje, buscarFora]);

  useEffect(() => { const t = window.setInterval(() => setAgora(Date.now()), 1000); return () => window.clearInterval(t); }, []);

  const lista = useMemo(() => (eventos ? visitantes(separarRobos(eventos).limpos, hoje, agora) : null), [eventos, hoje, agora]);
  const compraram = useMemo(() => new Set(leads.filter((l) => l.sessao && estados.get(l.id)?.compra).map((l) => l.sessao as string)), [leads, estados]);
  if (!lista) return <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-white/50" /></div>;
  return (
    <>
      {falhou && <p className="mb-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Não consegui atualizar agora. Estou tentando de novo.</p>}
      <QuadroAoVivo lista={lista} passos={passos} agora={agora} nome={(s) => contatos.get(s)} comprou={(s) => compraram.has(s)} origem={(v) => origemDoLead(v.utm, nomesAfiliados).rotulo} />
    </>
  );
}

export function QuadroAoVivo({ lista, passos, agora, nome, comprou, origem }: {
  lista: Visitante[]; passos: PassoInfo[]; agora: number; nome: (sessao: string) => string | undefined; comprou: (sessao: string) => boolean; origem: (v: Visitante) => string;
}) {
  const [soAgora, setSoAgora] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const online = lista.filter((v) => v.aoVivo).length;
  const ultimaTela = Math.max(1, passos.length - 1);
  const rotulo = (p: number) => (p === 0 ? "Abertura" : passos[p]?.rotulo ?? `Tela ${p}`);
  const mostrar = soAgora ? lista.filter((v) => v.aoVivo) : lista;
  return (
    <section className="rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-[#0c1b27] to-[#08121c] p-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <p className="flex items-center gap-2 text-lg font-bold text-white">
          <span className="relative flex h-3 w-3">{online > 0 && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}<span className={cn("relative inline-flex h-3 w-3 rounded-full", online ? "bg-emerald-400" : "bg-white/25")} /></span>
          {online} {online === 1 ? "pessoa" : "pessoas"} no quiz agora
        </p>
        <p className="text-sm text-white/55">Hoje: entraram {lista.length} · terminaram {lista.filter((v) => v.terminou).length} · foram ao checkout {lista.filter((v) => v.checkout).length}</p>
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-white/70"><input type="checkbox" checked={soAgora} onChange={(e) => setSoAgora(e.target.checked)} />Mostrar só quem está agora</label>
      </div>
      {mostrar.length === 0 ? <p className="py-10 text-center text-sm text-white/45">{soAgora ? "Ninguém no quiz neste momento." : "Ninguém entrou hoje ainda. Quando alguém abrir o quiz, aparece aqui sozinho."}</p> : (
        <ul className="mt-3 max-h-[65vh] space-y-2 overflow-y-auto pr-1">
          {mostrar.map((v) => {
            const comprado = comprou(v.sessao);
            const posicao = Math.min(100, (v.passo / ultimaTela) * 100);
            const estado = comprado ? { t: "Comprou", c: "border-emerald-400/60 bg-emerald-500/15 text-emerald-200" }
              : v.checkout ? { t: "Foi ao checkout", c: "border-amber-400/60 bg-amber-500/15 text-amber-200" }
              : v.aoVivo ? { t: "No quiz agora", c: "border-cyan-300/60 bg-cyan-400/15 text-cyan-100" }
              : v.terminou ? { t: "Terminou", c: "border-violet-400/50 bg-violet-500/15 text-violet-200" }
              : { t: "Parou", c: "border-white/15 bg-white/5 text-white/50" };
            return (
              <li key={v.sessao} className={cn("rounded-xl border bg-black/25 p-3", v.aoVivo ? "border-cyan-300/40" : "border-white/10")}>
                <button type="button" onClick={() => setAberto(aberto === v.sessao ? null : v.sessao)} className="block w-full text-left">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold tabular-nums text-cyan-300">#{v.numero}</span>
                    <span className="text-sm font-semibold text-white">{nome(v.sessao) || "Visitante"}</span>
                    <span className="text-xs text-white/45">entrou {format(v.entrou, "HH:mm")} · {origem(v)}</span>
                    <span className={cn("ml-auto rounded-full border px-2.5 py-0.5 text-xs font-medium", estado.c)}>{estado.t}</span>
                  </span>
                  <span className="relative mt-3 block h-1.5 rounded-full bg-white/10" aria-hidden>
                    <span className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-700", comprado ? "bg-emerald-400" : v.aoVivo ? "bg-cyan-300" : "bg-white/30")} style={{ width: `${posicao}%` }} />
                    <span className={cn("absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#08121c] transition-all duration-700", comprado ? "bg-emerald-300" : v.aoVivo ? "bg-cyan-200 shadow-[0_0_12px_rgba(103,232,249,0.9)]" : "bg-white/50")} style={{ left: `${posicao}%` }} />
                  </span>
                  <span className="mt-2 flex items-center gap-2 text-xs">
                    <span className="shrink-0 tabular-nums text-white/45">Tela {v.passo} de {ultimaTela}</span>
                    {/* a chave troca quando a pessoa avança: o texto novo entra animado */}
                    <span key={v.passo} className="min-w-0 flex-1 truncate text-white/85 animate-in fade-in slide-in-from-left-3 duration-500" title={rotulo(v.passo)}>{rotulo(v.passo)}</span>
                    <span className="shrink-0 tabular-nums text-white/45">{haQuanto(agora - v.ultimo)}</span>
                  </span>
                </button>
                {aberto === v.sessao && (
                  <ol className="mt-2 grid gap-x-6 gap-y-1 border-t border-white/10 pt-2 text-xs sm:grid-cols-2">
                    {v.caminho.length === 0 && <li className="text-white/45">Ainda não saiu da abertura.</li>}
                    {v.caminho.map((c) => <li key={c.passo} className="flex gap-2"><span className="tabular-nums text-white/45">{format(c.em, "HH:mm:ss")}</span><span className="truncate text-white/75" title={rotulo(c.passo)}>{rotulo(c.passo)}</span></li>)}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-white/40">Atualiza sozinho a cada 3 segundos. Clique numa pessoa para ver o horário de cada tela. “No quiz agora” = avançou nos últimos 2 minutos. O nome só aparece depois que ela deixa o contato. Mostra os visitantes de hoje.</p>
    </section>
  );
}
