import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { Check, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/auth/AuthProvider";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIdentidadeResponsavel } from "@/hooks/useIdentidadeResponsavel";
import { filtrarPorResponsavel, type FiltroResponsavel } from "@/lib/atividades/filtroResponsavel";
import { criarAtividade } from "@/lib/atividades/criarAtividade";
import { excluirAtividade } from "@/lib/atividades/excluirAtividade";
import {
  chaveDia, dataLocal, diaDaColuna, diaDaTarefa, diasDeAtraso, etapaDaTarefa, inicioDaSemana, mudancaDeEtapa,
  type Etapa, type EtapaKanban,
} from "@/lib/atividades/semana";
import { AtividadeDetailPanel } from "./AtividadeDetailPanel";
import { ResponsavelAvatares } from "./ResponsavelAvatares";

// Kanban de todos os projetos (30/11, Davi): quatro etapas e, em cima, os projetos que entram no quadro
// (dá para marcar vários; nenhum marcado = todos). Arrastar muda a etapa; o dia da tarefa continua o mesmo.

interface Tarefa {
  id: string; titulo: string; cliente_id: string | null; status: string; concluida: boolean; data_vencimento: string | null;
  concluida_em: string | null; timer_iniciado_em: string | null; progresso: number | null; situacao: string | null;
  responsavel_nome: string | null; prioridade: string; user_id: string | null; ordem: number | null; etapa: Etapa | null;
}
interface Coluna { cliente_id: string | null; status_key: string; nome: string; eh_conclusao: boolean; ordem: number }
interface Projeto { id: string; nome_especialista: string }
type Quando = "tudo" | "hoje" | "semana" | "semdata";

const ETAPAS: { id: EtapaKanban; nome: string; ponto: string }[] = [
  { id: "afazer", nome: "A fazer", ponto: "bg-muted-foreground/50" },
  { id: "andamento", nome: "Em andamento", ponto: "bg-blue-500" },
  { id: "revisao", nome: "Em revisão", ponto: "bg-purple-500" },
  { id: "concluida", nome: "Concluídas", ponto: "bg-emerald-500" },
];
const CORES_PROJETO = ["bg-yellow-400", "bg-red-500", "bg-sky-500", "bg-pink-400", "bg-orange-500", "bg-emerald-500", "bg-violet-500", "bg-teal-500"];
const PESSOAL = "pessoal";
const POR_VEZ = 25;
const DIAS_CONCLUIDAS = 7;
const CHAVE_PROJETOS = "atividades-kanban:projetos";
const CHAVE_QUANDO = "atividades-kanban:quando";

const lerProjetos = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(CHAVE_PROJETOS) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};
const lerQuando = (): Quando => {
  try { const v = localStorage.getItem(CHAVE_QUANDO); return v === "hoje" || v === "semana" || v === "semdata" ? v : "tudo"; } catch { return "tudo"; }
};
const guardar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };

