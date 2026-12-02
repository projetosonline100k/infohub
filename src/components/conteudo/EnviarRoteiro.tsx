// "Pronto" (02/12/2026, Davi, com um desenho): ao jogar um documento na lateral, pergunta o que fazer com ele:
// criar vídeo do Instalivros (Core Clone → Danilo), criar vídeo dark (perfis do Lauro) ou enviar para o Davi (o Junior adapta).
// Nada sai sem o botão Enviar.
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Clapperboard, Loader2, Moon, Send, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { CLIENTE_INSTALIVROS, contarPalavras, lerDestinos, PALAVRAS_ARRISCADAS, roteiroParaPerfilDark, videosDoDocumento, type Destinos } from "@/lib/conteudo/destinos";
import { proximoDiaLivre } from "@/lib/empresa/roteirosDark";
import { subirRoteiroDark, type PerfilParaSubir } from "@/lib/empresa/subirRoteiroDark";

const db = supabase as unknown as SupabaseClient;
const PERFIL_CLONE = "BookMan-1-Dia";
const hojeBrasilia = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

export interface DocumentoParaEnviar { id: string; titulo: string; status: string }

export function EnviarRoteiro({ clienteId, documento, onFechar, onFeito }: {
  clienteId: string;
  documento: DocumentoParaEnviar | null;
  onFechar: () => void;
  onFeito: (id: string, mudanca: { destinos: Destinos; status?: string }) => void;
}) {
  const instalivros = clienteId === CLIENTE_INSTALIVROS;
  const [dados, setDados] = useState<{ roteiro: string; perfis: Record<string, string>; destinos: Destinos; status: string } | null>(null);
  const [perfisDark, setPerfisDark] = useState<PerfilParaSubir[]>([]);
  const [clone, setClone] = useState(false);
  const [davi, setDavi] = useState(false);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [dark, setDark] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const id = documento?.id;

  useEffect(() => {
    setDados(null); setClone(false); setDavi(false); setDark(false); setEscolhidos([]); setEnviando(false);
    if (!id) return;
    let vivo = true;
    void (async () => {
      // O texto vem do banco na hora: o que está na tela pode ser de antes da última edição.
      const [doc, perfis] = await Promise.all([
        db.from("videos_vertical").select("roteiro, roteiros_perfis, destinos, status").eq("id", id).single(),
        db.from("esteira_dark_perfis").select("id, nome, modo_vivo, estilo").eq("escritorio_cliente_id", clienteId).order("criado_em"),
      ]);
      if (!vivo) return;
      if (doc.error || !doc.data) { toast.error("Não consegui abrir o documento"); onFechar(); return; }
      const d = doc.data as { roteiro: string | null; roteiros_perfis: Record<string, string> | null; destinos: unknown; status: string };
      setDados({ roteiro: d.roteiro ?? "", perfis: d.roteiros_perfis ?? {}, destinos: lerDestinos(d.destinos), status: d.status });
      setPerfisDark((perfis.data ?? []) as PerfilParaSubir[]);
    })();
    return () => { vivo = false; };
  }, [id, clienteId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const videos = documento && dados ? videosDoDocumento(documento.titulo, dados.roteiro) : [];
  const vazio = !!dados && videos.every((v) => v.texto.length < 20);
  const compridos = videos.filter((v) => contarPalavras(v.texto) > PALAVRAS_ARRISCADAS);
  const algo = clone || davi || (dark && escolhidos.length > 0);
  const n = videos.length;

  const guardar = async (destinos: Destinos, status?: string) => {
    const mudanca = { destinos, ...(status ? { status } : {}) };
    const { error } = await db.from("videos_vertical").update({ destinos }).eq("id", id!);
    if (error) { toast.error("Enviei, mas não consegui marcar o documento"); return false; }
    onFeito(id!, mudanca);
    return true;
  };

  const soGuardar = async () => {
    if (!dados) return;
    if (await guardar({ ...dados.destinos, pronto: true })) onFechar();
  };

  const enviar = async () => {
    if (!documento || !dados || !algo || enviando) return;
    setEnviando(true);
    let destinos: Destinos = { ...dados.destinos, pronto: true };
    let status: string | undefined;
    const agora = new Date().toISOString();
    try {
      if (clone) {
        const lote = crypto.randomUUID();
        const { error } = await db.from("clone_roteiros").insert(videos.map((v) => ({ cliente_id: CLIENTE_INSTALIVROS, lote_id: lote, titulo: v.titulo, roteiro: v.texto.slice(0, 12000), perfil: PERFIL_CLONE })));
        if (error) toast.error("Não consegui mandar para o Core Clone");
        else { destinos = { ...destinos, clone: { em: agora, quantos: videos.length } }; await guardar(destinos); toast.success(videos.length === 1 ? "Vídeo do Instalivros na fila" : `${videos.length} vídeos do Instalivros na fila`); }
      }
      if (dark && escolhidos.length) {
        const foram: string[] = [];
        for (const perfil of perfisDark.filter((p) => escolhidos.includes(p.id))) {
          const doPerfil = videosDoDocumento(documento.titulo, roteiroParaPerfilDark(perfil.nome, dados.roteiro, dados.perfis));
          const { data: jaTem } = await db.from("esteira_dark_roteiros").select("data_postagem").eq("perfil_id", perfil.id);
          const marcados = (jaTem ?? []) as { data_postagem: string | null }[];
          let ok = 0;
          for (const v of doPerfil) {
            const data = proximoDiaLivre(marcados, hojeBrasilia());
            const r = await subirRoteiroDark(perfil, { titulo: v.titulo, texto: v.texto, data });
            if (!r.ok) continue;
            ok++; marcados.push({ data_postagem: data });
            if (!r.modoVivoLigado) toast.error(`${perfil.nome}: o Modo vivo não ligou (só o Davi liga)`);
            if (!r.avisouLauro) toast.error(`${perfil.nome}: roteiro salvo, mas o Lauro não foi avisado`);
          }
          if (ok) foram.push(perfil.nome);
          if (ok < doPerfil.length) toast.error(`${perfil.nome}: ${doPerfil.length - ok} roteiro(s) não subiram`);
        }
        if (foram.length) {
          destinos = { ...destinos, dark: { em: agora, perfis: [...new Set([...(destinos.dark?.perfis ?? []), ...foram])] } };
          await guardar(destinos);
          toast.success(`Vídeo dark: o Lauro recebeu (${foram.join(", ")})`);
        }
      }
      if (davi) {
        // O gatilho do banco cria a tarefa do Junior quando o card do Instalivros ENTRA em Gravação.
        if (!["ideia", "roteiro"].includes(dados.status)) await db.from("videos_vertical").update({ status: "roteiro" }).eq("id", documento.id);
        const { error } = await db.from("videos_vertical").update({ status: "gravacao" }).eq("id", documento.id);
        if (error) toast.error("Não consegui enviar para o Davi");
        else { status = "gravacao"; destinos = { ...destinos, davi: { em: agora } }; await guardar(destinos, status); toast.success(dados.destinos.davi ? "Já tinha ido para o Davi: o Junior não faz uma segunda versão" : "Enviado: o Junior vai escrever a versão do Davi"); }
      }
      if (destinos.clone !== dados.destinos.clone || destinos.dark !== dados.destinos.dark || destinos.davi !== dados.destinos.davi) onFechar();
    } finally { setEnviando(false); }
  };

  const opcao = (marcada: boolean, mudar: (v: boolean) => void, Icone: typeof Send, titulo: string, texto: string, ja?: string, filhos?: React.ReactNode) => (
    <div className={cn("rounded-xl border p-3 transition-colors", marcada ? "border-primary bg-primary/5" : "border-border")}>
      <label className="flex cursor-pointer items-start gap-3">
        <Checkbox checked={marcada} onCheckedChange={(v) => mudar(v === true)} disabled={vazio} className="mt-0.5" />
        <Icone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{titulo}</span><span className="block text-xs text-muted-foreground">{texto}</span>
          {ja && <span className="mt-0.5 block text-xs font-medium text-amber-600 dark:text-amber-400">{ja}</span>}</span>
      </label>
      {marcada && filhos}
    </div>
  );
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <Dialog open={!!documento} onOpenChange={(a) => { if (!a && !enviando) onFechar(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug">O que fazer com “{documento?.titulo}”?</DialogTitle>
          <DialogDescription>{!dados ? "Abrindo o documento…" : vazio ? "O documento ainda está sem roteiro: escreva antes de criar um vídeo." : `${n} roteiro${n === 1 ? "" : "s"} neste documento (${videos.reduce((s, v) => s + contarPalavras(v.texto), 0)} palavras). Pode marcar mais de uma opção.`}</DialogDescription>
        </DialogHeader>
        {!dados ? <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-muted-foreground" /> : (
          <div className="space-y-2">
            {instalivros && opcao(clone, setClone, Clapperboard, "Criar vídeo do Instalivros", `Gera no Core Clone (gasta crédito: ${n} vídeo${n === 1 ? "" : "s"}) e o Danilo edita.`,
              dados.destinos.clone && `Já enviado em ${quando(dados.destinos.clone.em)}: marcar de novo gera outro vídeo.`,
              compridos.length > 0 && <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">{compridos.length === 1 ? "Um roteiro passa" : `${compridos.length} roteiros passam`} de {PALAVRAS_ARRISCADAS} palavras: o Core Clone pode cortar o vídeo. Dá para dividir marcando “Headline 1” e “Headline 2”.</p>)}
            {opcao(dark, setDark, Moon, "Criar vídeo dark", perfisDark.length ? "O Lauro produz e mostra para aprovar. Escolha os perfis." : "Este escritório ainda não tem perfil dark: cadastre na aba Dark.",
              dados.destinos.dark && `Já enviado para ${dados.destinos.dark.perfis.join(", ")} em ${quando(dados.destinos.dark.em)}.`,
              <div className="mt-2 flex flex-wrap gap-2 pl-10">
                {perfisDark.map((p) => { const sel = escolhidos.includes(p.id); return (
                  <button key={p.id} type="button" aria-pressed={sel} onClick={() => setEscolhidos((e) => (sel ? e.filter((x) => x !== p.id) : [...e, p.id]))}
                    className={cn("rounded-full border px-3 py-1 text-xs font-semibold", sel ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{p.nome}</button>); })}
              </div>)}
            {instalivros && opcao(davi, setDavi, UserRound, "Enviar para o Davi", "O Junior escreve a versão do @eu.daviqueiroz, que aparece nos Roteiros do Davi para aprovar.",
              dados.destinos.davi && `Já enviado em ${quando(dados.destinos.davi.em)}.`)}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" className="mr-auto" disabled={!dados || enviando} onClick={() => void soGuardar()}>Só deixar em Pronto</Button>
          <Button variant="outline" disabled={enviando} onClick={onFechar}>Cancelar</Button>
          <Button disabled={!algo || vazio || enviando || !dados} onClick={() => void enviar()}>{enviando ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}Enviar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
