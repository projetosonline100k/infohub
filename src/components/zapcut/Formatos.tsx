import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, GraduationCap, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { confirmar } from "@/components/DialogosGlobais";
import { cn } from "@/lib/utils";
import { EXEMPLOS, rpc, type Formato } from "./api";
import { CAMPOS, ESTILOS, Selecao } from "./campos";
import { ajustesDe, falhou } from "./comum";
import Previa from "./Previa";

type Rascunho = Pick<Formato, "nome" | "descricao" | "estilo" | "preferencias" | "conta_id" | "ativo"> & { id: string | null; ordem: number | null };
const NOVO: Rascunho = { id: null, nome: "", descricao: "", estilo: "destaque", preferencias: {}, conta_id: null, ativo: true, ordem: null };

const salvarNoBanco = (f: Rascunho) => rpc<string>("zapcut_admin_formato_salvar", {
  p_id: f.id, p_nome: f.nome, p_descricao: f.descricao, p_estilo: f.estilo, p_preferencias: f.preferencias, p_conta: f.conta_id, p_ativo: f.ativo, p_ordem: f.ordem,
});
const apagarArquivo = async (caminho: string | null) => { if (caminho) await supabase.storage.from(EXEMPLOS).remove([caminho]); };

function Formulario({ inicial, pessoas, aoFechar, aoMudar }: { inicial: Rascunho; pessoas: { id: string; nome: string }[]; aoFechar: () => void; aoMudar: () => void }) {
  const [f, setF] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const muda = (parte: Partial<Rascunho>) => setF((a) => ({ ...a, ...parte }));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      await salvarNoBanco(f);
      toast.success("Formato salvo. Já aparece no próximo envio.");
      aoMudar();
      aoFechar();
    } catch (erro) {
      falhou(erro, "Não consegui salvar");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Card className="p-4">
      <form onSubmit={salvar} className="grid gap-4 md:grid-cols-[200px_1fr]">
        <Previa formato={{ ...f, id: f.id ?? "", pessoa: null, ordem: 0, exemplo: null, treinos: 0 }} className="mx-auto max-w-[200px] self-start rounded-xl" />
        <div className="space-y-4">
          <p className="font-semibold text-foreground">{f.id ? "Editar formato" : "Novo formato"}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input autoFocus required value={f.nome} maxLength={40} onChange={(e) => muda({ nome: e.target.value })} placeholder="Ex.: Reels rápido" />
            </div>
            <div className="space-y-1.5">
              <Label>Descrição curta (a pessoa lê no WhatsApp)</Label>
              <Input value={f.descricao} maxLength={200} onChange={(e) => muda({ descricao: e.target.value })} placeholder="Ex.: acelerado, com música clássica" />
            </div>
            <Selecao campo={{ chave: "estilo", rotulo: "Legenda", opcoes: ESTILOS }} valor={f.estilo} aoMudar={(estilo) => muda({ estilo })} />
            <Selecao campo={{ chave: "conta", rotulo: "Aparece para", opcoes: [["", "Todo mundo"], ...pessoas.map((p): [string, string] => [p.id, `Só ${p.nome}`])] }}
              valor={f.conta_id ?? ""} aoMudar={(v) => muda({ conta_id: v || null })} />
            {CAMPOS.map((c) => <Selecao key={c.chave} campo={c} valor={f.preferencias[c.chave] ?? ""} aoMudar={(v) => muda({ preferencias: { ...f.preferencias, [c.chave]: v } })} />)}
          </div>
          <div className="space-y-1.5">
            <Label>Como o Claude deve editar neste formato</Label>
            <Textarea value={f.preferencias.instrucoes ?? ""} maxLength={800} rows={4} onChange={(e) => muda({ preferencias: { ...f.preferencias, instrucoes: e.target.value } })}
              placeholder="Ex.: corte as saudações, comece direto na frase mais forte e dê destaque aos números." />
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar formato"}</Button>
            <Button type="button" variant="outline" onClick={aoFechar}>Voltar</Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function Selecionado({ f, aoMudar, mover, primeiro, ultimo }: { f: Formato; aoMudar: () => void; mover: (passo: number) => void; primeiro: boolean; ultimo: boolean }) {
  const campo = useRef<HTMLInputElement>(null);
  const [subindo, setSubindo] = useState(false);

  const enviar = async (arquivo: File) => {
    const tipo = ({ "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" } as Record<string, string>)[arquivo.type];
    if (!tipo) return toast.error("Mande um vídeo MP4, MOV ou WebM");
    if (arquivo.size > 50 * 1024 * 1024) return toast.error("O exemplo precisa ter até 50 MB");
    setSubindo(true);
    try {
      const caminho = `${f.id}/${crypto.randomUUID()}.${tipo}`;
      const { error } = await supabase.storage.from(EXEMPLOS).upload(caminho, arquivo, { contentType: arquivo.type });
      if (error) throw error;
      await apagarArquivo(await rpc<string | null>("zapcut_admin_formato_exemplo", { p_id: f.id, p_caminho: caminho }));
      toast.success("Exemplo salvo");
      aoMudar();
    } catch (e) {
      falhou(e, "Não consegui enviar o vídeo");
    } finally {
      setSubindo(false);
    }
  };
  const tirar = async () => {
    try {
      await apagarArquivo(await rpc<string | null>("zapcut_admin_formato_exemplo", { p_id: f.id, p_caminho: null }));
      aoMudar();
    } catch (e) {
      falhou(e);
    }
  };

  return (
    <Card className="space-y-2 border-primary/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-foreground">{f.nome}</p>
        <span className="text-xs text-muted-foreground">{f.conta_id ? `só ${f.pessoa}` : "para todo mundo"}</span>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Mostrar antes" disabled={primeiro} onClick={() => mover(-1)}><ArrowLeft className="h-3.5 w-3.5" /></Button>
          <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Mostrar depois" disabled={ultimo} onClick={() => mover(1)}><ArrowRight className="h-3.5 w-3.5" /></Button>
          <input ref={campo} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) enviar(a); }} />
          <Button variant="outline" size="sm" disabled={subindo} onClick={() => campo.current?.click()}><Upload className="mr-1.5 h-3.5 w-3.5" />{subindo ? "Enviando..." : f.exemplo ? "Trocar exemplo" : "Enviar vídeo de exemplo"}</Button>
          {f.exemplo && <Button variant="ghost" size="sm" onClick={tirar}>Tirar exemplo</Button>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">{ajustesDe(f).map((t) => <span key={t} className="rounded-full border border-border px-2.5 py-1 text-xs text-foreground">{t}</span>)}</div>
      <p className="whitespace-pre-wrap text-sm text-muted-foreground">{f.preferencias.instrucoes ? `Regras para o Claude: ${f.preferencias.instrucoes}` : "Sem regras escritas ainda."}</p>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><GraduationCap className="h-3.5 w-3.5" />
        {f.treinos ? `Treinado ${f.treinos} vez${f.treinos === 1 ? "" : "es"}.` : "Ainda não treinado."} Para treinar, abra uma conversa e diga o que melhorar.</p>
    </Card>
  );
}

