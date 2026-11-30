// Aba "Meu quiz" do embaixador (30/11/2026): ele edita a CÓPIA dele com o mesmo editor do Hub. Não lê nem grava tabela:
// tudo passa por funções do banco, que recusam link novo e mudança de pagamento, WhatsApp, cupom e visual.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { AjustesDaTela, duplicarPergunta, EstruturaDoQuiz, excluirPergunta, excluirTelaExtra, PreviaDaTela, adicionarPergunta } from "@/components/quiz/EditorQuiz";
import { laminasDoQuiz, type EstruturaQuiz } from "@/lib/quiz/quiz";
import { linkDoEmbaixador, ORIGEM_PUBLICA } from "@/lib/embaixador";

const db = supabase as unknown as SupabaseClient;
interface Funil { tipo: string; passo: number; pessoas: number }
interface MeuQuiz { slug: string; titulo: string; status: string; estrutura: EstruturaQuiz; a_publicar: boolean; atualizado_em: string; funil: Funil[] }

export function QuizDoParceiro({ codigo }: { codigo: string }) {
  const { session } = useAuth();
  const [quiz, setQuiz] = useState<MeuQuiz | null | undefined>(undefined);
  const [estrutura, setEstrutura] = useState<EstruturaQuiz | null>(null);
  const [chave, setChave] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const versao = useRef("");
  const pendente = useRef<EstruturaQuiz | null>(null);
  const gravando = useRef<Promise<void> | null>(null);

  const carregar = useCallback(async () => {
    const { data, error } = await db.rpc("embaixador_quiz");
    if (error) { toast.error(error.message); setQuiz(null); return; }
    const q = data as MeuQuiz | null;
    setQuiz(q);
    if (q) { versao.current = q.atualizado_em; setEstrutura(q.estrutura); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  // Uma gravação por vez, sempre da versão mais nova da tela.
  const gravar = useCallback(() => {
    gravando.current ??= (async () => {
      setSalvando(true);
      while (pendente.current) {
        const alvo = pendente.current;
        pendente.current = null;
        const { data, error } = await db.rpc("embaixador_quiz_salvar", { p_estrutura: alvo, p_visto: versao.current });
        if (error) { pendente.current = null; toast.error(error.message); await carregar(); break; }
        versao.current = data as string;
        setQuiz((q) => (q ? { ...q, a_publicar: true } : q));
      }
      setSalvando(false);
      gravando.current = null;
    })();
    return gravando.current;
  }, [carregar]);
  const mudar = useCallback((e: EstruturaQuiz) => { setEstrutura(e); pendente.current = e; void gravar(); }, [gravar]);

  const enviarImagem = async (arquivo: File) => {
    const ext = (arquivo.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const caminho = `${session!.user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("quiz-imagens").upload(caminho, arquivo, { contentType: arquivo.type || undefined });
    if (error) { toast.error("Não consegui enviar a imagem."); throw error; }
    return supabase.storage.from("quiz-imagens").getPublicUrl(caminho).data.publicUrl;
  };

  async function publicar() {
    setPublicando(true);
    await gravando.current;
    const { error } = await db.rpc("embaixador_quiz_publicar");
    setPublicando(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Publicado. Quem abrir o seu link já vê a versão nova.");
    void carregar();
  }

  const laminas = useMemo(() => (estrutura ? laminasDoQuiz(estrutura) : []), [estrutura]);
  if (quiz === undefined) return <div className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>;
  if (!quiz || !estrutura) return <p className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">Seu quiz ainda não foi criado. Peça ao dono do projeto.</p>;

  const n = Math.max(0, laminas.findIndex((l) => l.chave === chave));
  const lamina = laminas[n];
  const link = linkDoEmbaixador(`${ORIGEM_PUBLICA}/quiz/${quiz.slug}`, codigo);
  const pessoas = (tipo: string) => quiz.funil.filter((f) => f.tipo === tipo).reduce((a, f) => Math.max(a, f.pessoas), 0);
  const aplicar = (r: { estrutura: EstruturaQuiz; chave?: string } | null) => { if (r) { mudar(r.estrutura); if (r.chave) setChave(r.chave); } };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Seu quiz</div>
          <div className="truncate text-xs text-muted-foreground">{link}</div>
        </div>
        <span className="text-xs text-muted-foreground">{salvando ? "Salvando…" : quiz.a_publicar ? "Há mudanças que ainda não foram ao ar" : "Tudo no ar"}</span>
        <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Link copiado"))}><Copy className="mr-1.5 h-4 w-4" />Copiar link</Button>
        <Button size="sm" variant="outline" asChild><a href={`${ORIGEM_PUBLICA}/quiz/${quiz.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="mr-1.5 h-4 w-4" />Abrir</a></Button>
        <Button size="sm" disabled={publicando || salvando || !quiz.a_publicar} onClick={() => void publicar()}>{publicando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Publicar</Button>
      </div>

      <div className="grid grid-cols-3 gap-3 text-center">
        {([["visita", "Abriram"], ["fim", "Chegaram ao resultado"], ["cta", "Clicaram em comprar"]] as const).map(([t, rotulo]) => (
          <div key={t} className="rounded-2xl border border-border bg-card p-3"><div className="text-2xl font-semibold tabular-nums">{pessoas(t)}</div><div className="text-xs text-muted-foreground">{rotulo} · 30 dias</div></div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">Você muda textos, perguntas, opções e imagens. Links, pagamento, cupom, WhatsApp e visual ficam com o dono do projeto.</p>

      <div className="flex flex-col gap-3 lg:h-[760px] lg:flex-row">
        <div className="flex max-h-72 flex-col gap-2 rounded-2xl border border-border bg-card p-2 lg:max-h-none lg:w-56">
          <div className="flex min-h-0 flex-1 flex-col"><EstruturaDoQuiz laminas={laminas} estrutura={estrutura} faltas={[]} selecionada={lamina.chave} onEscolher={setChave} /></div>
          <Button size="sm" variant="outline" onClick={() => aplicar(adicionarPergunta(estrutura, lamina))}>Adicionar pergunta</Button>
        </div>
        <div className="dark flex h-[720px] min-w-0 flex-1 text-foreground lg:h-auto">
          <PreviaDaTela titulo={quiz.titulo} estrutura={estrutura} lamina={lamina} numero={n + 1} total={laminas.length} laminas={laminas} onEscolher={setChave}
            onAnterior={() => setChave(laminas[Math.max(0, n - 1)].chave)} onProxima={() => setChave(laminas[Math.min(laminas.length - 1, n + 1)].chave)}
            onMudar={mudar} onImagem={enviarImagem}
            onDuplicar={lamina.tipo === "pergunta" ? () => aplicar(duplicarPergunta(estrutura, lamina.indice!)) : undefined}
            onExcluir={lamina.tipo === "pergunta" && estrutura.perguntas.length > 1 ? () => { mudar(excluirPergunta(estrutura, lamina.indice!)); setChave(""); }
              : lamina.tipo === "tela" ? () => { mudar(excluirTelaExtra(estrutura, lamina.indice!)); setChave(""); } : undefined} />
        </div>
        <div className="max-h-[600px] rounded-2xl border border-border bg-card p-3 lg:max-h-none lg:w-72">
          <AjustesDaTela key={lamina.chave} restrito estrutura={estrutura} lamina={lamina} numero={n + 1} chavePedido="" agente="" faltas={[]} onMudar={mudar} onPedir={() => undefined} />
        </div>
      </div>
    </div>
  );
}
