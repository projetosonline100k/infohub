// Tela Roteiros (02/12/2026, Davi, com um desenho): uma grade de documentos (o primeiro bloco é o "+") e, à direita,
// a lateral "Pronto". Arrastar um documento para lá (ou o botão de enviar no bloco) pergunta o que fazer com ele.
import { useState, type DragEvent } from "react";
import { CheckCircle2, FileText, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { confirmar } from "@/components/DialogosGlobais";
import { cn } from "@/lib/utils";
import { etiquetasDosDestinos, lerDestinos, separarRoteiros, type Destinos } from "@/lib/conteudo/destinos";
import { roteirosNoDocumento, rotuloRoteiros, textoDoRoteiro } from "@/lib/conteudo/roteirosNoDocumento";
import { EnviarRoteiro } from "./EnviarRoteiro";

const db = supabase as unknown as SupabaseClient;
const TIPO = "application/x-roteiro";
const ETAPA: Record<string, string> = { gravacao: "Gravação", edicao: "Edição" };

export interface CardDaGrade { id: string; titulo: string; roteiro: string | null; status: string; ordem: number; created_at?: string; destinos?: unknown; origem_plataforma?: string | null }

export function RoteirosGrade<T extends CardDaGrade>({ clienteId, cards, onNovo, onAbrir, onApagar, onMudou }: {
  clienteId: string;
  cards: T[];
  onNovo: () => void;
  onAbrir: (card: T) => void;
  onApagar: (id: string) => void;
  onMudou: (id: string, mudanca: { destinos: Destinos; status?: string }) => void;
}) {
  const [enviar, setEnviar] = useState<T | null>(null);
  const [sobre, setSobre] = useState<"prontos" | "grade" | null>(null);
  const { grade, prontos } = separarRoteiros(cards);

  const arrastar = (e: DragEvent, id: string) => { e.dataTransfer.setData(TIPO, id); e.dataTransfer.effectAllowed = "move"; };
  const alvo = (qual: "prontos" | "grade") => ({
    onDragOver: (e: DragEvent) => { if (!e.dataTransfer.types.includes(TIPO)) return; e.preventDefault(); setSobre(qual); },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null); },
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData(TIPO);
      setSobre(null);
      const card = cards.find((c) => c.id === id);
      if (!card) return;
      e.preventDefault();
      const pronto = !!lerDestinos(card.destinos).pronto;
      if (qual === "prontos" && !pronto) setEnviar(card);
      if (qual === "grade" && pronto) void voltar(card);
    },
  });
  // Voltar para a grade não apaga o histórico do que já foi enviado (para avisar antes de enviar de novo).
  const voltar = async (card: T) => {
    const destinos = { ...lerDestinos(card.destinos), pronto: false };
    const { error } = await db.from("videos_vertical").update({ destinos }).eq("id", card.id);
    if (error) { toast.error("Não consegui voltar o documento"); return; }
    onMudou(card.id, { destinos });
  };
  const apagar = async (card: T) => {
    if (await confirmar(`Apagar “${card.titulo}”?`, { descricao: "O documento e o roteiro são apagados de vez.", botao: "Apagar" })) onApagar(card.id);
  };
  const acao = "rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground";

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border bg-card/40 lg:flex-row">
      <div {...alvo("grade")} className={cn("min-h-[420px] min-w-0 flex-1 p-4 transition-colors", sobre === "grade" && "bg-primary/5")}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          <button type="button" onClick={onNovo} className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            <Plus className="h-7 w-7" /><span className="text-sm font-medium">Novo documento</span>
          </button>
          {grade.map((c) => {
            const n = roteirosNoDocumento(c.roteiro).length;
            const texto = textoDoRoteiro(c.roteiro).slice(0, 500);
            return (
              <div key={c.id} draggable onDragStart={(e) => arrastar(e, c.id)} onDragEnd={() => setSobre(null)} role="button" tabIndex={0}
                onClick={() => onAbrir(c)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onAbrir(c); }}
                className="group relative flex aspect-[3/4] cursor-pointer flex-col overflow-hidden rounded-xl border bg-card text-left shadow-sm transition-shadow hover:border-primary/50 hover:shadow-md">
                <div className="min-h-0 flex-1 overflow-hidden whitespace-pre-line px-3 pt-3 text-[10px] leading-relaxed text-muted-foreground [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
                  {texto || <FileText className="mx-auto mt-6 h-8 w-8 opacity-30" />}
                </div>
                <div className="border-t p-2">
                  <p className="line-clamp-2 text-xs font-semibold leading-snug" title={c.titulo}>{c.titulo}</p>
                  <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-medium">
                    {n > 1 && <span className="rounded-full bg-blue-500/15 px-1.5 text-blue-600 dark:text-blue-300">{rotuloRoteiros(n)}</span>}
                    {ETAPA[c.status] && <span className="rounded-full bg-muted px-1.5 text-muted-foreground">{ETAPA[c.status]}</span>}
                    {c.origem_plataforma === "instalivros" && <span className="rounded-full bg-orange-500/15 px-1.5 text-orange-600 dark:text-orange-400">Instalivros</span>}
                  </div>
                </div>
                <div className="absolute right-1.5 top-1.5 flex gap-0.5 rounded-lg border bg-background/95 p-0.5 opacity-0 shadow-sm focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className={acao} title="Pronto: escolher o que fazer" aria-label="Enviar para Pronto" onClick={() => setEnviar(c)}><Send className="h-3.5 w-3.5" /></button>
                  <button type="button" className={acao} title="Apagar" aria-label="Apagar documento" onClick={() => void apagar(c)}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <aside {...alvo("prontos")} className={cn("flex w-full shrink-0 flex-col gap-2 border-t p-3 transition-colors lg:w-60 lg:border-l lg:border-t-0", sobre === "prontos" && "bg-emerald-500/10")}>
        <h4 className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="h-4 w-4 text-emerald-500" />Pronto <span className="text-muted-foreground">{prontos.length}</span></h4>
        <div className={cn("flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-3 text-center text-xs text-muted-foreground", sobre === "prontos" && "border-emerald-500 text-foreground")}>
          <Plus className="h-6 w-6" />Arraste um documento para cá
        </div>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {prontos.map((c) => (
            <div key={c.id} draggable onDragStart={(e) => arrastar(e, c.id)} onDragEnd={() => setSobre(null)} role="button" tabIndex={0}
              onClick={() => onAbrir(c)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onAbrir(c); }}
              className="cursor-pointer rounded-xl border bg-card p-2.5 hover:border-primary/50">
              <p className="line-clamp-2 text-xs font-semibold leading-snug">{c.titulo}</p>
              {etiquetasDosDestinos(lerDestinos(c.destinos)).map((t) => <p key={t} className="mt-1 text-[10.5px] text-emerald-600 dark:text-emerald-400">{t}</p>)}
              {etiquetasDosDestinos(lerDestinos(c.destinos)).length === 0 && <p className="mt-1 text-[10.5px] text-muted-foreground">Ainda não enviado</p>}
              <div className="mt-1 flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                <button type="button" className={acao} title="Enviar (de novo)" aria-label="Enviar" onClick={() => setEnviar(c)}><Send className="h-3.5 w-3.5" /></button>
                <button type="button" className={acao} title="Voltar para a grade" aria-label="Voltar para a grade" onClick={() => void voltar(c)}><Undo2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <EnviarRoteiro clienteId={clienteId} documento={enviar} onFechar={() => setEnviar(null)} onFeito={onMudou} />
    </div>
  );
}