export default function Formatos({ formatos, pessoas, aoMudar }: { formatos: Formato[]; pessoas: { id: string; nome: string }[]; aoMudar: () => void }) {
  const [aberto, setAberto] = useState<Rascunho | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const posicao = Math.max(0, formatos.findIndex((f) => f.id === escolhido));
  const atual = formatos[posicao];

  const tentar = async (acao: () => Promise<unknown>) => {
    try {
      await acao();
      aoMudar();
    } catch (e) {
      falhou(e);
    }
  };
  // renumera a lista inteira: funciona mesmo com ordens empatadas
  const mover = (passo: number) => tentar(async () => {
    const lista = [...formatos];
    lista.splice(posicao + passo, 0, ...lista.splice(posicao, 1));
    for (const [n, f] of lista.entries()) if (f.ordem !== n + 1) await salvarNoBanco({ ...f, ordem: n + 1 });
  });
  const apagar = async (f: Formato) => {
    if (!(await confirmar(`Apagar o formato "${f.nome}"? Para só esconder, desligue a chave.`))) return;
    tentar(async () => {
      await apagarArquivo(f.exemplo);
      await rpc("zapcut_admin_formato_apagar", { p_id: f.id });
    });
  };

  if (aberto) return <Formulario inicial={aberto} pessoas={pessoas} aoFechar={() => setAberto(null)} aoMudar={aoMudar} />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">São as opções que a pessoa recebe no WhatsApp, nesta ordem.</p>
        <Button size="sm" onClick={() => setAberto(NOVO)}><Plus className="mr-1.5 h-3.5 w-3.5" />Novo formato</Button>
      </div>
      {!formatos.some((f) => f.ativo) && <Card className="p-4 text-sm text-muted-foreground">Sem formato ligado, o ZapCut oferece os quatro estilos padrão.</Card>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        {formatos.map((f) => (
          <Card key={f.id} onClick={() => setEscolhido(f.id)}
            className={cn("flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2", atual?.id === f.id ? "border-primary shadow-[0_0_18px_hsl(var(--primary)/0.45)]" : "border-border")}>
            <Previa formato={f} className={cn(!f.ativo && "opacity-50 grayscale")} />
            <div className="flex flex-1 flex-col gap-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <button type="button" className="truncate text-left font-semibold text-foreground" aria-pressed={atual?.id === f.id}>{f.nome}</button>
                <Switch checked={f.ativo} aria-label={`Ligar ${f.nome}`} onClick={(e) => e.stopPropagation()} onCheckedChange={(ativo) => tentar(() => salvarNoBanco({ ...f, ativo }))} />
              </div>
              <p className="flex-1 text-xs text-muted-foreground">{f.descricao || "Sem descrição"}{f.conta_id && <span className="block text-violet-300">só {f.pessoa}</span>}</p>
              <div className="flex justify-center gap-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="secondary" size="icon" aria-label={`Editar ${f.nome}`} onClick={() => setAberto(f)}><Pencil className="h-4 w-4" /></Button>
                <Button variant="secondary" size="icon" aria-label={`Apagar ${f.nome}`} onClick={() => apagar(f)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {atual && <Selecionado key={atual.id} f={atual} aoMudar={aoMudar} mover={mover} primeiro={posicao === 0} ultimo={posicao === formatos.length - 1} />}
    </div>
  );
}
