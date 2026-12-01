import { useContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Mail, MessageCircle, X } from "lucide-react";
import { ChamarLead } from "./ChamarLead";
import { DonoDoLead, SeloDoLead } from "./SeloDoLead";
import { cn } from "@/lib/utils";
import { colunaDoLead, type EstadoCompra, type LeadQuiz, type StatusLead } from "@/lib/quiz/painel";

// Leads em kanban (25/11/2026, Davi: "quero estilo kanban, assim eu sei em que etapa elas estão"). Uma coluna por status; arrastar o cartão muda o
// status. Quem comprou aparece em "Convertido" sozinho e não sai de lá (a compra é um fato, não uma marcação).
export function LeadsKanban({ semMarcar, leads, estados, colunas, marcados, onMarcar, aberto, onAbrir, onStatus, etapa, perfil, origem, selo, detalhe }: {
  semMarcar?: boolean; leads: LeadQuiz[]; estados: Map<string, EstadoCompra>; colunas: Record<StatusLead, { rotulo: string; cor: string }>;
  marcados: Set<string>; onMarcar: (id: string) => void; aberto: string | null; onAbrir: (id: string | null) => void;
  onStatus: (l: LeadQuiz, s: StatusLead) => void;
  etapa: (l: LeadQuiz) => string; perfil: (l: LeadQuiz) => string; origem: (l: LeadQuiz) => string; selo: (l: LeadQuiz) => ReactNode; detalhe: (l: LeadQuiz) => ReactNode;
}) {
  const chamar = useContext(ChamarLead);
  const donos = useContext(DonoDoLead);   // o cartão arrastado vai para fora da árvore: leva o contexto junto
  const comprou = (l: LeadQuiz) => !!estados.get(l.id)?.compra;
  const arrastou = ({ destination, draggableId }: DropResult) => {
    const l = leads.find((x) => x.id === draggableId);
    const para = destination?.droppableId as StatusLead | undefined;
    if (l && para && !comprou(l) && para !== l.status) onStatus(l, para);
  };
  const doAberto = leads.find((l) => l.id === aberto);
  const refDetalhe = useRef<HTMLDivElement>(null);
  useEffect(() => { if (aberto) refDetalhe.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [aberto]);

  return (
    <>
      <DragDropContext onDragEnd={arrastou}>
        <div className="mt-2 flex gap-3 overflow-x-auto pb-1">
          {(Object.keys(colunas) as StatusLead[]).map((s) => {
            const daColuna = leads.filter((l) => colunaDoLead(l, comprou(l)) === s);
            return (
              <div key={s} className="flex min-w-[260px] flex-1 flex-col rounded-xl border border-white/10 bg-black/25">
                <p className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
                  <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-semibold", colunas[s].cor)}>{colunas[s].rotulo}</span>
                  <span className="text-xs tabular-nums text-white/50">{daColuna.length}</span>
                </p>
                <Droppable droppableId={s}>
                  {(area, soltando) => (
                    <div ref={area.innerRef} {...area.droppableProps} className={cn("max-h-[60vh] min-h-[160px] flex-1 overflow-y-auto rounded-b-xl p-2", soltando.isDraggingOver && "bg-cyan-400/[0.06]")}>
                      {daColuna.map((l, i) => (
                        <Draggable key={l.id} draggableId={l.id} index={i} isDragDisabled={comprou(l)}>
                          {(item, estado) => {
                            const zap = l.whatsapp?.replace(/\D/g, "");
                            const cartao = (
                              <div ref={item.innerRef} {...item.draggableProps} {...item.dragHandleProps} onClick={() => onAbrir(aberto === l.id ? null : l.id)}
                                className={cn("mb-2 cursor-pointer rounded-lg border border-white/10 bg-[#0d1a26] p-2.5 text-xs text-white/70 hover:border-cyan-400/40",
                                  aberto === l.id && "border-cyan-400/60", marcados.has(l.id) && "border-rose-400/60", estado.isDragging && "border-cyan-300 shadow-2xl")}>
                                <div className="flex items-start gap-2">
                                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white" title={l.nome ?? undefined}>{l.nome || "Sem nome"}</p>
                                  {!semMarcar && <input type="checkbox" aria-label={`Marcar ${l.nome || "lead sem nome"}`} checked={marcados.has(l.id)} onClick={(e) => e.stopPropagation()} onChange={() => onMarcar(l.id)} />}
                                </div>
                                <p className="mt-0.5 text-[11px] text-white/45">{format(new Date(l.criada_em), "d MMM HH:mm", { locale: ptBR })} · {perfil(l)}</p>
                                <SeloDoLead lead={l} className="mt-1.5" />
                                {l.email && <p className="mt-1.5 flex items-center gap-1.5"><Mail className="h-3 w-3 shrink-0 text-white/40" /><span className="truncate" title={l.email}>{l.email}</span></p>}
                                {zap && <button type="button" onClick={(e) => { e.stopPropagation(); chamar(zap, l.nome); }} className="mt-1 flex items-center gap-1.5 text-emerald-300 hover:underline"><MessageCircle className="h-3 w-3" />{l.whatsapp}</button>}
                                <p className="mt-1.5 truncate text-[11px] text-white/45" title={`${etapa(l)} · ${origem(l)}`}>Quiz: {etapa(l)} · {origem(l)}</p>
                                {(estados.get(l.id)?.compra || estados.get(l.id)?.clicouCheckout) && <div className="mt-1.5">{selo(l)}</div>}
                              </div>
                            );
                            // Arrastando, o cartão vai para o body: dentro de uma janela de diálogo (que usa transform) ele sairia deslocado do mouse.
                            return estado.isDragging ? createPortal(<DonoDoLead.Provider value={donos}><div className="dark">{cartao}</div></DonoDoLead.Provider>, document.body) : cartao;
                          }}
                        </Draggable>
                      ))}
                      {area.placeholder}
                      {daColuna.length === 0 && !soltando.isDraggingOver && <p className="py-6 text-center text-xs text-white/35">Ninguém aqui</p>}
                    </div>
                  )}
                </Droppable>
              </div>
            );
          })}
        </div>
      </DragDropContext>
      <p className="mt-2 text-[11px] text-white/40">Arraste o cartão para mudar a etapa. Quem comprou vai sozinho para Convertido. Clique no cartão para ver o caminho no quiz.</p>
      {doAberto && (
        <div ref={refDetalhe} className="mt-3 rounded-xl border border-cyan-400/30 bg-white/[0.03] p-3">
          <div className="mb-2 flex items-center gap-2"><p className="flex-1 text-sm font-semibold text-white">{doAberto.nome || "Sem nome"}</p>
            <button type="button" onClick={() => onAbrir(null)} title="Fechar" className="rounded p-1 text-white/50 hover:bg-white/10"><X className="h-4 w-4" /></button></div>
          {detalhe(doAberto)}
        </div>
      )}
    </>
  );
}