export function KanbanGeral({ filtroResponsavel }: { filtroResponsavel: FiltroResponsavel }) {
  const { user } = useAuth();
  const meusNomes = useIdentidadeResponsavel();
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [colunas, setColunas] = useState<Coluna[]>([]);
  const [projetos, setProjetos] = useState<Projeto[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [marcados, setMarcados] = useState<string[]>(lerProjetos);
  const [quando, setQuando] = useState<Quando>(lerQuando);
  const [limite, setLimite] = useState<Record<string, number>>({});
  const [nova, setNova] = useState<{ etapa: Etapa; titulo: string; projeto: string } | null>(null);
  const [salvandoNova, setSalvandoNova] = useState(false);
  const [aberta, setAberta] = useState<{ atividade: Record<string, unknown>; colunas: Coluna[] } | null>(null);
  const hoje = useMemo(() => new Date(), []);

  const carregar = useCallback(async () => {
    const [a, c, p] = await Promise.all([
      supabase.from("atividades")
        .select("id, titulo, cliente_id, status, concluida, data_vencimento, concluida_em, timer_iniciado_em, progresso, situacao, responsavel_nome, prioridade, user_id, ordem, etapa")
        .is("deleted_at", null).order("data_vencimento", { ascending: true, nullsFirst: false }).limit(3000),
      supabase.from("colunas_atividade").select("cliente_id, status_key, nome, eh_conclusao, ordem").order("ordem"),
      supabase.from("clientes").select("id, nome_especialista").eq("arquivado", false).order("nome_especialista"),
    ]);
    if (a.error || c.error || p.error) { toast.error("Não consegui carregar as atividades"); setCarregando(false); return; }
    setTarefas((a.data ?? []) as unknown as Tarefa[]);
    setColunas((c.data ?? []) as Coluna[]);
    setProjetos((p.data ?? []) as Projeto[]);
    setCarregando(false);
  }, []);

  useEffect(() => {
    void carregar();
    window.addEventListener("focus", carregar);
    if (!user) return () => window.removeEventListener("focus", carregar);
    const canal = supabase.channel(`atividades-kanban-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "atividades", filter: `user_id=eq.${user.id}` }, () => void carregar())
      .subscribe();
    return () => { window.removeEventListener("focus", carregar); void supabase.removeChannel(canal); };
  }, [carregar, user]);

  const nomeProjeto = (id: string | null) => (id ? projetos.find((p) => p.id === id)?.nome_especialista ?? "Projeto" : "Pessoal");
  const corProjeto = (id: string | null) => (id ? CORES_PROJETO[Math.max(0, projetos.findIndex((p) => p.id === id)) % CORES_PROJETO.length] : "bg-slate-400");
  const colunasDe = useCallback((cliente: string | null) => colunas.filter((c) => c.cliente_id === cliente), [colunas]);

  // Tarefas de projetos ativos, já com a etapa e o dia; o filtro de pessoa vem do topo da página.
  const base = useMemo(() => {
    const ativos = new Set(projetos.map((p) => p.id));
    const r = filtrarPorResponsavel(tarefas.filter((t) => !t.cliente_id || ativos.has(t.cliente_id)), filtroResponsavel, meusNomes, user?.id);
    const desde = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - DIAS_CONCLUIDAS + 1);
    return r.map((t) => {
      const coluna = colunas.find((c) => c.cliente_id === t.cliente_id && c.status_key === t.status);
      return { ...t, dia: diaDaTarefa(t, coluna, hoje), onde: etapaDaTarefa(t, coluna, hoje) };
    }).filter((t) => t.onde !== "concluida" || (!!t.concluida_em && new Date(t.concluida_em) >= desde));
  }, [tarefas, projetos, colunas, filtroResponsavel, meusNomes, user?.id, hoje]);

  // Projeto arquivado ou apagado que ficou salvo não conta (senão o quadro ficava vazio sem explicação).
  const selecionados = useMemo(
    () => new Set(marcados.filter((id) => id === PESSOAL || projetos.some((p) => p.id === id))),
    [marcados, projetos],
  );
  const marcar = (ids: string[]) => { setMarcados(ids); guardar(CHAVE_PROJETOS, JSON.stringify(ids)); setLimite({}); setNova(null); };
  const alternar = (id: string) => marcar(selecionados.has(id) ? [...selecionados].filter((x) => x !== id) : [...selecionados, id]);

  const visiveis = useMemo(() => {
    const hojeK = chaveDia(hoje);
    const domingo = inicioDaSemana(hoje);
    domingo.setDate(domingo.getDate() + 6);
    const fimDaSemana = chaveDia(domingo);
    return base.filter((t) => {
      if (selecionados.size && !selecionados.has(t.cliente_id ?? PESSOAL)) return false;
      if (t.onde === "concluida" || quando === "tudo") return true;
      if (quando === "semdata") return !t.dia;
      return !!t.dia && t.dia <= (quando === "hoje" ? hojeK : fimDaSemana);
    });
  }, [base, selecionados, quando, hoje]);

  const porEtapa = useMemo(() => {
    const m: Record<EtapaKanban, typeof visiveis> = { afazer: [], andamento: [], revisao: [], concluida: [] };
    for (const t of visiveis) m[t.onde].push(t);
    // Abertas: as mais antigas (atrasadas) primeiro e as sem data no fim. Concluídas: a última feita em cima.
    for (const k of ["afazer", "andamento", "revisao"] as const) {
      m[k].sort((a, b) => (a.dia ?? "9999").localeCompare(b.dia ?? "9999") || (a.ordem ?? 0) - (b.ordem ?? 0));
    }
    m.concluida.sort((a, b) => (b.concluida_em ?? "").localeCompare(a.concluida_em ?? ""));
    return m;
  }, [visiveis]);

  const abertasPorProjeto = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of base) if (t.onde !== "concluida") m.set(t.cliente_id ?? PESSOAL, (m.get(t.cliente_id ?? PESSOAL) ?? 0) + 1);
    return m;
  }, [base]);
  const chips = useMemo(() => [
    ...projetos.map((p) => ({ id: p.id, nome: p.nome_especialista })),
    { id: PESSOAL, nome: "Pessoal" },
  ].sort((a, b) => (abertasPorProjeto.get(b.id) ?? 0) - (abertasPorProjeto.get(a.id) ?? 0)), [projetos, abertasPorProjeto]);

  const mover = async (id: string, destino: EtapaKanban) => {
    const t = tarefas.find((x) => x.id === id);
    if (!t) return;
    const mudanca = mudancaDeEtapa(t, destino, colunasDe(t.cliente_id));
    setTarefas((ts) => ts.map((x) => (x.id === id ? {
      ...x, ...mudanca, concluida_em: destino === "concluida" ? new Date().toISOString() : null,
    } : x)));
    const { error } = await supabase.from("atividades").update(mudanca as never).eq("id", id);
    if (error) toast.error("Não consegui mover a tarefa");
    void carregar();
  };

  const soltar = ({ draggableId, source, destination }: DropResult) => {
    if (!destination || destination.droppableId === source.droppableId) return;
    void mover(draggableId, destination.droppableId as EtapaKanban);
  };

  // Tarefa nova pelo quadro: com um projeto marcado ela já vem nele. Sem data pedida, nasce para hoje.
  const abrirNova = (etapa: Etapa) => setNova({
    etapa, titulo: "",
    projeto: selecionados.size === 1 ? [...selecionados][0] : nova?.projeto ?? [...selecionados][0] ?? PESSOAL,
  });
  const criar = async () => {
    if (!nova?.titulo.trim() || salvandoNova) return;
    setSalvandoNova(true);
    const cliente = nova.projeto === PESSOAL ? null : nova.projeto;
    const abertas = colunasDe(cliente).filter((c) => !c.eh_conclusao);
    const semData = quando === "semdata";
    const coluna = (semData ? abertas.find((c) => diaDaColuna(c.nome) === null) : abertas.find((c) => diaDaColuna(c.nome) === hoje.getDay())) ?? abertas[0];
    try {
      const criada = await criarAtividade({
        titulo: nova.titulo.trim(), clienteId: cliente, pastaId: null, dataAtividade: chaveDia(hoje), statusKey: coluna?.status_key ?? "backlog",
        concluida: false, ordem: 0, dataVencimento: semData ? null : chaveDia(hoje),
        responsavelNome: filtroResponsavel === "minhas" ? meusNomes[0] ?? null : null,
      });
      const { error } = await supabase.from("atividades").update({ etapa: nova.etapa } as never).eq("id", criada.id);
      if (error) toast.error("A tarefa foi criada, mas não consegui pôr na coluna escolhida");
      setNova(null);
      void carregar();
    } catch {
      toast.error("Não consegui criar a tarefa");
    } finally {
      setSalvandoNova(false);
    }
  };

  const abrir = async (id: string) => {
    const { data } = await supabase.from("atividades").select("*").eq("id", id).maybeSingle();
    if (data) setAberta({ atividade: data as Record<string, unknown>, colunas: colunasDe(data.cliente_id) });
  };
  const excluir = async (id: string) => {
    if (!(await excluirAtividade(id, () => void carregar()))) return;
    setAberta(null);
    setTarefas((ts) => ts.filter((x) => x.id !== id));
  };

  if (carregando) return <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => marcar([])} aria-pressed={!selecionados.size}
          className={cn("rounded-full border px-3 py-1 text-xs font-medium", !selecionados.size ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted")}>
          Todos os projetos
        </button>
        {chips.map((p) => {
          const ativo = selecionados.has(p.id);
          return (
            <button key={p.id} type="button" onClick={() => alternar(p.id)} aria-pressed={ativo}
              className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium", ativo ? "border-foreground bg-muted" : "bg-card text-muted-foreground hover:bg-muted")}>
              {ativo ? <Check className="h-3 w-3" /> : <span className={cn("h-2 w-2 rounded-sm", corProjeto(p.id === PESSOAL ? null : p.id))} />}
              {p.nome}<span className="tabular-nums opacity-60">{abertasPorProjeto.get(p.id) ?? 0}</span>
            </button>
          );
        })}
        <div className="ml-auto">
          <Select value={quando} onValueChange={(v) => { setQuando(v as Quando); guardar(CHAVE_QUANDO, v); setLimite({}); }}>
            <SelectTrigger className="h-8 w-[190px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="tudo">Qualquer data</SelectItem>
              <SelectItem value="hoje">Hoje e atrasadas</SelectItem>
              <SelectItem value="semana">Até o fim da semana</SelectItem>
              <SelectItem value="semdata">Sem data</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DragDropContext onDragEnd={soltar}>
        <div className="flex items-start gap-3 overflow-x-auto pb-3">
          {ETAPAS.map((etapa) => {
            const ts = porEtapa[etapa.id];
            const mostrar = limite[etapa.id] ?? POR_VEZ;
            const atrasadas = etapa.id === "concluida" ? 0 : ts.filter((t) => diasDeAtraso(t, hoje) > 0).length;
            return (
              <div key={etapa.id} className="flex min-w-[250px] flex-1 flex-col rounded-xl bg-muted/50 p-2">
                <div className="flex items-center gap-2 px-1 pb-2">
                  <span className={cn("h-2.5 w-2.5 rounded-full", etapa.ponto)} />
                  <h3 className="text-sm font-semibold">{etapa.nome}</h3>
                  <span className="text-sm tabular-nums text-muted-foreground">{ts.length}</span>
                  {atrasadas > 0 && <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[11px] font-medium text-red-600 dark:text-red-400">{atrasadas} atrasada{atrasadas > 1 ? "s" : ""}</span>}
                  {etapa.id === "concluida" && <span className="ml-auto text-[11px] text-muted-foreground">últimos {DIAS_CONCLUIDAS} dias</span>}
                </div>

                {etapa.id !== "concluida" && (nova?.etapa === etapa.id ? (
                  <form className="mb-2 space-y-1.5 rounded-lg border bg-card p-2" onSubmit={(e) => { e.preventDefault(); void criar(); }}>
                    <Input autoFocus value={nova.titulo} onChange={(e) => setNova({ ...nova, titulo: e.target.value })} placeholder="Nome da tarefa" className="h-8 text-sm"
                      onKeyDown={(e) => { if (e.key === "Escape") setNova(null); }} />
                    <Select value={nova.projeto} onValueChange={(v) => setNova({ ...nova, projeto: v })}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={PESSOAL}>Pessoal</SelectItem>
                        {projetos.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome_especialista}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-2">
                      <button type="submit" disabled={!nova.titulo.trim() || salvandoNova} className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50">Criar</button>
                      <button type="button" onClick={() => setNova(null)} className="text-xs text-muted-foreground hover:text-foreground">Cancelar</button>
                      <span className="ml-auto text-[11px] text-muted-foreground">{quando === "semdata" ? "sem data" : "para hoje"}</span>
                    </div>
                  </form>
                ) : (
                  <button type="button" onClick={() => abrirNova(etapa.id as Etapa)}
                    className="mb-2 flex items-center gap-1.5 rounded-lg border border-dashed px-2 py-1.5 text-xs text-muted-foreground hover:bg-card hover:text-foreground">
                    <Plus className="h-3.5 w-3.5" />Adicionar tarefa
                  </button>
                ))}

                <Droppable droppableId={etapa.id}>
                  {(area, sobre) => (
                    <div ref={area.innerRef} {...area.droppableProps}
                      className={cn("min-h-[160px] rounded-lg transition-colors", sobre.isDraggingOver && "bg-primary/10")}>
                      {ts.slice(0, mostrar).map((t, i) => {
                        const atraso = diasDeAtraso(t, hoje);
                        return (
                          <Draggable key={t.id} draggableId={t.id} index={i}>
                            {(item, arrasto) => (
                              <div ref={item.innerRef} {...item.draggableProps} {...item.dragHandleProps} onClick={() => void abrir(t.id)}
                                className={cn("mb-2 cursor-pointer rounded-lg border bg-card p-2.5 shadow-sm hover:border-foreground/30", arrasto.isDragging && "shadow-lg ring-2 ring-primary/40")}>
                                <div className="flex items-start gap-2">
                                  <span onClick={(e) => e.stopPropagation()} className="mt-0.5">
                                    <Checkbox checked={t.onde === "concluida"} onCheckedChange={(v) => void mover(t.id, v === true ? "concluida" : "afazer")} aria-label="Concluir" />
                                  </span>
                                  <p className={cn("min-w-0 flex-1 break-words text-[13px] leading-snug", t.onde === "concluida" && "text-muted-foreground line-through")}>{t.titulo}</p>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="flex max-w-[140px] items-center gap-1 rounded border px-1.5 py-0.5 text-muted-foreground">
                                    <span className={cn("h-2 w-2 shrink-0 rounded-sm", corProjeto(t.cliente_id))} /><span className="truncate">{nomeProjeto(t.cliente_id)}</span>
                                  </span>
                                  {atraso > 0 && t.onde !== "concluida"
                                    ? <span className="rounded bg-red-500/10 px-1.5 py-0.5 font-medium text-red-600 dark:text-red-400">{format(dataLocal(t.dia!), "dd/MM")} · {atraso}d atrasada</span>
                                    : t.dia && <span className={cn("text-muted-foreground", t.dia === chaveDia(hoje) && t.onde !== "concluida" && "font-semibold text-primary")}>{t.dia === chaveDia(hoje) ? "Hoje" : format(dataLocal(t.dia), "dd/MM")}</span>}
                                  {t.prioridade === "alta" && t.onde !== "concluida" && <span className="rounded bg-orange-500/10 px-1.5 py-0.5 text-orange-600">Alta</span>}
                                  {t.responsavel_nome && <span className="ml-auto"><ResponsavelAvatares responsavelNome={t.responsavel_nome} max={2} /></span>}
                                </div>
                              </div>
                            )}
                          </Draggable>
                        );
                      })}
                      {area.placeholder}
                      {ts.length === 0 && !sobre.isDraggingOver && <p className="py-8 text-center text-xs text-muted-foreground">Arraste uma tarefa para cá.</p>}
                    </div>
                  )}
                </Droppable>
                {ts.length > mostrar && (
                  <button type="button" onClick={() => setLimite((l) => ({ ...l, [etapa.id]: mostrar + POR_VEZ }))}
                    className="rounded-md py-1.5 text-xs font-medium text-muted-foreground hover:bg-card hover:text-foreground">
                    Ver mais {Math.min(POR_VEZ, ts.length - mostrar)} de {ts.length - mostrar}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </DragDropContext>

      <AtividadeDetailPanel
        open={!!aberta}
        onClose={() => setAberta(null)}
        atividade={aberta?.atividade as never}
        colunas={aberta?.colunas ?? []}
        onUpdate={() => void carregar()}
        onDelete={(id) => void excluir(id)}
      />
    </div>
  );
}
