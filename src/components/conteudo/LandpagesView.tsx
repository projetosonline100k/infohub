import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Bold, Highlighter, ArrowDown, ArrowLeft, ArrowUp, Copy, ExternalLink, FileText, Loader2, Pause, Play, Plus, Rocket, Trash2, Type, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { confirmar } from "@/components/DialogosGlobais";
import { LandpageRender } from "@/components/landpage/LandpageRender";
import { ContatosLandpage } from "@/components/landpage/ContatosLandpage";
import { aplicarMarca, type Marca } from "@/lib/landpage/formato";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { cn } from "@/lib/utils";
import { ROTULO_BLOCO, blocoNovo, normalizarVideo, linkDaLandpage, modeloLandpage, type Bloco, type ConfigLandpage, type LandpageResumo, type TipoBloco } from "@/lib/landpage/landpage";

// Páginas → Land page (25/11/2026, Davi): página comprida montada em blocos, com VSL no topo, publicada em /p/<slug>. As tabelas ainda não estão nos tipos gerados.
const db = supabase as unknown as SupabaseClient;
/** O tempo fica guardado em segundos; a tela mostra em minutos (1,5 = 1 min 30 s). */
const minutosDe = (seg?: number) => Math.round(((seg ?? 0) / 60) * 100) / 100;
const campo = "w-full rounded-md border bg-background px-2.5 py-1.5 text-sm";

