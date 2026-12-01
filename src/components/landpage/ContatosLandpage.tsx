// Tela "Contatos" da land page (01/12/2026, Davi: "quero ver os dados que estão chegando"). Atualiza sozinha.
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createPortal } from "react-dom";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { ArrowLeft, Copy, LayoutGrid, List, Loader2, MessageCircle, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ConversaAvulsa } from "@/components/assistant/tabs/WhatsappConversas";
import { cn } from "@/lib/utils";
import { achaNoCrm, agruparPorPessoa, contatosParaPlanilha, filtrarContatos, origemDoContato, porAfiliado, resumoDosContatos, type ContatoDaPagina, type EtapaCrm, type FiltroContato, type PessoaContato, type PessoaCrm } from "@/lib/landpage/contatos";

const db = supabase as unknown as SupabaseClient;   // tabelas ainda fora dos tipos gerados
export interface DadosContatos { contatos: ContatoDaPagina[]; visitas: number; cliques: number; etapas: EtapaCrm[]; crm: PessoaCrm[]; visitasDeAfiliado: (Record<string, string> | null)[] }
/** Projeto sem número próprio atende pelo número do Davi. Isso vale só para abrir a conversa: não muda o número do projeto. */
const CONTA_PADRAO = "pessoal";

export function ContatosLandpage({ landpageId, clienteId, nome, onVoltar }: { landpageId: string; clienteId: string; nome: string; onVoltar: () => void }) {
  const [conta, setConta] = useState<string | null>(null);
  useEffect(() => {
    void db.from("clientes").select("whatsapp_conta").eq("id", clienteId).maybeSingle()
      .then(({ data, error }) => { if (!error) setConta((data as { whatsapp_conta?: string | null } | null)?.whatsapp_conta || CONTA_PADRAO); });
  }, [clienteId]);
  const [dados, setDados] = useState<DadosContatos | null>(null);
  const [atualizado, setAtualizado] = useState<Date | null>(null);
  const [falhou, setFalhou] = useState(false);

  const carregar = useCallback(async () => {
    const eventos = (tipo: string) => db.from("landpage_eventos").select("id", { count: "exact", head: true }).eq("landpage_id", landpageId).eq("tipo", tipo);
    const [lista, visitas, cliques, etapas, crm, deAfiliado] = await Promise.all([
      db.from("landpage_leads").select("id, nome, email, whatsapp, plano, utm, criado_em").eq("landpage_id", landpageId).order("criado_em", { ascending: false }).limit(1000),
      eventos("visita"), eventos("cta"),
      db.from("crm_etapas").select("id, chave, nome, ordem").eq("cliente_id", clienteId).order("ordem"),
      db.from("crm_pessoas").select("id, etapa_id, email, telefone").eq("cliente_id", clienteId).order("ultima_interacao_em", { ascending: false }).limit(1000),
      db.from("landpage_eventos").select("utm").eq("landpage_id", landpageId).eq("tipo", "visita").like("utm->>utm_content", "aff_%").order("criado_em", { ascending: false }).limit(1000),
    ]);
    if (lista.error || visitas.error || cliques.error || etapas.error || crm.error || deAfiliado.error) { setFalhou(true); return; }
    setFalhou(false);
    setDados({ contatos: (lista.data ?? []) as ContatoDaPagina[], visitas: visitas.count ?? 0, cliques: cliques.count ?? 0, etapas: (etapas.data ?? []) as EtapaCrm[], crm: (crm.data ?? []) as PessoaCrm[], visitasDeAfiliado: ((deAfiliado.data ?? []) as { utm: Record<string, string> | null }[]).map((x) => x.utm) });
    setAtualizado(new Date());
  }, [landpageId, clienteId]);

  // A etapa é a do CRM do projeto: mudar aqui muda lá.
  const mover = async (pessoaCrm: string, etapa: string) => {
    setDados((d) => d && { ...d, crm: d.crm.map((p) => (p.id === pessoaCrm ? { ...p, etapa_id: etapa } : p)) });
    const { error } = await db.from("crm_pessoas").update({ etapa_id: etapa, atualizado_em: new Date().toISOString() }).eq("id", pessoaCrm);
    if (error) { toast.error("Não consegui mudar a etapa"); void carregar(); }
  };
  useEffect(() => {
    void carregar();
    const t = window.setInterval(() => void carregar(), 20000);
    return () => window.clearInterval(t);
  }, [carregar]);

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1" onClick={onVoltar}><ArrowLeft className="h-4 w-4" />Voltar</Button>
        <h2 className="mr-auto min-w-0 truncate text-lg font-bold">Contatos · {nome}</h2>
        {atualizado && <span className="text-xs text-muted-foreground">Atualizado às {atualizado.toLocaleTimeString("pt-BR")}</span>}
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void carregar()}><RefreshCw className="h-4 w-4" />Atualizar</Button>
      </header>
      {falhou && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm">Não consegui carregar os contatos agora. Tento de novo sozinho em instantes.</p>}
      {dados ? <PainelContatos {...dados} conta={conta} onMover={(p, e) => void mover(p, e)} /> : !falhou && <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
    </div>
  );
}

