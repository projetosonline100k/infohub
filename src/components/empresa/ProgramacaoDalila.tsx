import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clapperboard, ExternalLink, GalleryHorizontal, Loader2, Pencil, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { ProgramarCarrossel, SemInstagram, carregarAgenda, instagramDoProjeto, type ItemAgenda } from "./ProgramarCarrossel";
import { ProgramarReel } from "./ProgramarReel";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { diaLocal } from "@/lib/empresa/programacao";
import { toast } from "sonner";

const db = supabase as unknown as SupabaseClient;
interface Post {
  tipo: "carrossel" | "reel"; id: string; titulo: string; status: string; quando: string | null;
  tarefaId: string | null; pelaDalila: boolean; capa: string | null; permalink: string | null;
}
/** Aprovado e ainda sem dia: vídeo sendo preparado, pronto para a Dalila escolher, ou com erro. */
interface Entrando { chave: string; titulo: string; texto: string; erro: boolean }

/** Modo "Calendário" da tela de vídeos (30/11, Davi: "só mudar o modo de visualização para ver os dias programados"): o calendário de posts do projeto, o que está programado
 *  (marcando o que a Dalila escolheu sozinha) e o que já saiu. Clicar num post abre a tela de dia, hora e legenda (a mesma de Programados). */
