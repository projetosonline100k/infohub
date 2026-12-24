import { useState } from "react";
import { GraduationCap, Loader2, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { rpc, type Detalhe, type Formato, type Treino } from "./api";
import { CAMPOS } from "./campos";
import { falhou, ha, mmss, nomeEstilo } from "./comum";

/** Um treino na linha do tempo: o que você pediu e o que mudou no formato. */
export function BalaoTreino({ treino: t, aoMudar }: { treino: Treino; aoMudar: () => void }) {
  const andando = t.estado === "pendente" || t.estado === "fazendo";
  const desfazer = async () => {
    try {
      await rpc("zapcut_admin_treino_desfazer", { p_id: t.id });
      toast.success(t.estado === "feito" ? "O formato voltou ao que era" : "Treino retirado");
      aoMudar();
    } catch (e) {
      falhou(e);
    }
  };
  return (
    <div className={cn("ml-auto max-w-[88%] space-y-1.5 rounded-2xl rounded-br-sm border border-dashed border-primary/60 bg-primary/10 p-3 text-sm", t.estado === "desfeito" && "opacity-55")}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-300"><GraduationCap className="h-3.5 w-3.5" />Treino do formato {t.formato} · só você vê</p>
      <p className="whitespace-pre-wrap break-words text-foreground">{t.texto}</p>
      {andando && <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t.estado === "fazendo" ? "O Claude está ajustando o formato..." : "Esperando a vez..."}</p>}
      {t.resposta && <p className={cn("whitespace-pre-wrap break-words border-t border-primary/20 pt-1.5", t.estado === "erro" ? "text-red-300" : "text-foreground")}>{t.resposta}</p>}
      {(t.estado === "feito" || t.estado === "desfeito") && <p className="break-words text-xs text-muted-foreground">{t.mudancas ? `Mudou: ${t.mudancas}` : "Nada mudou no formato."}</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">{ha(t.criado_em)}{t.refazer && " · refazendo o vídeo"}{t.estado === "desfeito" && " · desfeito"}</span>
        {(t.estado === "pendente" || (t.estado === "feito" && t.mudancas)) && (
          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={desfazer}><Undo2 className="mr-1 h-3 w-3" />{t.estado === "feito" ? "Desfazer" : "Retirar"}</Button>
        )}
      </div>
    </div>
  );
}

/** A caixa de baixo da conversa: dizer o que melhorar num formato. Nada vai para a pessoa sem a opção marcada. */
export function CaixaDeTreino({ pessoa, formatos, aoMudar }: { pessoa: Detalhe; formatos: Formato[]; aoMudar: () => void }) {
  const [videoId, setVideoId] = useState<string | null>(null);
  const [formatoId, setFormatoId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [refazer, setRefazer] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const video = videoId === "" ? undefined : pessoa.videos.find((v) => v.id === videoId) ?? pessoa.videos[0];
  const formato = formatos.find((f) => f.id === formatoId) ?? formatos.find((f) => f.id === video?.formato_id)
    ?? formatos.find((f) => f.estilo === video?.estilo) ?? formatos[0];
  const podeRefazer = !!video && !pessoa.bloqueada && (video.da_para_refazer || video.estado === "aguardando_estilo");
  const porCima = formato ? CAMPOS.filter((c) => pessoa.preferencias[c.chave]).map((c) => c.rotulo.toLowerCase()) : [];

  if (!formato) return <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">Para treinar, ligue um formato na aba Formatos.</p>;

  const treinar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 3 || enviando) return;
    setEnviando(true);
    try {
      await rpc("zapcut_admin_treinar", { p_conta: pessoa.id, p_formato: formato.id, p_texto: texto, p_video: video?.id ?? null, p_refazer: refazer && podeRefazer });
      setTexto("");
      setRefazer(false);
      aoMudar();
    } catch (erro) {
      falhou(erro);
    } finally {
      setEnviando(false);
    }
  };

  const classe = "h-8 min-w-0 rounded-md border border-input bg-background px-2 text-xs text-foreground";
  return (
    <form onSubmit={treinar} className="space-y-2 rounded-xl border border-primary/40 bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><GraduationCap className="h-4 w-4 text-violet-300" />Treinar formato</span>
        <select aria-label="Formato a treinar" className={classe} value={formato.id} onChange={(e) => setFormatoId(e.target.value)}>
          {formatos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        {pessoa.videos.length > 0 && (
          <select aria-label="Vídeo de referência" className={cn(classe, "max-w-full flex-1")} value={video?.id ?? ""} onChange={(e) => { setVideoId(e.target.value); setFormatoId(null); setRefazer(false); }}>
            {pessoa.videos.map((v) => <option key={v.id} value={v.id}>Vídeo {mmss(v.duracao)} · {nomeEstilo(v)} · {ha(v.criado_em)}</option>)}
            <option value="">Sem vídeo de referência</option>
          </select>
        )}
      </div>
      <div className="flex items-end gap-2">
        <Textarea value={texto} rows={2} maxLength={1000} onChange={(e) => setTexto(e.target.value)} aria-label="O que melhorar"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) treinar(e); }}
          placeholder="Diga o que melhorar. Ex.: legenda maior, cortes mais secos, nunca deixar a despedida." />
        <Button type="submit" size="icon" aria-label="Treinar" disabled={enviando || texto.trim().length < 3}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
      </div>
      <label className={cn("flex items-center gap-2 text-xs text-foreground", !podeRefazer && "text-muted-foreground")}>
        <Checkbox checked={refazer && podeRefazer} disabled={!podeRefazer} onCheckedChange={(v) => { setRefazer(v === true); setVideoId(video?.id ?? ""); setFormatoId(formato.id); }} />
        <span>Refazer este vídeo com o formato novo e <b>enviar para a pessoa</b>
          {video && !podeRefazer && " (não dá: o vídeo está andando ou o arquivo já saiu do servidor)"}</span>
      </label>
      <p className="text-xs text-muted-foreground">
        {formato.conta_id ? "Este formato é só desta pessoa." : "Este formato vale para todo mundo: o treino muda a edição de todos que usam."}
        {porCima.length > 0 && ` O que ela guardou vale por cima: ${porCima.join(", ")}.`}
      </p>
    </form>
  );
}