export function LandpagesView({ clienteId, sinalCriar }: { clienteId: string; sinalCriar?: number }) {
  const [lista, setLista] = useState<LandpageResumo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [aberta, setAberta] = useState<string | null>(null);
  const [contatosDe, setContatosDe] = useState<LandpageResumo | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await db.from("landpages").select("id, nome, slug, status, config, publicada, publicado_em, criado_em").eq("cliente_id", clienteId).order("criado_em", { ascending: false });
    setLista((data ?? []) as LandpageResumo[]);
    setCarregando(false);
  }, [clienteId]);
  useEffect(() => { void carregar(); }, [carregar]);

  const criar = useCallback(async () => {
    const { data, error } = await db.from("landpages").insert({ cliente_id: clienteId, nome: "Nova land page", config: modeloLandpage() }).select("id").single();
    if (error || !data) { toast.error("Não consegui criar a land page"); return; }
    await carregar();
    setAberta((data as { id: string }).id);
  }, [clienteId, carregar]);
  const ultimoSinal = useRef(sinalCriar ?? 0);
  useEffect(() => { if (sinalCriar && sinalCriar !== ultimoSinal.current) { ultimoSinal.current = sinalCriar; void criar(); } }, [sinalCriar, criar]);

  const excluir = async (l: LandpageResumo) => {
    if (!(await confirmar(`Excluir a land page "${l.nome}" e as métricas dela? Não dá para desfazer.`, { botao: "Excluir", destrutivo: true }))) return;
    const { error } = await db.from("landpages").delete().eq("id", l.id);
    if (error) { toast.error("Não consegui excluir"); return; }
    void carregar();
  };

  if (contatosDe) return <ContatosLandpage key={contatosDe.id} landpageId={contatosDe.id} clienteId={clienteId} nome={contatosDe.nome} onVoltar={() => setContatosDe(null)} />;
  const atual = lista.find((l) => l.id === aberta);
  if (atual) return <EditorLandpage key={atual.id} lp={atual} onContatos={() => { setAberta(null); setContatosDe(atual); void carregar(); }} onVoltar={() => { setAberta(null); void carregar(); }} />;

  return (
    <div className="space-y-2">
      {carregando ? <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        : lista.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">Nenhuma land page ainda. Use o “+” para criar.</div>
        : lista.map((l) => (
          <div key={l.id} className="group flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setAberta(l.id)}>
              <p className="break-words font-semibold">{l.nome}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className={cn("rounded-full px-2 py-0.5 font-medium", l.status === "publicado" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-zinc-500/15")}>{l.status === "publicado" ? "No ar" : l.status === "pausado" ? "Pausada" : "Rascunho"}</span>
                <span>{l.config.blocos?.length ?? 0} blocos</span>
              </p>
            </button>
            <Button size="sm" className="h-8 gap-1.5" onClick={() => setContatosDe(l)}><Users className="h-4 w-4" />Contatos</Button>
            <Button size="sm" variant="outline" className="h-8" onClick={() => setAberta(l.id)}>Editar</Button>
            <button type="button" title="Excluir" onClick={() => void excluir(l)} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
    </div>
  );
}

interface Metricas { visitas: number; plays: number; metades: number; fins: number; cliques: number }

function EditorLandpage({ lp, onVoltar, onContatos }: { lp: LandpageResumo; onVoltar: () => void; onContatos: () => void }) {
  const [nome, setNome] = useState(lp.nome);
  const [config, setConfig] = useState<ConfigLandpage>(lp.config);
  const [status, setStatus] = useState(lp.status);
  const [publicada, setPublicada] = useState<ConfigLandpage | null>(lp.publicada);
  const [aberto, setAberto] = useState<string | null>(lp.config.blocos?.[0]?.id ?? null);
  const [celular, setCelular] = useState(true);
  const previaRef = useRef<HTMLIFrameElement>(null);
  const enviarPrevia = useCallback(() => { previaRef.current?.contentWindow?.postMessage({ tipo: "lp-previa", config, mostrarTudo: true }, window.location.origin); }, [config]);
  useEffect(() => { enviarPrevia(); }, [enviarPrevia, celular]);
  useEffect(() => {
    const ouvir = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.tipo === "lp-previa-pronta") enviarPrevia(); };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, [enviarPrevia]);
  const [metricas, setMetricas] = useState<Metricas | null>(null);
  const [salvando, setSalvando] = useState(false);
  const primeira = useRef(true);

  // Salva sozinho, meio segundo depois da última mudança.
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    setSalvando(true);
    const t = window.setTimeout(async () => {
      const { error } = await db.from("landpages").update({ nome: nome.trim() || "Land page", config }).eq("id", lp.id);
      setSalvando(false);
      if (error) toast.error("Não consegui salvar");
    }, 500);
    return () => window.clearTimeout(t);
  }, [nome, config, lp.id]);

  useEffect(() => {
    void db.from("landpage_eventos").select("tipo").eq("landpage_id", lp.id).limit(50000).then(({ data }) => {
      const c = (t: string) => ((data ?? []) as { tipo: string }[]).filter((e) => e.tipo === t).length;
      setMetricas({ visitas: c("visita"), plays: c("play"), metades: c("metade"), fins: c("fim_video"), cliques: c("cta") });
    });
  }, [lp.id]);

  const mudou = useMemo(() => JSON.stringify(config) !== JSON.stringify(publicada), [config, publicada]);
  const mudarBloco = (id: string, f: (b: Bloco) => void) => setConfig((c) => { const n = structuredClone(c); const b = n.blocos.find((x) => x.id === id); if (b) f(b); return n; });
  const mover = (i: number, d: -1 | 1) => setConfig((c) => { const n = structuredClone(c); const j = i + d; if (j < 0 || j >= n.blocos.length) return c; [n.blocos[i], n.blocos[j]] = [n.blocos[j], n.blocos[i]]; return n; });
  const adicionar = (t: TipoBloco) => { const b = blocoNovo(t); setConfig((c) => ({ ...c, blocos: [...c.blocos, b] })); setAberto(b.id); };
  const remover = (id: string) => setConfig((c) => ({ ...c, blocos: c.blocos.filter((b) => b.id !== id) }));

  const publicar = async () => {
    if (!config.blocos.length) { toast.error("Adicione ao menos um bloco"); return; }
    const { error } = await db.from("landpages").update({ nome: nome.trim() || "Land page", config, publicada: config, status: "publicado" }).eq("id", lp.id);
    if (error) { toast.error("Não consegui publicar"); return; }
    setPublicada(structuredClone(config)); setStatus("publicado");
    toast.success("Land page no ar");
  };
  const pausar = async () => {
    const { error } = await db.from("landpages").update({ status: "pausado" }).eq("id", lp.id);
    if (error) { toast.error("Não consegui pausar"); return; }
    setStatus("pausado");
  };
  const link = linkDaLandpage(lp.slug);
  const taxa = metricas && metricas.visitas ? Math.round((metricas.cliques / metricas.visitas) * 100) : 0;

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1" onClick={onVoltar}><ArrowLeft className="h-4 w-4" />Voltar</Button>
        <input className={cn(campo, "max-w-xs font-semibold")} value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome da land page" />
        <span className="text-xs text-muted-foreground">{salvando ? "Salvando…" : "Salvo"}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", status === "publicado" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-zinc-500/15")}>{status === "publicado" ? "No ar" : status === "pausado" ? "Pausada" : "Rascunho"}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" className="gap-1.5" onClick={onContatos}><Users className="h-4 w-4" />Contatos</Button>
          {status === "publicado" && <>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { void navigator.clipboard.writeText(link); toast.success("Link copiado"); }}><Copy className="h-4 w-4" />Copiar link</Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void abrirLinkExterno(link)}><ExternalLink className="h-4 w-4" />Abrir</Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void pausar()}><Pause className="h-4 w-4" />Pausar</Button>
          </>}
          <Button size="sm" className="gap-1.5" disabled={status === "publicado" && !mudou} onClick={() => void publicar()}>{status === "publicado" ? <Rocket className="h-4 w-4" /> : <Play className="h-4 w-4" />}{status === "publicado" ? (mudou ? "Publicar mudanças" : "Publicada") : "Publicar"}</Button>
        </div>
      </header>

      {metricas && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
          <span><b>{metricas.visitas}</b> visitas</span><span><b>{metricas.plays}</b> deram play</span><span><b>{metricas.metades}</b> viram metade</span><span><b>{metricas.fins}</b> viram até o fim</span><span><b>{metricas.cliques}</b> cliques no botão ({taxa}%)</span>
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(320px,440px)_1fr]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-2.5 text-sm">
            <label className="flex items-center gap-2">Pixel da Meta<input inputMode="numeric" placeholder="só o número" value={config.pixels?.meta ?? ""} onChange={(e) => { const meta = e.target.value.replace(/\D/g, ""); setConfig((c) => ({ ...c, pixels: { ...c.pixels, meta: meta || undefined } })); }} className="h-7 w-44 rounded border bg-transparent px-2" /></label>
            <label className="flex items-center gap-2">Cor do botão<input type="color" value={config.cor || "#16a34a"} onChange={(e) => setConfig((c) => ({ ...c, cor: e.target.value }))} className="h-7 w-9 cursor-pointer rounded border bg-transparent" /></label>
            <label className="flex items-center gap-2">Fundo da página<input type="color" value={config.fundo || (config.escuro === false ? "#ffffff" : "#0b0b0f")} onChange={(e) => setConfig((c) => ({ ...c, fundo: e.target.value }))} className="h-7 w-9 cursor-pointer rounded border bg-transparent" />{config.fundo && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setConfig((c) => ({ ...c, fundo: undefined }))}>padrão</button>}</label>
            <label className="flex items-center gap-2">Cor do grifo<input type="color" value={config.grifo || "#fde047"} onChange={(e) => setConfig((c) => ({ ...c, grifo: e.target.value }))} className="h-7 w-9 cursor-pointer rounded border bg-transparent" /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={config.escuro !== false} onChange={(e) => setConfig((c) => ({ ...c, escuro: e.target.checked }))} />Letra clara (fundo escuro)</label>
          </div>
          {config.blocos.map((b, i) => (
            <div key={b.id} className="rounded-lg border bg-card">
              <div className="flex items-center gap-1 p-2">
                <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium" onClick={() => setAberto(aberto === b.id ? null : b.id)}>{ROTULO_BLOCO[b.tipo]}<span className="ml-2 font-normal text-muted-foreground">{b.titulo || b.texto?.slice(0, 30) || ""}</span></button>
                <button type="button" title="Subir" disabled={i === 0} onClick={() => mover(i, -1)} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" title="Descer" disabled={i === config.blocos.length - 1} onClick={() => mover(i, 1)} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" title="Remover" onClick={() => remover(b.id)} className="rounded p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
              </div>
              {aberto === b.id && <div className="space-y-2 border-t p-2.5">
                <CamposBloco b={b} mudar={(f) => mudarBloco(b.id, f)} />
                <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">Cor de fundo só deste bloco<input type="color" value={b.fundo || "#000000"} onChange={(e) => mudarBloco(b.id, (x) => { x.fundo = e.target.value; })} className="h-7 w-9 cursor-pointer rounded border bg-transparent" />{b.fundo && <button type="button" className="underline" onClick={() => mudarBloco(b.id, (x) => { delete x.fundo; })}>usar a da página</button>}</label>
                <Rotulo r="Este bloco aparece depois de quantos minutos? (0 = já aparece)"><input type="number" min={0} step={0.5} className={campo} value={minutosDe(b.aparecer_apos)} onChange={(e) => mudarBloco(b.id, (x) => { x.aparecer_apos = Math.round(Math.max(0, Number(e.target.value) || 0) * 60); })} /></Rotulo>
              </div>}
            </div>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" className="w-full gap-1.5"><Plus className="h-4 w-4" />Adicionar bloco</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start">{(Object.keys(ROTULO_BLOCO) as TipoBloco[]).filter((t) => !["vitrine", "galeria", "cartoes", "bonus", "abas", "aviso"].includes(t)).map((t) => <DropdownMenuItem key={t} onClick={() => adicionar(t)}>{ROTULO_BLOCO[t]}</DropdownMenuItem>)}</DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex gap-1 text-xs"><button type="button" onClick={() => setCelular(true)} className={cn("rounded-full border px-3 py-1", celular && "bg-primary text-primary-foreground")}>Celular</button><button type="button" onClick={() => setCelular(false)} className={cn("rounded-full border px-3 py-1", !celular && "bg-primary text-primary-foreground")}>Computador</button><span className="ml-2 self-center text-muted-foreground">Prévia do rascunho</span></div>
          <div className="rounded-xl border bg-muted/20 p-2">
            {/* iframe: a página é desenhada com a largura real da janela (390 px no celular), igual ao link público */}
            <iframe ref={previaRef} title="Prévia da página" src="/landpage-previa" onLoad={enviarPrevia} className={cn("mx-auto block h-[78vh] rounded-lg border-0 bg-black", celular ? "w-[390px] max-w-full" : "w-full")} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Campo de texto com os botões de negrito, grifar e menor: marcam a seleção (as marcas viram formatação na página). */
function CampoFormatado({ valor, onChange, linhas, placeholder, onBlur }: { valor: string; onChange: (v: string) => void; linhas?: number; placeholder?: string; onBlur?: () => void }) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const marcar = (m: Marca) => {
    const el = ref.current;
    if (!el) return;
    const r = aplicarMarca(valor, el.selectionStart ?? 0, el.selectionEnd ?? 0, m);
    if (r.texto === valor) { toast.message("Selecione as palavras primeiro"); return; }
    onChange(r.texto);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.ini, r.fim); });
  };
  const botao = "flex h-6 items-center gap-1 rounded border px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground";
  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        <button type="button" title="Negrito" className={botao} onMouseDown={(e) => e.preventDefault()} onClick={() => marcar("negrito")}><Bold className="h-3.5 w-3.5" /></button>
        <button type="button" title="Grifar (marca-texto)" className={botao} onMouseDown={(e) => e.preventDefault()} onClick={() => marcar("grifo")}><Highlighter className="h-3.5 w-3.5" />Grifar</button>
        <button type="button" title="Diminuir as palavras" className={botao} onMouseDown={(e) => e.preventDefault()} onClick={() => marcar("menor")}><Type className="h-3 w-3" />Menor</button>
      </div>
      {linhas ? <Textarea ref={ref} rows={linhas} className="text-sm" placeholder={placeholder} value={valor} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
        : <input ref={ref} className={campo} placeholder={placeholder} value={valor} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

function Rotulo({ r, children }: { r: string; children: React.ReactNode }) {
  return <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">{r}</span>{children}</label>;
}

function CamposBloco({ b, mudar }: { b: Bloco; mudar: (f: (b: Bloco) => void) => void }) {
  const t = (k: "titulo" | "subtitulo" | "url" | "video" | "poster" | "botao_texto" | "botao_url" | "de" | "por" | "detalhe" | "garantia" | "nome" | "foto", r: string, ph?: string) => (
    <Rotulo r={r}>{k === "titulo" || k === "subtitulo" || k === "detalhe" || k === "garantia"
      ? <CampoFormatado valor={b[k] ?? ""} placeholder={ph} onChange={(v) => mudar((x) => { x[k] = v; })} />
      : <input className={campo} placeholder={ph} value={b[k] ?? ""} onChange={(e) => mudar((x) => { x[k] = k === "video" ? normalizarVideo(e.target.value) : e.target.value; })} />}</Rotulo>
  );
  switch (b.tipo) {
    case "vsl": return <>
      {t("titulo", "Título acima do vídeo")}
      {t("video", "Vídeo: cole o código da Vturb (ou o link mp4, YouTube ou Vimeo)", "<vturb-smartplayer …> ou https://…")}
      {t("poster", "Capa do vídeo (link da imagem, opcional)", "https://…")}
      {t("botao_texto", "Texto do botão")}{t("botao_url", "Link de compra", "https://pay.kiwify.com.br/…")}
      <Rotulo r="Botão aparece após quantos minutos de vídeo? (0 = já aparece)"><input type="number" min={0} step={0.5} className={campo} value={minutosDe(b.botao_apos)} onChange={(e) => mudar((x) => { x.botao_apos = Math.round(Math.max(0, Number(e.target.value) || 0) * 60); })} /></Rotulo>
    </>;
    case "titulo": return <>{t("titulo", "Título")}{t("subtitulo", "Subtítulo")}</>;
    case "texto": return <Rotulo r="Texto (linha em branco separa parágrafos)"><CampoFormatado linhas={6} valor={b.texto ?? ""} onChange={(v) => mudar((x) => { x.texto = v; })} /></Rotulo>;
    case "imagem": return t("url", "Link da imagem", "https://…");
    case "lista": return <>{t("titulo", "Título")}<Rotulo r="Itens (um por linha)"><CampoFormatado linhas={5} valor={(b.itens ?? []).join("\n")} onChange={(v) => mudar((x) => { x.itens = v.split("\n"); })} onBlur={() => mudar((x) => { x.itens = (x.itens ?? []).filter((i) => i.trim()); })} /></Rotulo></>;
    case "depoimentos": return <>
      {t("titulo", "Título")}
      {(b.depoimentos ?? []).map((d, i) => (
        <div key={i} className="space-y-1.5 rounded-md border p-2">
          <input className={campo} placeholder="Nome" value={d.nome} onChange={(e) => mudar((x) => { x.depoimentos![i].nome = e.target.value; })} />
          <input className={campo} placeholder="Link da foto (opcional)" value={d.foto ?? ""} onChange={(e) => mudar((x) => { x.depoimentos![i].foto = e.target.value; })} />
          <CampoFormatado linhas={3} placeholder="Depoimento" valor={d.texto} onChange={(v) => mudar((x) => { x.depoimentos![i].texto = v; })} />
          <button type="button" className="text-xs text-rose-600 hover:underline" onClick={() => mudar((x) => { x.depoimentos!.splice(i, 1); })}>Remover depoimento</button>
        </div>
      ))}
      <Button variant="outline" size="sm" className="gap-1" onClick={() => mudar((x) => { (x.depoimentos ??= []).push({ nome: "", texto: "" }); })}><Plus className="h-3.5 w-3.5" />Depoimento</Button>
    </>;
    case "apresentacao": return <>{t("titulo", "Rótulo (ex.: Sua professora)")}{t("nome", "Nome")}{t("foto", "Link da foto", "https://…")}<Rotulo r="Texto"><CampoFormatado linhas={4} valor={b.texto ?? ""} onChange={(v) => mudar((x) => { x.texto = v; })} /></Rotulo></>;
    case "preco": return <>{t("titulo", "Título")}{t("de", "Preço antigo (opcional)", "R$ 297,00")}{t("por", "Preço", "R$ 97,00")}{t("detalhe", "Detalhe do preço")}{t("botao_texto", "Texto do botão")}{t("botao_url", "Link de compra", "https://pay.kiwify.com.br/…")}{t("garantia", "Garantia")}</>;
    case "faq": return <>
      {t("titulo", "Título")}
      {(b.faq ?? []).map((f, i) => (
        <div key={i} className="space-y-1.5 rounded-md border p-2">
          <input className={campo} placeholder="Pergunta" value={f.p} onChange={(e) => mudar((x) => { x.faq![i].p = e.target.value; })} />
          <CampoFormatado linhas={3} placeholder="Resposta" valor={f.r} onChange={(v) => mudar((x) => { x.faq![i].r = v; })} />
          <button type="button" className="text-xs text-rose-600 hover:underline" onClick={() => mudar((x) => { x.faq!.splice(i, 1); })}>Remover pergunta</button>
        </div>
      ))}
      <Button variant="outline" size="sm" className="gap-1" onClick={() => mudar((x) => { (x.faq ??= []).push({ p: "", r: "" }); })}><Plus className="h-3.5 w-3.5" />Pergunta</Button>
    </>;
    case "botao": return <>{t("botao_texto", "Texto do botão")}{t("botao_url", "Link", "https://…")}</>;
    case "galeria": case "cartoes": case "bonus": case "abas": case "aviso": return <>{t("titulo", "Título")}<p className="text-xs text-muted-foreground">Os itens deste bloco são ajustados pelo Claude: peça no chat.</p></>;
    case "vitrine": {
      if (!b.vitrine) return null;
      const o = b.vitrine.oferta;
      const c = (r: string, valor: string | undefined, f: (oferta: typeof o, v: string) => void) => <Rotulo r={r}><input className={campo} value={valor ?? ""} onChange={(e) => mudar((x) => f(x.vitrine!.oferta, e.target.value))} /></Rotulo>;
      return <>
        {c("Título", o.titulo, (x, v) => { x.titulo = v; })}
        {!o.vitrine?.planos && c("Link de compra", o.cta_url, (x, v) => { x.cta_url = v; })}
        {c("Texto do botão", o.cta_texto, (x, v) => { x.cta_texto = v; })}
        {o.vitrine?.planos ? o.vitrine.planos.map((p, i) => (
          <div key={p.id} className="space-y-1.5 rounded-md border p-2">
            <p className="text-sm font-semibold">Plano {p.nome}{p.destaque ? " (destaque)" : ""}</p>
            {c("Valor total do período", p.preco, (x, v) => { x.vitrine!.planos![i].preco = v; })}
            {c("Linha extra (ex.: ou 12x de R$ 10,03)", p.detalhe, (x, v) => { x.vitrine!.planos![i].detalhe = v; })}
            {c("Link de compra", p.cta_url, (x, v) => { x.vitrine!.planos![i].cta_url = v; })}
          </div>
        )) : <>
          {o.parcelas && c(`Valor da parcela (${o.parcelas.n}x)`, o.parcelas.valor, (x, v) => { x.parcelas!.valor = v; })}
          {c("Preço à vista (barra de compra)", o.preco, (x, v) => { x.preco = v; })}
          {c("Linha abaixo do preço", o.preco_sub, (x, v) => { x.preco_sub = v; })}
        </>}
        {o.vitrine?.planos && <p className="text-xs font-medium text-amber-600">Mudar o valor aqui não muda o checkout: altere nos dois lugares.</p>}
        {c("Garantia (fim da página)", o.garantia, (x, v) => { x.garantia = v; })}
        <p className="text-xs text-muted-foreground">Os outros textos, as telas e os recursos desta página são ajustados pelo Claude: peça no chat.</p>
      </>;
    }
  }
}

export { FileText as IconeLandpage };
