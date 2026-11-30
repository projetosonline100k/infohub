import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FileText, Image as ImageIcon, Loader2, Paperclip, Pencil, Plus, Trash2, Video, X, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/auth/AuthProvider";
import { confirmar } from "@/components/DialogosGlobais";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Pronta } from "@/lib/whatsapp/web";

// Mensagens prontas e arquivos de sempre (30/11/2026, Davi: "uma opção para arquivos recorrentes e mensagens personalizadas…
// o vídeo é uma coisa que eu sempre vou ficar mandando"). Escolher só coloca no campo: quem envia é o Enter.
const db = supabase as unknown as SupabaseClient;
const LIMITE = 50 * 1024 * 1024;
const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const tamanhoLegivel = (b: number | null) => (!b ? "" : b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(0)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export function IconeDaPronta({ tipo, className }: { tipo: string | null | undefined; className?: string }) {
  const I = !tipo ? MessageSquareText : tipo.startsWith("video/") ? Video : tipo.startsWith("image/") ? ImageIcon : FileText;
  return <I className={className} />;
}

export function RespostasProntas({ conta, filtro, destaque, onDestaque, onLista, onEscolher, onFechar }: {
  conta: string; filtro: string; destaque: number; onDestaque: (i: number) => void; onLista: (l: Pronta[]) => void; onEscolher: (p: Pronta) => void; onFechar: () => void;
}) {
  const [todas, setTodas] = useState<Pronta[] | null>(null);
  const [erro, setErro] = useState(false);
  const [editando, setEditando] = useState<Pronta | "nova" | null>(null);

  const carregar = useCallback(async () => {
    const { data, error } = await db.from("whatsapp_prontas").select("id, titulo, texto, arquivo_path, arquivo_nome, arquivo_tipo, arquivo_tamanho").eq("conta", conta).order("titulo");
    setErro(!!error);
    if (!error) setTodas((data ?? []) as Pronta[]);
  }, [conta]);
  useEffect(() => { void carregar(); }, [carregar]);

  const lista = useMemo(() => (todas ?? []).filter((p) => !filtro || semAcento(`${p.titulo} ${p.texto ?? ""}`).includes(semAcento(filtro))), [todas, filtro]);
  useEffect(() => onLista(lista), [lista]); // eslint-disable-line react-hooks/exhaustive-deps

  const apagar = async (p: Pronta) => {
    if (!(await confirmar(`Apagar “${p.titulo}”?`, { botao: "Apagar", destrutivo: true, descricao: "Sai das mensagens prontas. O que já foi enviado continua nas conversas." }))) return;
    const { error } = await db.from("whatsapp_prontas").delete().eq("id", p.id);
    if (error) { toast.error("Não consegui apagar"); return; }
    if (p.arquivo_path && !p.arquivo_path.startsWith("servidor:")) void supabase.storage.from("whatsapp-prontas").remove([p.arquivo_path]);
    await carregar();
  };

  return (
    <div className="mb-2 flex max-h-72 flex-col overflow-hidden rounded-md border border-border bg-popover shadow-md">
      <div className="flex items-center gap-2 border-b border-border px-2 py-1.5">
        <p className="flex-1 text-[11.5px] font-semibold">Mensagens prontas e arquivos</p>
        <button type="button" onClick={() => setEditando("nova")} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-medium text-emerald-600 hover:bg-accent dark:text-emerald-400"><Plus className="h-3.5 w-3.5" />Nova</button>
        <button type="button" onClick={onFechar} aria-label="Fechar as prontas" className="rounded p-0.5 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {erro ? <p className="px-2 py-3 text-[11.5px] text-destructive">Não consegui abrir. <button type="button" className="underline" onClick={() => void carregar()}>Tentar de novo</button></p>
          : !todas ? <p className="flex items-center gap-1.5 px-2 py-3 text-[11.5px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />Abrindo…</p>
          : lista.length === 0 ? <p className="px-2 py-3 text-[11.5px] text-muted-foreground">{todas.length ? "Nada com esse nome." : "Nenhuma ainda. Toque em Nova para guardar a primeira."}</p>
          : lista.map((p, i) => (
            <div key={p.id} className={cn("group flex items-center gap-2 rounded px-2 py-1.5", i === destaque && "bg-accent")} onMouseEnter={() => onDestaque(i)}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); onEscolher(p); }} onClick={(e) => { if (e.detail === 0) onEscolher(p); }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <IconeDaPronta tipo={p.arquivo_tipo} className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">{p.titulo}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{[p.arquivo_nome ? `${p.arquivo_nome} ${tamanhoLegivel(p.arquivo_tamanho)}` : "", p.texto ?? ""].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
              <button type="button" onClick={() => setEditando(p)} aria-label={`Editar ${p.titulo}`} className="rounded p-1 text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => void apagar(p)} aria-label={`Apagar ${p.titulo}`} className="rounded p-1 text-muted-foreground hover:text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
      </div>
      {editando && <FormPronta conta={conta} atual={editando === "nova" ? null : editando} onFechar={() => setEditando(null)} onSalvo={async () => { setEditando(null); await carregar(); }} />}
    </div>
  );
}

function FormPronta({ conta, atual, onFechar, onSalvo }: { conta: string; atual: Pronta | null; onFechar: () => void; onSalvo: () => Promise<void> }) {
  const { user } = useAuth();
  const [titulo, setTitulo] = useState(atual?.titulo ?? "");
  const [texto, setTexto] = useState(atual?.texto ?? "");
  const [novo, setNovo] = useState<File | null>(null);
  const [tirar, setTirar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const temArquivo = !!novo || (!!atual?.arquivo_path && !tirar);
  const inserir = (marca: string) => {
    const el = campo.current;
    const i = el?.selectionStart ?? texto.length, f = el?.selectionEnd ?? texto.length;
    setTexto(texto.slice(0, i) + marca + texto.slice(f));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(i + marca.length, i + marca.length); });
  };

  const salvar = async () => {
    if (!titulo.trim()) { toast.error("Dê um nome para achar depois"); return; }
    if (!texto.trim() && !temArquivo) { toast.error("Escreva a mensagem ou escolha um arquivo"); return; }
    if (!user) return;
    setSalvando(true);
    let enviado: string | null = null;
    try {
      let arquivo: Record<string, unknown> = tirar ? { arquivo_path: null, arquivo_nome: null, arquivo_tipo: null, arquivo_tamanho: null } : {};
      if (novo) {
        const ext = novo.name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1];
        const caminho = `${user.id}/${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
        const tipo = novo.type || "application/octet-stream";
        const { error } = await supabase.storage.from("whatsapp-prontas").upload(caminho, novo, { contentType: tipo });
        if (error) throw error;
        enviado = caminho;
        arquivo = { arquivo_path: caminho, arquivo_nome: novo.name, arquivo_tipo: tipo, arquivo_tamanho: novo.size };
      }
      const dados = { titulo: titulo.trim(), texto: texto.trim() || null, ...arquivo };
      const { error } = atual ? await db.from("whatsapp_prontas").update(dados).eq("id", atual.id) : await db.from("whatsapp_prontas").insert({ conta, ...dados });
      if (error) throw error;
      if ((novo || tirar) && atual?.arquivo_path && !atual.arquivo_path.startsWith("servidor:")) void supabase.storage.from("whatsapp-prontas").remove([atual.arquivo_path]);
      await onSalvo();
    } catch {
      if (enviado) void supabase.storage.from("whatsapp-prontas").remove([enviado]);
      toast.error("Não consegui salvar. Confira a internet e o tamanho do arquivo.");
      setSalvando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(a) => { if (!a && !salvando) onFechar(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{atual ? "Editar mensagem pronta" : "Nova mensagem pronta"}</DialogTitle>
          <DialogDescription>Pode ser só texto, só um arquivo ou os dois (o texto vira a legenda).</DialogDescription>
        </DialogHeader>
        <label className="text-sm font-medium">Nome para achar depois<Input value={titulo} maxLength={80} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Vídeo do aplicativo" className="mt-1" /></label>
        <div>
          <label className="text-sm font-medium" htmlFor="pronta-texto">Mensagem</label>
          <Textarea id="pronta-texto" ref={campo} value={texto} maxLength={4000} onChange={(e) => setTexto(e.target.value)} rows={5} className="mt-1" placeholder="{saudacao}, {nome}! Tudo bem?" />
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Preenche sozinho:
            <button type="button" onClick={() => inserir("{nome}")} className="rounded border px-1.5 py-0.5 hover:text-foreground">{"{nome}"} primeiro nome</button>
            <button type="button" onClick={() => inserir("{saudacao}")} className="rounded border px-1.5 py-0.5 hover:text-foreground">{"{saudacao}"} bom dia/tarde/noite</button>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={entrada} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > LIMITE) { toast.error("O arquivo passa de 50 MB"); return; } setNovo(f); setTirar(false); }} />
          <Button type="button" size="sm" variant="outline" onClick={() => entrada.current?.click()}><Paperclip className="mr-1.5 h-4 w-4" />{temArquivo ? "Trocar arquivo" : "Escolher arquivo"}</Button>
          {temArquivo && <>
            <span className="min-w-0 truncate text-xs text-muted-foreground">{novo ? `${novo.name} ${tamanhoLegivel(novo.size)}` : `${atual?.arquivo_nome} ${tamanhoLegivel(atual?.arquivo_tamanho ?? null)}`}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setNovo(null); setTirar(true); }}>Tirar</Button>
          </>}
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button type="button" disabled={salvando} onClick={() => void salvar()}>{salvando ? (novo ? "Subindo o arquivo…" : "Salvando…") : "Salvar"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