const ETAPAS_DO_QUADRO = ["novo", "abordado", "respondeu", "proposta", "vendido"];
const seloDoPlano = (c: PessoaContato) => (
  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", c.plano ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300")}>{c.plano ? `Clicou no ${c.plano}` : "Não clicou em plano"}</span>
);

export function PainelContatos({ contatos, visitas, cliques, etapas, crm, visitasDeAfiliado, conta, onMover }: DadosContatos & { conta: string | null; onMover: (pessoaCrm: string, etapa: string) => void }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroContato>("todos");
  const [modo, setModo] = useState<"lista" | "quadro">("lista");
  const [aberto, setAberto] = useState<string | null>(null);
  const pessoas = agruparPorPessoa(contatos);
  const r = resumoDosContatos(pessoas);
  const afiliados = porAfiliado(pessoas, visitasDeAfiliado);
  const visiveis = filtrarContatos(pessoas, busca, filtro) as PessoaContato[];
  const etapaDe = (c: PessoaContato) => etapas.find((e) => e.id === achaNoCrm(c, crm)?.etapa_id) ?? etapas.find((e) => e.chave === "novo");
  const colunas = etapas.filter((e) => ETAPAS_DO_QUADRO.includes(e.chave ?? "") || visiveis.some((c) => etapaDe(c)?.id === e.id));
  const doAberto = pessoas.find((c) => c.id === aberto);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(contatosParaPlanilha(visiveis)); toast.success(`${visiveis.length} contatos copiados. É só colar na planilha.`); }
    catch { toast.error("Não consegui copiar"); }
  };
  const arrastou = ({ destination, draggableId }: DropResult) => {
    const c = pessoas.find((x) => x.id === draggableId);
    const noCrm = c && achaNoCrm(c, crm);
    if (c && noCrm && destination && destination.droppableId !== etapaDe(c)?.id) onMover(noCrm.id, destination.droppableId);
  };
  const cartao = (rotulo: string, valor: number, apoio?: string) => (
    <div className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{rotulo}</p><p className="text-2xl font-bold">{valor}</p>{apoio && <p className="text-xs text-muted-foreground">{apoio}</p>}</div>
  );
  const telefone = (c: PessoaContato) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); setAberto(c.id); }} className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300"><MessageCircle className="h-3.5 w-3.5 shrink-0" />{c.whatsapp}</button>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cartao("Pessoas", r.total, `${r.hoje} hoje · ${contatos.length} preenchimentos`)}
        {cartao("Clicaram em um plano", r.comPlano, "ainda não é compra")}
        {cartao("Não clicaram em plano", r.semPlano, "vale chamar")}
        {cartao("Visitas na página", visitas, `${cliques} clicaram no botão`)}
      </div>
      {!!afiliados.length && (
        <div className="rounded-xl border bg-card p-3 text-sm">
          <p className="mb-1.5 font-semibold">Por link de afiliado</p>
          <ul className="space-y-1">{afiliados.map((a) => (
            <li key={a.codigo}><button type="button" className="flex w-full flex-wrap gap-x-3 text-left hover:underline" title="Filtrar por este link" onClick={() => setBusca(a.codigo)}>
              <b className="min-w-24 capitalize">{a.codigo}</b><span>{a.visitas} visitas</span><span>{a.pessoas} pessoas</span><span>{a.clicaramPlano} clicaram em plano</span>
            </button></li>
          ))}</ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input className="min-w-0 flex-1 rounded-md border bg-background px-2.5 py-1.5 text-sm" placeholder="Buscar por nome, e-mail ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar contato" />
        {([["todos", "Todos"], ["sem_plano", "Sem plano"], ["com_plano", "Clicaram em plano"]] as const).map(([id, rotulo]) => (
          <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", filtro === id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{rotulo}</button>
        ))}
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setModo(modo === "lista" ? "quadro" : "lista")}>{modo === "lista" ? <><LayoutGrid className="h-4 w-4" />Quadro</> : <><List className="h-4 w-4" />Lista</>}</Button>
        <Button variant="outline" size="sm" className="gap-1.5" disabled={!visiveis.length} onClick={() => void copiar()}><Copy className="h-4 w-4" />Copiar para planilha</Button>
      </div>
      {!visiveis.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{contatos.length ? "Nenhum contato com esse filtro." : "Ninguém preencheu ainda. Assim que alguém preencher, aparece aqui."}</p>
        : modo === "lista" ? <ul className="divide-y rounded-xl border bg-card">
          {visiveis.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words font-semibold">{c.nome}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">{telefone(c)}<span className="break-all">{c.email}</span></p>
                <p className="text-xs text-muted-foreground">{new Date(c.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{c.vezes > 1 ? ` · preencheu ${c.vezes} vezes` : ""} · {origemDoContato(c)}</p>
              </div>
              {etapaDe(c) && <span className="rounded-full border px-2 py-0.5 text-xs">{etapaDe(c)!.nome}</span>}
              {seloDoPlano(c)}
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setAberto(c.id)}><MessageCircle className="h-4 w-4" />Conversar</Button>
            </li>
          ))}
        </ul>
        : <DragDropContext onDragEnd={arrastou}>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {colunas.map((etapa) => {
              const daColuna = visiveis.filter((c) => etapaDe(c)?.id === etapa.id);
              return (
                <div key={etapa.id} className="flex min-w-[240px] flex-1 flex-col rounded-xl border bg-muted/30">
                  <p className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">{etapa.nome}<span className="text-xs font-normal text-muted-foreground">{daColuna.length}</span></p>
                  <Droppable droppableId={etapa.id}>
                    {(area) => (
                      <div ref={area.innerRef} {...area.droppableProps} className="max-h-[60vh] min-h-[140px] flex-1 overflow-y-auto p-2">
                        {daColuna.map((c, i) => (
                          <Draggable key={c.id} draggableId={c.id} index={i} isDragDisabled={!achaNoCrm(c, crm)}>
                            {(item) => (
                              <div ref={item.innerRef} {...item.draggableProps} {...item.dragHandleProps} onClick={() => setAberto(c.id)} className="mb-2 cursor-pointer space-y-1 rounded-lg border bg-card p-2.5 text-sm">
                                <p className="truncate font-semibold">{c.nome}</p>
                                <p>{telefone(c)}</p>
                                <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                                {seloDoPlano(c)}
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {area.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>}
      {doAberto && createPortal(
        // z abaixo de 50: os menus da conversa abrem por cima do painel.
        <aside className="fixed inset-y-0 right-0 z-[45] flex w-full flex-col border-l bg-background shadow-2xl sm:w-[460px]" aria-label={`Conversa com ${doAberto.nome}`}>
          <header className="space-y-1.5 border-b p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{doAberto.nome}</p><p className="break-all text-xs text-muted-foreground">{doAberto.email} · {origemDoContato(doAberto)}</p></div>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Fechar conversa" onClick={() => setAberto(null)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {seloDoPlano(doAberto)}
              {achaNoCrm(doAberto, crm) && <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Etapa
                <select className="rounded-md border bg-background px-2 py-1 text-xs text-foreground" value={etapaDe(doAberto)?.id ?? ""} onChange={(e) => onMover(achaNoCrm(doAberto, crm)!.id, e.target.value)}>
                  {etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select></label>}
            </div>
          </header>
          <div className="min-h-0 flex-1">{conta ? <ConversaAvulsa key={doAberto.id} conta={conta} telefone={doAberto.whatsapp} nome={doAberto.nome} onFechar={() => setAberto(null)} /> : <p className="p-4 text-sm text-muted-foreground">Carregando o número…</p>}</div>
        </aside>, document.body)}
    </div>
  );
}
