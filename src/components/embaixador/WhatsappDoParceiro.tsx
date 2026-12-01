// Aba "WhatsApp" do embaixador (30/11/2026): fala pelo número do projeto SÓ com os contatos que ele trouxe. O banco decide
// quais são (funções embaixador_wa_*); aqui não se lê tabela nenhuma. Só texto: áudio e arquivo aparecem como aviso.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, Check, CheckCheck, Clock, Loader2, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { estadoDaEntrega, semInformacao } from "@/lib/whatsapp/ficha";

const db = supabase as unknown as SupabaseClient;
interface Conversa { chave: string; nome: string; telefone: string; desde: string; ultima_em: string | null; ultima_de_mim: boolean | null; ultima_tipo: string | null; ultima_texto: string | null; comprou: boolean; nao_chamar: boolean }
interface Msg { id: string; de_mim: boolean; tipo: string; texto: string | null; transcricao: string | null; enviada_em: string; ack: number | null; editada_em: string | null }
interface NaFila { id: string; texto: string; estado: string; erro: string | null; criada_em: string }

const hora = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const NOME_DA_MIDIA: Record<string, string> = { audio: "🎤 Áudio", ptt: "🎤 Áudio", imagem: "📷 Foto", image: "📷 Foto", video: "🎬 Vídeo", documento: "📄 Arquivo", document: "📄 Arquivo", figurinha: "Figurinha", sticker: "Figurinha" };
const midia = (tipo: string | null) => (tipo && !["texto", "text", "chat"].includes(tipo) ? NOME_DA_MIDIA[tipo] ?? "📎 Anexo" : "");

function Risco({ m }: { m: Msg }) {
  if (semInformacao(m.ack, m.enviada_em)) return null;
  const e = estadoDaEntrega(m.ack);
  if (e === "falhou") return <span className="text-rose-600">não saiu</span>;
  return e === "enviada" ? <Check className="h-3.5 w-3.5" /> : <CheckCheck className={cn("h-3.5 w-3.5", e === "lida" && "text-sky-500")} />;
}

