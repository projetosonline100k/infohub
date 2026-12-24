import { useState } from "react";
import { Check, Mic, Pencil, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { rpc, type Detalhe, type Formato, type Video } from "./api";
import { Selecao } from "./campos";
import { Barra, Selo, camposDa, falhou, ha, mmss, nomeEstilo } from "./comum";
import { textoDoMomento } from "@/lib/zapcut/painel";

/** "Do jeito dela": o que vale só para essa pessoa. */
export function Edicao({ pessoa, formatos, aoSalvar }: { pessoa: Detalhe; formatos: Formato[]; aoSalvar: () => void }) {
  const [prefs, setPrefs] = useState<Record<string, string>>(pessoa.preferencias);
  const [notas, setNotas] = useState(pessoa.notas);
  const [salvando, setSalvando] = useState(false);
  const muda = (chave: string, valor: string) => setPrefs((p) => ({ ...p, [chave]: valor }));

  const salvar = async () => {
    setSalvando(true);
    try {
      await rpc("zapcut_admin_salvar", { p_conta: pessoa.id, p_preferencias: prefs, p_notas: notas });
      toast.success("Salvo. Vale a partir do próximo vídeo editado.");
      aoSalvar();
    } catch (e) {
      falhou(e, "Não consegui salvar");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {camposDa(formatos, pessoa.preferencias).map((c) => <Selecao key={c.chave} campo={c} valor={prefs[c.chave] ?? ""} aoMudar={(v) => muda(c.chave, v)} />)}
      </div>
      <div className="space-y-1.5">
        <Label>Instruções fixas para o Claude</Label>
        <Textarea value={prefs.instrucoes ?? ""} maxLength={800} rows={3} onChange={(e) => muda("instrucoes", e.target.value)}
          placeholder="Ex.: tire as saudações do começo. O nome do app é Instalivros." />
        <p className="text-xs text-muted-foreground">Orientam os cortes, as correções de palavras e os destaques em todos os vídeos desta pessoa.</p>
      </div>
      <div className="space-y-1.5">
        <Label>Anotações suas (a pessoa não vê)</Label>
        <Textarea value={notas} maxLength={2000} rows={3} onChange={(e) => setNotas(e.target.value)} />
      </div>
      <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</Button>
      <div className="space-y-1.5 border-t border-border pt-4">
        <p className="text-sm font-medium text-foreground">O que o ZapCut guardou sozinho</p>
        {pessoa.historico.length === 0 && <p className="text-sm text-muted-foreground">Nada ainda. Quando a pessoa disser como gosta, na conversa ou falando na gravação, aparece aqui.</p>}
        {[...pessoa.historico].reverse().map((h, i) => (
          <p key={i} className="text-sm text-foreground">{h.texto} <span className="text-xs text-muted-foreground">· {ha(h.quando)}</span></p>
        ))}
      </div>
    </div>
  );
}

export function LinhaVideo({ video, formatos, aoMudar }: { video: Video; formatos: Formato[]; aoMudar: () => void }) {
  const [refazendo, setRefazendo] = useState(false);
  const [escolhido, setEscolhido] = useState(video.formato_id ?? "");
  const formato = formatos.find((f) => f.id === escolhido) ?? formatos.find((f) => f.estilo === video.estilo) ?? formatos[0];
  const [pedido, setPedido] = useState(video.pedido);
  const esperando = ["aguardando_claude", "aguardando_estilo", "na_fila"].includes(video.estado);
  const semEdicao = ["aguardando_estilo", "repetido"].includes(video.estado);

  const agir = async (acao: "refazer" | "cancelar") => {
    try {
      await rpc("zapcut_admin_video", { p_video: video.id, p_acao: acao, p_pedido: acao === "refazer" ? pedido : null, p_formato: acao === "refazer" ? formato?.id ?? null : null });
      toast.success(acao === "refazer" ? "Na fila. Quando ficar pronto, vai para o WhatsApp da pessoa." : "Cancelado");
      setRefazendo(false);
      aoMudar();
    } catch (e) {
      falhou(e);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Selo estado={video.estado} />
        <span className="font-medium text-foreground">{nomeEstilo(video)}</span>
        {video.versao > 1 && <span className="rounded bg-muted px-1.5 text-xs text-foreground">v{video.versao}</span>}
        <span className="text-muted-foreground">{mmss(video.duracao)}{video.duracao_final != null && ` → ${mmss(video.duracao_final)}`}</span>
        <span className="ml-auto text-xs text-muted-foreground">{ha(video.criado_em)}</span>
      </div>
      {video.estado === "editando" && (
        <div className="mt-2 space-y-1"><p className="text-xs text-muted-foreground">{textoDoMomento(video)}</p><Barra valor={video.progresso ?? 8} pulsa={video.etapa !== "renderizando"} /></div>
      )}
      {video.pedido && <p className="mt-1.5 text-foreground">Pedido: {video.pedido}</p>}
      {(video.mensagem || video.resumo) && <p className="mt-1 text-muted-foreground">{video.mensagem || video.resumo}</p>}
      {!!video.comandos?.length && (
        <div className="mt-2 rounded-md bg-muted/60 p-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-foreground"><Mic className="h-3.5 w-3.5" />Pedidos falados na gravação</p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">{video.comandos.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      {!!video.nao_deu?.length && <p className="mt-1.5 text-amber-300">Não soube fazer: {video.nao_deu.join("; ")}</p>}
      {(video.da_para_refazer || semEdicao || esperando) && (
        <div className="mt-2 flex gap-1">
          {(video.da_para_refazer || semEdicao) && !refazendo && (
            <Button variant="ghost" size="sm" onClick={() => setRefazendo(true)}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{semEdicao ? "Editar por ela" : "Refazer"}
            </Button>
          )}
          {esperando && <Button variant="ghost" size="sm" onClick={() => agir("cancelar")}><X className="mr-1.5 h-3.5 w-3.5" />Cancelar</Button>}
        </div>
      )}
      {refazendo && (
        <div className="mt-2 space-y-2">
          <select value={formato?.id ?? ""} onChange={(e) => setEscolhido(e.target.value)} aria-label="Formato" className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
            {formatos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
          <Textarea value={pedido} rows={2} maxLength={1000} onChange={(e) => setPedido(e.target.value)} placeholder="O que mudar neste vídeo (opcional)" />
          <div className="flex gap-2">
            <Button size="sm" disabled={!formato} onClick={() => agir("refazer")}>Editar e enviar para a pessoa</Button>
            <Button size="sm" variant="outline" onClick={() => setRefazendo(false)}>Voltar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Nome({ pessoa, aoMudar }: { pessoa: Detalhe; aoMudar: () => void }) {
  const [novo, setNovo] = useState<string | null>(null);
  const salvar = async () => {
    try {
      await rpc("zapcut_admin_nome", { p_conta: pessoa.id, p_nome: novo });
      setNovo(null);
      aoMudar();
    } catch (e) {
      falhou(e, "Não consegui salvar");
    }
  };
  if (novo === null) {
    return (
      <h2 className="flex items-center gap-1 text-lg font-semibold text-foreground">
        <span className="truncate">{pessoa.nome || "Sem nome"}</span>
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Mudar o nome" onClick={() => setNovo(pessoa.nome ?? "")}><Pencil className="h-3.5 w-3.5" /></Button>
      </h2>
    );
  }
  return (
    <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
      <Input autoFocus value={novo} maxLength={80} onChange={(e) => setNovo(e.target.value)} placeholder="Nome" className="h-9 w-48" />
      <Button type="submit" size="icon" variant="ghost" aria-label="Salvar o nome"><Check className="h-4 w-4" /></Button>
      <Button type="button" size="icon" variant="ghost" aria-label="Desistir" onClick={() => setNovo(null)}><X className="h-4 w-4" /></Button>
    </form>
  );
}