export function ProgramacaoDalila({ clienteId }: { clienteId: string }) {
  // As telas de dia/hora/legenda abrem AQUI dentro (e não na tela da empresa): fechar este painel e abrir outro no mesmo instante deixava a tela travada.
  const [programar, setProgramar] = useState<{ tipo: "carrossel" | "reel"; tarefaId: string } | null>(null);
  const [semanas, setSemanas] = useState(0);   // deslocamento do calendário, em semanas
  const [entrando, setEntrando] = useState<Entrando[]>([]);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [agenda, setAgenda] = useState<ItemAgenda[]>([]);
  const [temInstagram, setTemInstagram] = useState<boolean | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "carrossel" | "reel">("todos");

  const ler = useCallback(async () => {
    const [cars, reels, ag, ig] = await Promise.all([
      db.from("carrosseis").select("id, numero, tema, status, programado_para, publicado_em, paginas, tarefa_data_id, programado_pela_dalila_em, permalink")
        .eq("cliente_id", clienteId).in("status", ["programado", "publicando", "publicado"]).order("programado_para", { ascending: false }).limit(60),
      db.from("reels").select("id, titulo, status, programado_para, publicado_em, tarefa_data_id, programado_pela_dalila_em, permalink")
        .eq("cliente_id", clienteId).in("status", ["programado", "publicando", "publicado"]).order("programado_para", { ascending: false }).limit(60),
      carregarAgenda(clienteId),
      instagramDoProjeto(clienteId),
    ]);
    const lista: Post[] = [
      ...((cars.data || []) as { id: string; numero: number | null; tema: string; status: string; programado_para: string | null; publicado_em: string | null; paginas: string[] | null; tarefa_data_id: string | null; programado_pela_dalila_em: string | null; permalink: string | null }[])
        .map((c) => ({ tipo: "carrossel" as const, id: c.id, titulo: `${c.numero ? `${String(c.numero).padStart(3, "0")} · ` : ""}${c.tema}`, status: c.status, quando: c.publicado_em ?? c.programado_para, tarefaId: c.tarefa_data_id, pelaDalila: !!c.programado_pela_dalila_em, capa: c.paginas?.[0] ?? null, permalink: c.permalink })),
      ...((reels.data || []) as { id: string; titulo: string; status: string; programado_para: string | null; publicado_em: string | null; tarefa_data_id: string | null; programado_pela_dalila_em: string | null; permalink: string | null }[])
        .map((r) => ({ tipo: "reel" as const, id: r.id, titulo: r.titulo, status: r.status, quando: r.publicado_em ?? r.programado_para, tarefaId: r.tarefa_data_id, pelaDalila: !!r.programado_pela_dalila_em, capa: null, permalink: r.permalink })),
    ];
    setPosts(lista); setAgenda(ag); setTemInstagram(!!ig);
    // A caminho da Dalila (16/11, Davi: "o vídeo que acabou de ficar pronto já entrasse na fila da Dalila e eu pudesse ver"): edição em revisão, vídeo sendo preparado, pronto para ela programar.
    const [pre, carsAprov] = await Promise.all([
      db.from("reels").select("id, titulo, status, mensagem").eq("cliente_id", clienteId).in("status", ["preparando", "pronto", "erro"]).order("atualizado_em", { ascending: false }),
      db.from("carrosseis").select("id, numero, tema, status").eq("cliente_id", clienteId).eq("status", "aprovado"),
    ]);
    const reelsPre = (pre.data || []) as { id: string; titulo: string; status: string; mensagem: string | null }[];
    const nova: Entrando[] = [
      ...reelsPre.map((r) => ({ chave: `reel-${r.id}`, titulo: r.titulo, erro: r.status === "erro",
        texto: r.status === "erro" ? (r.mensagem ?? "Deu erro ao preparar o vídeo") : r.status === "pronto" ? "A Dalila escolhe o primeiro dia livre" : (r.mensagem ?? "Preparando o vídeo e a legenda") })),
      ...((carsAprov.data || []) as { id: string; numero: number | null; tema: string }[]).map((c) => ({ chave: `car-${c.id}`, erro: false,
        titulo: `${c.numero ? `${String(c.numero).padStart(3, "0")} · ` : ""}${c.tema}`, texto: "Aprovado: a Dalila escolhe o primeiro dia livre" })),
    ];
    setEntrando(nova);
  }, [clienteId]);
  useEffect(() => {
    void ler();
    const t = window.setInterval(() => { if (!document.hidden) void ler(); }, 20000);
    return () => window.clearInterval(t);
  }, [ler]);
  // Na hora (20/11, Davi: "preciso que ao programar, já apareça"): a Dalila programa sozinha uns minutos depois do Aprovar e o calendário só via
  // na próxima volta de 20 s. Agora qualquer mudança em reel, carrossel ou edição deste projeto recarrega já (agrupada em 0,5 s).
  useEffect(() => {
    let espera = 0;
    const recarregar = () => { window.clearTimeout(espera); espera = window.setTimeout(() => void ler(), 500); };
    const filtro = `cliente_id=eq.${clienteId}`;
    const canal = supabase.channel(`programacao-dalila-${clienteId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "reels", filter: filtro }, recarregar)
      .on("postgres_changes", { event: "*", schema: "public", table: "carrosseis", filter: filtro }, recarregar)
      .subscribe();
    return () => { window.clearTimeout(espera); void supabase.removeChannel(canal); };
  }, [clienteId, ler]);

  const abrirPost = (p: Post) => {
    if (p.status === "programado") {
      if (p.tarefaId) setProgramar({ tipo: p.tipo, tarefaId: p.tarefaId });
      else toast.error("Esse post não tem a tela de data ligada. Peça à Dalila para reprogramar.");
    } else if (p.status === "publicado" && p.permalink) void abrirLinkExterno(p.permalink);
  };
  const hojeDia = diaLocal(new Date());
  const inicioCal = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + semanas * 7); d.setHours(0, 0, 0, 0); return d; })();
  const diasCal = Array.from({ length: 35 }, (_, k) => { const d = new Date(inicioCal); d.setDate(inicioCal.getDate() + k); return d; });
  const videosCal = agenda.filter((a) => a.tipo === "video");

  if (posts === null) return <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin text-white/50" />;

  return (
    <div className="space-y-4">
      {temInstagram === false && <SemInstagram />}
      {entrando.length > 0 && (
        <ul className="space-y-1 rounded-2xl border border-white/10 bg-[#0c1320] px-4 py-3 text-sm" aria-label="Aprovados que ainda não têm dia">
          {entrando.map((e) => <li key={e.chave} className="flex flex-wrap items-center gap-x-2"><span className="min-w-0 flex-1 truncate font-medium" title={e.titulo}>{e.titulo}</span><span className={cn("text-xs", e.erro ? "text-rose-300" : "text-white/55")}>{e.texto}</span></li>)}
        </ul>)}
      <section className="rounded-2xl border border-white/10 bg-[#0c1320] p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="h-5 w-5 text-cyan-300" />Calendário</h3>
          <span className="text-sm text-white/55">{format(diasCal[0], "d MMM", { locale: ptBR })} a {format(diasCal[34], "d MMM yyyy", { locale: ptBR })}</span>
          <div className="ml-auto flex rounded-xl border border-white/10 bg-black/20 p-0.5 text-xs">
            {([["todos", "Todos"], ["carrossel", "Carrosséis"], ["reel", "Reels"]] as const).map(([v, r]) => (
              <button key={v} type="button" onClick={() => setFiltro(v)} className={cn("rounded-lg px-2.5 py-1", filtro === v ? "bg-violet-500 font-semibold text-white" : "text-white/60")}>{r}</button>))}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setSemanas((n) => n - 5)} className="rounded-lg border border-white/15 p-1.5 hover:bg-white/10" title="5 semanas antes"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={() => setSemanas(0)} className="rounded-lg border border-white/15 px-3 py-1 text-xs hover:bg-white/10">Hoje</button>
            <button type="button" onClick={() => setSemanas((n) => n + 5)} className="rounded-lg border border-white/15 p-1.5 hover:bg-white/10" title="5 semanas depois"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase text-white/45">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1.5">
          {diasCal.map((d) => {
            const dia = diaLocal(d);
            const doDia = (posts ?? []).filter((p) => p.quando && diaLocal(new Date(p.quando)) === dia && (filtro === "todos" || p.tipo === filtro))
              .sort((a, b) => (a.quando ?? "").localeCompare(b.quando ?? ""));
            const vids = videosCal.filter((v) => v.dia === dia);
            const passado = dia < hojeDia;
            return (
              <div key={dia} className={cn("flex min-h-[150px] flex-col gap-1 rounded-xl border p-1.5", dia === hojeDia ? "border-sky-400 bg-sky-500/5" : "border-white/10 bg-black/20", passado && !doDia.length && "opacity-50")}>
                <span className={cn("text-xs font-semibold", dia === hojeDia ? "text-sky-300" : "text-white/70")}>{d.getDate()}{d.getDate() === 1 ? ` ${format(d, "MMM", { locale: ptBR })}` : ""}</span>
                {doDia.map((p) => {
                  const podeAbrir = (p.status === "programado" && !!p.tarefaId) || (p.status === "publicado" && !!p.permalink);
                  return (
                    <button key={p.tipo + p.id} type="button" disabled={!podeAbrir} onClick={() => abrirPost(p)}
                      title={`${p.tipo === "carrossel" ? "Carrossel" : "Reel"} · ${p.titulo}${p.quando ? ` · ${format(new Date(p.quando), "HH:mm")}` : ""}${p.status === "programado" ? " — clique para ver e mudar a data" : p.status === "publicado" ? " — publicado: abrir no Instagram" : ""}`}
                      className={cn("flex items-center gap-1.5 rounded-lg border px-1.5 py-1 text-left text-[11px] leading-tight",
                        p.status === "publicado" ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100" : p.status === "publicando" ? "border-amber-400/40 bg-amber-500/10 text-amber-100" : "border-cyan-400/40 bg-cyan-500/10 text-cyan-100",
                        podeAbrir && "hover:brightness-125")}>
                      {p.capa ? <img src={p.capa} alt="" className={cn("h-8 w-6 shrink-0 rounded-sm object-cover", p.status === "publicado" && "opacity-60 grayscale")} />
                        : <span className="flex h-8 w-6 shrink-0 items-center justify-center rounded-sm bg-black/30">{p.tipo === "reel" ? <Clapperboard className="h-3.5 w-3.5" /> : <GalleryHorizontal className="h-3.5 w-3.5" />}</span>}
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.quando ? format(new Date(p.quando), "HH:mm") : ""} {p.titulo}</span>
                        <span className="flex items-center gap-1 text-[10px] opacity-70">{p.status === "publicado" ? <><CheckCircle2 className="h-2.5 w-2.5" />publicado</> : p.status === "publicando" ? "publicando…" : <><Pencil className="h-2.5 w-2.5" />programado</>}{p.pelaDalila && p.status === "programado" && <Sparkles className="h-2.5 w-2.5 text-pink-300" />}{p.status === "publicado" && p.permalink && <ExternalLink className="h-2.5 w-2.5" />}</span></span>
                    </button>);
                })}
                {vids.map((v, k) => <span key={k} className="truncate rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-200" title={v.titulo}>▶ {v.titulo}</span>)}
                {!passado && !doDia.length && !vids.length && <span className="mt-auto text-[10px] text-emerald-400/80">livre</span>}
              </div>);
          })}
        </div>
        <p className="mt-2 text-[11px] text-white/40">Azul = programado (clique para ver o vídeo e mudar dia, hora ou legenda) · verde = publicado (clique abre no Instagram) · ✨ = a Dalila escolheu o dia · ▶ = vídeo com data no cronograma.</p>
      </section>
      <ProgramarCarrossel tarefaId={programar?.tipo === "carrossel" ? programar.tarefaId : null} onFechar={() => { setProgramar(null); void ler(); }} />
      <ProgramarReel tarefaId={programar?.tipo === "reel" ? programar.tarefaId : null} onFechar={() => { setProgramar(null); void ler(); }} />
    </div>
  );
}