export function WhatsappDoParceiro({ abrir }: { abrir?: string | null }) {
  const [conversas, setConversas] = useState<Conversa[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(abrir ?? null);
  const [busca, setBusca] = useState("");
  const [dados, setDados] = useState<{ chave: string; mensagens: Msg[]; na_fila: NaFila[] } | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const caixa = useRef<HTMLTextAreaElement>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const abertaAgora = useRef(aberta);
  abertaAgora.current = aberta;
  const pedido = useRef<{ chave: string; texto: string; id: string } | null>(null);

  const carregarLista = useCallback(async () => {
    const { data, error } = await db.rpc("embaixador_wa_conversas");
    if (!error) setConversas((data ?? []) as Conversa[]);
  }, []);
  const carregarMensagens = useCallback(async (chave: string) => {
    const { data, error } = await db.rpc("embaixador_wa_mensagens", { p_chave: chave });
    const d = data as { mensagens?: Msg[]; na_fila?: NaFila[] } | null;
    if (!error && abertaAgora.current === chave) setDados({ chave, mensagens: d?.mensagens ?? [], na_fila: d?.na_fila ?? [] });
  }, []);
  useEffect(() => { void carregarLista(); const t = setInterval(() => void carregarLista(), 10_000); return () => clearInterval(t); }, [carregarLista]);
  useEffect(() => {
    setDados(null); setTexto("");
    if (!aberta) return;
    void carregarMensagens(aberta);
    const t = setInterval(() => void carregarMensagens(aberta), 5_000);
    return () => clearInterval(t);
  }, [aberta, carregarMensagens]);
  const total = (dados?.mensagens.length ?? 0) + (dados?.na_fila.length ?? 0);
  useEffect(() => { rolagem.current?.scrollTo({ top: rolagem.current.scrollHeight }); }, [dados?.chave, total]);
  useLayoutEffect(() => { const el = caixa.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 200)}px`; } }, [texto]);

  async function enviar() {
    const t = texto.trim();
    if (!t || !aberta || enviando) return;
    setEnviando(true);
    // o mesmo texto reenviado depois de uma falha de rede usa o mesmo id: não sai duas vezes
    if (pedido.current?.chave !== aberta || pedido.current.texto !== t) pedido.current = { chave: aberta, texto: t, id: crypto.randomUUID() };
    const { error } = await db.rpc("embaixador_wa_enviar", { p_id: pedido.current.id, p_chave: aberta, p_texto: t });
    setEnviando(false);
    if (error) { toast.error(error.message); return; }
    pedido.current = null; setTexto("");
    void carregarMensagens(aberta); void carregarLista();
  }

  if (!conversas) return <div className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>;
  const q = busca.trim().toLowerCase();
  const lista = conversas.filter((c) => !q || c.nome.toLowerCase().includes(q) || c.telefone.includes(q));
  const atual = conversas.find((c) => c.chave === aberta) ?? null;

  return (
    <div className="flex h-[70vh] min-h-[480px] overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <aside className={cn("w-full flex-col border-r border-border md:flex md:w-72", aberta ? "hidden" : "flex")}>
        <div className="relative p-2"><Search className="pointer-events-none absolute left-4 top-[18px] h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar contato" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!lista.length && <p className="p-4 text-center text-xs text-muted-foreground">{conversas.length ? "Ninguém com esse nome." : "Quem entrar pelo seu link e deixar o WhatsApp aparece aqui."}</p>}
          {lista.map((c) => (
            <button key={c.chave} type="button" onClick={() => setAberta(c.chave)} className={cn("block w-full border-b border-border/60 px-3 py-2.5 text-left hover:bg-muted/60", aberta === c.chave && "bg-muted")}>
              <span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-sm font-medium">{c.nome}</span><span className="shrink-0 text-[10.5px] text-muted-foreground">{c.ultima_em ? hora(c.ultima_em) : ""}</span></span>
              <span className="block truncate text-xs text-muted-foreground">{c.ultima_em ? `${c.ultima_de_mim ? "Você: " : ""}${c.ultima_texto || midia(c.ultima_tipo)}` : "Ainda sem conversa"}</span>
              <span className="mt-1 flex gap-1 empty:hidden">
                {c.ultima_em && !c.ultima_de_mim && <span className="rounded-full bg-orange-500 px-2 text-[10px] font-semibold text-white">Sem resposta</span>}
                {c.comprou && <span className="rounded-full bg-emerald-500/15 px-2 text-[10px] font-medium text-emerald-600">Comprou</span>}
                {c.nao_chamar && <span className="rounded-full bg-rose-500/15 px-2 text-[10px] font-medium text-rose-600">Não chamar</span>}
              </span>
            </button>
          ))}
        </div>
      </aside>
      <section className={cn("min-w-0 flex-1 flex-col md:flex", aberta ? "flex" : "hidden")}>
        {!aberta ? <p className="m-auto p-6 text-center text-sm text-muted-foreground">Escolha um contato para conversar.</p> : <>
          <header className="flex items-center gap-2 border-b border-border px-3 py-2">
            <button type="button" className="md:hidden" aria-label="Voltar" onClick={() => setAberta(null)}><ArrowLeft className="h-5 w-5" /></button>
            <div className="min-w-0"><div className="truncate text-sm font-semibold">{atual?.nome ?? "Contato"}</div><div className="text-xs text-muted-foreground">{atual?.telefone}</div></div>
          </header>
          <div ref={rolagem} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-muted/30 p-3">
            {dados?.chave !== aberta ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : <>
              {!total && <p className="py-8 text-center text-xs text-muted-foreground">Nenhuma mensagem ainda. Escreva a primeira: ela sai pelo número do projeto.</p>}
              {dados.mensagens.map((m) => (
                <div key={m.id} className={cn("flex", m.de_mim ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] rounded-xl px-3 py-1.5 text-sm shadow-sm", m.de_mim ? "bg-emerald-100 text-emerald-950 dark:bg-emerald-900/60 dark:text-emerald-50" : "bg-card")}>
                    {midia(m.tipo) && <div className="text-xs font-medium opacity-70">{midia(m.tipo)}</div>}
                    {(m.texto || m.transcricao) && <div className="whitespace-pre-wrap break-words">{m.texto || m.transcricao}</div>}
                    <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-60">{m.editada_em && "editada ·"} {hora(m.enviada_em)}{m.de_mim && <Risco m={m} />}</div>
                  </div>
                </div>
              ))}
              {dados.na_fila.map((s) => (
                <div key={s.id} className="flex justify-end"><div className="max-w-[85%] rounded-xl border border-dashed border-border bg-card px-3 py-1.5 text-sm">
                  <div className="whitespace-pre-wrap break-words">{s.texto}</div>
                  <div className={cn("mt-0.5 flex items-center justify-end gap-1 text-[10px]", s.estado === "falhou" ? "text-rose-600" : "text-muted-foreground")}>{s.estado === "falhou" ? s.erro || "Não saiu" : <><Clock className="h-3 w-3" />Enviando…</>}</div>
                </div></div>
              ))}
            </>}
          </div>
          {atual?.nao_chamar ? <p className="border-t border-border p-3 text-center text-xs text-muted-foreground">Essa pessoa pediu para não receber mensagens.</p> : (
            <div className="flex items-end gap-2 border-t border-border p-2">
              <textarea ref={caixa} rows={1} value={texto} maxLength={4000} onChange={(e) => setTexto(e.target.value)} placeholder="Mensagem" title="Sai pelo número do projeto"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(); } }}
                className="max-h-[200px] min-h-9 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary/60" />
              <Button size="icon" aria-label="Enviar" disabled={!texto.trim() || enviando} onClick={() => void enviar()}>{enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</Button>
            </div>
          )}
        </>}
      </section>
    </div>
  );
}
