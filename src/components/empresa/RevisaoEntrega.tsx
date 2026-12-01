import { useMemo, useCallback, useEffect, useRef, useState } from "react";
import { EntregaSemDocumento } from "./EntregaSemDocumento";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowDown, ArrowLeft, ArrowUp, BarChart3, CheckCircle2, FileText, ExternalLink, Link2, QrCode, List, Loader2, MessageSquare, Monitor, Pencil, Play, Plus, Scale, Smartphone, Workflow } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { htmlLimpo } from "@/lib/conteudo/htmlLimpo";
import { SlidesDoDocumento } from "./SlidesDoDocumento";
import { aprovarEntrega } from "@/lib/empresa/entregas";
import { aprovarEPassarParaRoy, pareceEsbocoDeQuiz } from "@/lib/quiz/passarParaRoy";
import { diffBlocos, type Bloco } from "@/lib/conteudo/diffBlocos";
import { ConversaEntrega } from "./ConversaEntrega";
import { QuizPlayer } from "@/components/quiz/QuizPlayer";
import { MolduraCelularEscalada } from "@/components/quiz/MolduraCelular";
import { QrPrevia } from "@/components/quiz/QrPrevia";
import { FileiraQuiz } from "@/components/quiz/FileiraQuiz";
import { moverBloco, adicionarPergunta, AjustesDaTela, desligarCaptura, duplicarPergunta, EstruturaDoQuiz, excluirPergunta, excluirTelaExtra, faltasDaLamina, PreviaDaTela } from "@/components/quiz/EditorQuiz";
import { FluxoQuiz } from "@/components/quiz/FluxoQuiz";
import { ComparativoVersoes, type VersaoQuiz } from "@/components/quiz/ComparativoVersoes";
import { confirmar } from "@/components/DialogosGlobais";
import { MetricasDoQuiz } from "@/components/quiz/QuizMetricas";
import { faltasDoQuiz } from "@/lib/quiz/faltas";
import { AndamentoEntrega } from "./AndamentoEntrega";
import type { Andamento } from "./ConversaEntrega";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { laminasDoQuiz, linkDaPreviaDoQuiz, linkDoQuiz, ROTULO_STATUS, type EstruturaQuiz, type Lamina, type StatusQuiz } from "@/lib/quiz/quiz";
import { enviarCodigo, estadoDoCodigo } from "@/lib/desktop/codigoGit";
import { esperarSiteNoAr, situacaoDoCodigo, type SituacaoCodigo } from "@/lib/quiz/codigoNoAr";
import { isDesktop } from "@/lib/platform";
import { lerLugar, salvarLugar } from "@/lib/workspace/lugar";
import type { SupabaseClient } from "@supabase/supabase-js";

const db = supabase as unknown as SupabaseClient;   // quizzes ainda não está nos tipos gerados

// "Aprovar entrega" (pedido do Davi, 15/10): abre o documento que o
// funcionário entregou, pra ler ali mesmo e aprovar ou pedir ajuste. Ao lado,
// o chat com quem entregou (ConversaEntrega): é pela conversa que ele entende
// se é elogio, ajuste ou refazer (sem botão de refazer, pedido do Davi). Quando
// ele mexe no documento, a tela mostra ao vivo: o novo surgindo em verde e o
// que saiu riscado, sumindo.
const ESTILO_REVISAO = `
.rev-novo{background:rgb(16 185 129 / .12);border-left:3px solid rgb(16 185 129);padding-left:.5rem;border-radius:.25rem;
  animation:rev-escreve 1.1s steps(28,end) both;animation-delay:var(--atraso,0s)}
@keyframes rev-escreve{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.rev-removido{color:rgb(244 63 94);text-decoration:line-through;overflow:hidden;animation:rev-some 6s ease-in forwards}
.rev-removido *{color:inherit!important}
@keyframes rev-some{0%,70%{opacity:.8;max-height:600px}100%{opacity:0;max-height:0;margin:0}}
@media (prefers-reduced-motion:reduce){.rev-novo,.rev-removido{animation:none}}
`;
export interface TarefaParaRevisar { id: string; titulo: string }
interface Doc { id: string; titulo: string; conteudo: string | null; updated_at: string }

const CHAVE_MODO_DOC = "entrega:modo-doc";
/** Onde ele estava no editor do quiz, para voltar igual depois de atualizar a página (01/12). */
interface LugarNoQuiz { versao: string | null; tela: string | null; metricas: boolean }

export function RevisaoEntrega({ clienteId, tarefas, aberto, onFechar, onMudou }: {
  clienteId: string; tarefas: TarefaParaRevisar[]; aberto: boolean; onFechar: () => void; onMudou: () => void;
}) {
  const [modoDoc, setModoDoc] = useState<"slides" | "documento">(() => {
    try { return localStorage.getItem(CHAVE_MODO_DOC) === "documento" ? "documento" : "slides"; } catch { return "slides"; }
  });
  const mudarModoDoc = (m: "slides" | "documento") => { setModoDoc(m); try { localStorage.setItem(CHAVE_MODO_DOC, m); } catch { /* sem storage */ } };
  const [indice, setIndice] = useState(0);
  const [docs, setDocs] = useState<Doc[]>([]);
  // Quiz criado (etapa 2): o Davi testa aqui mesmo; o esboço fica na outra aba.
  const [quiz, setQuiz] = useState<{ id: string; titulo: string; slug: string; status: StatusQuiz; previa_token?: string; estrutura: EstruturaQuiz | null; estrutura_publicada?: EstruturaQuiz | null; variante_de?: string | null; versao?: number; ab_ativo?: boolean; ab_raiz_fora?: boolean } | null>(null);
  const faltasQuiz = useMemo(() => faltasDoQuiz(quiz?.estrutura), [quiz?.estrutura]);
  // 01/12 (Davi: "em vez de clicar para o lado, rolar para baixo e ver as métricas"): as métricas ficam embaixo do editor, na
  // mesma rolagem. Só carregam quando ele começa a descer, para o editor não buscar tudo à toa.
  // Abas do quiz: Testar / Em andamento (25/10, no lugar de "Esboço aprovado", que fica a um clique de dentro dela).
  // 02/11 (Davi: "mais fácil de usar, ver em qual etapa é cada coisa"): Editar (estrutura, tela grande e ajustes) é o
  // padrão; Visão geral é a fileira; Testar roda o quiz; Métricas funciona mesmo antes de aprovar.
  const [abaQuiz, setAbaQuiz] = useState<"editar" | "geral" | "testar" | "andamento" | "esboco">("editar");
  const verEsboco = abaQuiz === "andamento" || abaQuiz === "esboco";
  const [telaSel, setTelaSel] = useState<string | null>(null);
  // 03/11: canvas do fluxo (ou lista) + o celular editável à direita; "logica" é o formulário da tela.
  const [lateralQuiz, setLateralQuiz] = useState<"logica" | "conversa">("conversa");
  const [mapaQuiz, setMapaQuiz] = useState<"fluxo" | "lista">("fluxo");
  // Mapa mental no modo Testar (15/11, Davi: "mesmo no testar, ver o mapa mental e, conforme eu clico, aparecer nele"): destaca a tela em que o teste está.
  const [mapaNoTeste, setMapaNoTeste] = useState(() => { try { return localStorage.getItem("quiz-teste-mapa") === "1"; } catch { return false; } });
  const alternarMapaTeste = () => setMapaNoTeste((v) => { try { localStorage.setItem("quiz-teste-mapa", v ? "0" : "1"); } catch { /* sem armazenamento */ } return !v; });
  const [passoTeste, setPassoTeste] = useState<{ pos: number; perfil: string | null }>({ pos: 0, perfil: null });
  // Versões do quiz para teste A/B (15/11, Davi: "v2, v3… sem alterar o primeiro"): cada versão é um quiz próprio, ligado ao original (V1).
  const [raizId, setRaizId] = useState<string | null>(null);
  const [versoes, setVersoes] = useState<VersaoQuiz[]>([]);
  const [versaoSel, setVersaoSel] = useState<string | null>(null);   // null = o original (V1)
  const versaoSelRef = useRef<string | null>(null);
  versaoSelRef.current = versaoSel;
  const [comparando, setComparando] = useState(false);
  const [saltoTeste, setSaltoTeste] = useState<{ n: number; passo: number; perfil?: string | null; respostas?: Record<string, number> }>({ n: 0, passo: 0 });
  const laminas = useMemo(() => (quiz?.estrutura ? laminasDoQuiz(quiz.estrutura) : []), [quiz?.estrutura]);
  const iTela = Math.max(0, laminas.findIndex((l) => l.chave === telaSel));
  const tela = laminas[iTela];
  const telasProntas = useMemo(() => (quiz?.estrutura ? laminas.filter((l) => !faltasDaLamina(l, quiz.estrutura!, faltasQuiz).length).length : 0), [laminas, quiz?.estrutura, faltasQuiz]);
  const editorQuiz = !!quiz?.estrutura && abaQuiz === "editar" && !!tela;
  const rolagem = useRef<HTMLDivElement>(null);
  const secaoMetricas = useRef<HTMLElement>(null);
  const [carregarMetricas, setCarregarMetricas] = useState(false);
  // Enquanto o lugar guardado não foi reaplicado, nada é gravado por cima dele.
  const lugarPendente = useRef<(LugarNoQuiz & { emCurso: boolean }) | null>(null);
  const voltarNasMetricas = useRef(false);
  const [lugarAplicado, setLugarAplicado] = useState(0);
  const [nasMetricas, setNasMetricas] = useState(false);
  const aoRolar = () => {
    const caixa = rolagem.current, secao = secaoMetricas.current;
    if (!editorQuiz || !caixa || !secao) return;
    if (caixa.scrollTop > 24) setCarregarMetricas(true);
    setNasMetricas(secao.getBoundingClientRect().top - caixa.getBoundingClientRect().top < caixa.clientHeight / 2);
  };
  const irPara = (onde: "editor" | "metricas") => {
    if (onde === "metricas") setCarregarMetricas(true);
    const caixa = rolagem.current, secao = secaoMetricas.current;
    if (!caixa || !secao) return;
    caixa.scrollTo({ top: onde === "editor" ? 0 : caixa.scrollTop + secao.getBoundingClientRect().top - caixa.getBoundingClientRect().top, behavior: "smooth" });
  };
  const [andamento, setAndamento] = useState<Andamento | null>(null);
  // 25/10 (Davi): ver o quiz como no celular (é onde o lead abre). Fica lembrado neste navegador.
  // 25/10: e "em fileira" (todas as telas lado a lado, cada uma com editar e pedido ao agente), que é o padrão.
  type Vista = "computador" | "celular" | "fileira";
  const [vista, setVista] = useState<Vista>(() => {
    try { const v = localStorage.getItem("revisao:quiz-vista"); return v === "computador" || v === "celular" || v === "fileira" ? v : "fileira"; } catch { return "fileira"; }
  });
  const mudarVista = (v: Vista) => { setVista(v); try { localStorage.setItem("revisao:quiz-vista", v); } catch { /* sem armazenamento */ } };
  const noCelular = vista !== "computador";
  const [pedidoTela, setPedidoTela] = useState<{ id: number; texto: string } | null>(null);
  // Editar o quiz aqui mesmo (pedido do Davi, 15/10): clica no texto ou na imagem.
  // O quiz só recomeça quando a estrutura muda por fora (o Roy salvou).
  const [chaveQuiz, setChaveQuiz] = useState(0);
  const estruturaConhecida = useRef("");
  const [info, setInfo] = useState<{ observacao: string | null; responsavel: string | null; responsavelId: string | null } | null>(null);
  const [versao, setVersao] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [qrPrevia, setQrPrevia] = useState(false);
  const [escrevendo, setEscrevendo] = useState(false);   // o chat espera resposta: o documento pode mudar a qualquer momento
  const [mudancas, setMudancas] = useState<Record<string, Bloco[]>>({});
  const conhecidos = useRef<Record<string, string>>({});
  const primeiraMudanca = useRef<HTMLDivElement | null>(null);
  const tarefa = tarefas[Math.min(indice, tarefas.length - 1)];
  const tarefaId = tarefa?.id;
  const recarregarDoc = useCallback(() => setVersao((v) => v + 1), []);
  // Quiz já no ar (Conteúdo → Quiz → Editar): só conversa e edição, sem aprovar de novo.
  const noAr = quiz?.status === "publicado" || quiz?.status === "pausado";
  // 01/12 (Davi): no quiz o rodapé só repetia o "Publicar" do topo e o "Fechar" e comia altura. Sai ele e o X; fecha no Esc.
  const semRodape = !!quiz?.estrutura && (noAr || quiz.status === "revisar" || !!quiz.variante_de);

  useEffect(() => { if (aberto) setIndice(0); }, [aberto]);
  useEffect(() => {
    if (!aberto || !tarefaId) return;
    let vivo = true;
    if (versao === 0) setCarregando(true);
    void (async () => {
      const [{ data: d }, , { data: a }] = await Promise.all([
        supabase.from("documentos").select("id, titulo, conteudo, updated_at").eq("atividade_id", tarefaId).is("deleted_at", null).order("updated_at", { ascending: false }),
        db.from("quizzes").select("id, titulo, slug, status, previa_token, estrutura, estrutura_publicada, variante_de, versao, ab_ativo, ab_raiz_fora").eq("atividade_id", tarefaId).is("variante_de", null).order("criado_em", { ascending: false }).limit(1).maybeSingle()
          .then((r) => {
            if (!vivo) return;
            const novo = (r.data as typeof quiz) ?? null;
            setRaizId(novo?.id ?? null);
            if (versaoSelRef.current) return;   // há uma versão (V2…) aberta: não troca por cima dela
            const json = JSON.stringify(novo?.estrutura ?? null);
            if (json !== estruturaConhecida.current) { estruturaConhecida.current = json; setChaveQuiz((k) => k + 1); }
            setQuiz(novo);
          }),
        supabase.from("atividades").select("observacao, responsavel_id").eq("id", tarefaId).maybeSingle(),
      ]);
      const { data: m } = a?.responsavel_id ? await supabase.from("membros").select("nome").eq("id", a.responsavel_id).maybeSingle() : { data: null };
      if (!vivo) return;
      const lista = (d || []) as Doc[];
      // Versão nova de um documento que já estava na tela: guarda o que mudou pra animar.
      const novas: Record<string, Bloco[]> = {};
      for (const doc of lista) {
        const antes = conhecidos.current[doc.id];
        if (antes != null && antes !== (doc.conteudo ?? "")) novas[doc.id] = diffBlocos(antes, doc.conteudo ?? "");
        conhecidos.current[doc.id] = doc.conteudo ?? "";
      }
      if (Object.keys(novas).length) setMudancas((m) => ({ ...m, ...novas }));
      setDocs(lista);
      setInfo({ observacao: a?.observacao ?? null, responsavel: m?.nome ?? null, responsavelId: a?.responsavel_id ?? null });
      setCarregando(false);
    })();
    return () => { vivo = false; };
  }, [aberto, tarefaId, versao]);
  useEffect(() => { setVersao(0); setMudancas({}); conhecidos.current = {}; setQuiz(null); setVersaoSel(null); setVersoes([]); setRaizId(null); setAbaQuiz("editar"); setCarregarMetricas(false); setNasMetricas(false); lugarPendente.current = tarefaId ? { ...(lerLugar<LugarNoQuiz>(`quiz-editor:${tarefaId}`) ?? { versao: null, tela: null, metricas: false }), emCurso: false } : null; voltarNasMetricas.current = false; setTelaSel(null); setLateralQuiz("conversa"); setAndamento(null); estruturaConhecida.current = ""; }, [tarefaId]);
  // 19/11 (Davi: "em vez de eu apertar ⌘R"): com o quiz aberto, confere a cada 4 s se ele mudou no banco (o Roy ou o Claude Code
  // editaram) e recarrega sozinho. Só olha a data de atualização; se a estrutura for igual à que já está na tela, nada pisca.
  const quizVisto = useRef<string | null>(null);
  const quizAberto = quiz?.id ?? null;
  useEffect(() => {
    quizVisto.current = null;
    if (!aberto || !quizAberto) return;
    const conferir = async () => {
      if (document.hidden) return;
      const { data } = await db.from("quizzes").select("atualizado_em").eq("id", quizAberto).maybeSingle();
      const em = (data as { atualizado_em?: string } | null)?.atualizado_em ?? null;
      if (!em) return;
      const mudou = !!quizVisto.current && quizVisto.current !== em;
      quizVisto.current = em;
      if (!mudou) return;
      if (!versaoSelRef.current) { setVersao((v) => v + 1); return; }
      // Versão (V2…) aberta: recarrega só essa versão, sem trocar a tela escolhida no mapa.
      const { data: nova } = await db.from("quizzes").select("id, titulo, slug, status, previa_token, estrutura, estrutura_publicada, variante_de, versao, ab_ativo, ab_raiz_fora").eq("id", quizAberto).maybeSingle();
      if (!nova || versaoSelRef.current !== quizAberto) return;
      const json = JSON.stringify((nova as { estrutura?: unknown }).estrutura ?? null);
      if (json === estruturaConhecida.current) return;
      estruturaConhecida.current = json;
      setChaveQuiz((k) => k + 1);
      setQuiz(nova as NonNullable<typeof quiz>);
    };
    void conferir();
    const t = window.setInterval(() => void conferir(), 4000);
    return () => window.clearInterval(t);
  }, [aberto, quizAberto]);
  // Enquanto ele trabalha na resposta, confere o documento a cada 3 s (ele pode entregar por partes).
  useEffect(() => {
    if (!escrevendo) return;
    const t = window.setInterval(recarregarDoc, 3000);
    return () => window.clearInterval(t);
  }, [escrevendo, recarregarDoc]);
  useEffect(() => { primeiraMudanca.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [mudancas]);

  const depois = (msg: string) => {
    toast.success(msg);
    onMudou();
    if (tarefas.length > 1) setIndice((i) => Math.min(i, tarefas.length - 2)); else onFechar();
  };

  const aprovar = async () => {
    setSalvando(true);
    try { depois(await aprovarEntrega(tarefa.id, clienteId)); }
    catch { toast.error("Não consegui aprovar"); } finally { setSalvando(false); }
  };
  // Publicar (10/11, Davi): quiz em teste → publica (aprova); quiz no ar → leva as alterações ao mesmo link.
  const alteracoesNaoPublicadas = !!quiz && quiz.status === "publicado" && JSON.stringify(quiz.estrutura) !== JSON.stringify(quiz.estrutura_publicada ?? quiz.estrutura);
  // Publicar também envia o código do Mac ao GitHub e espera o site novo subir (18/11, Davi): só então publica o conteúdo.
  const [faseCodigo, setFaseCodigo] = useState<null | "enviando" | "atualizando">(null);
  const [segEspera, setSegEspera] = useState(0);
  const cancelouEspera = useRef(false);
  const [codigo, setCodigo] = useState<SituacaoCodigo>({ tipo: "desconhecido" });
  const [publicadoEm, setPublicadoEm] = useState<string | null>(null);
  useEffect(() => {
    if (!isDesktop() || !quiz) return;
    let vivo = true;
    const ver = () => { void situacaoDoCodigo().then((s) => { if (vivo) setCodigo(s); }); };
    ver();
    const t = setInterval(ver, 60000);
    return () => { vivo = false; clearInterval(t); };
  }, [quiz?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  /** true = o site no ar já tem o código do Mac (ou não é desktop); false = falhou, não publicar. */
  const garantirCodigo = async (): Promise<boolean> => {
    if (!isDesktop()) return true;
    cancelouEspera.current = false;
    setSegEspera(0);
    const est = await estadoDoCodigo(true);
    if (!est) { toast.error("Não consegui conferir o código no Mac. Não publiquei."); return false; }
    try {
      let commit = est.commit_local;
      if (est.pendentes > 0) {
        setFaseCodigo("enviando");
        commit = (await enviarCodigo()).commit_local;
      }
      setFaseCodigo("atualizando");
      const inicio = Date.now();
      const relogio = setInterval(() => setSegEspera(Math.floor((Date.now() - inicio) / 1000)), 1000);
      let res: Awaited<ReturnType<typeof esperarSiteNoAr>>;
      try { res = await esperarSiteNoAr(commit, { cancelado: () => cancelouEspera.current }); } finally { clearInterval(relogio); }
      if (res === "cancelado") { toast.message("Espera cancelada. Quiz não publicado."); return false; }
      if (res === "sem_checagem") {
        toast.error("Não consegui conferir o site (a checagem falhou 3 vezes). O código foi enviado.", {
          duration: 20000,
          action: { label: "Publicar mesmo assim", onClick: () => { void publicar(true); } },
        });
        return false;
      }
      if (res === "tempo") { toast.error("O código foi enviado, mas o site ainda não atualizou (passou de 6 min). Não publiquei o quiz: confira a Vercel e tente de novo."); return false; }
      setCodigo({ tipo: "ok" });
      return true;
    } catch (e) {
      toast.error(`Código NÃO enviado, quiz NÃO publicado: ${(e as Error).message}`, { duration: 12000 });
      return false;
    } finally { setFaseCodigo(null); }
  };
  const publicar = async (semConferirSite = false) => {
    if (!quiz) return;
    if (!semConferirSite && !(await garantirCodigo())) return;
    const marcarHorario = () => setPublicadoEm(format(new Date(), "HH:mm"));
    if (quiz.status === "revisar" && !quiz.variante_de) { await aprovar(); return; }
    if (quiz.status === "revisar" && quiz.variante_de) {   // versão (V2…): publica direto, sem passar pela aprovação da entrega
      setSalvando(true);
      try {
        const { error } = await db.from("quizzes").update({ status: "publicado", estrutura_publicada: quiz.estrutura }).eq("id", quiz.id);
        if (error) throw error;
        setQuiz({ ...quiz, status: "publicado", estrutura_publicada: quiz.estrutura });
        marcarHorario();
        toast.success(`V${quiz.versao} publicada: ela tem o próprio link. Para receber visitas do link principal, ligue "No teste A/B".`);
      } catch (e) { toast.error(`Não consegui publicar: ${(e as { message?: string })?.message ?? "erro"}`); } finally { setSalvando(false); }
      return;
    }
    setSalvando(true);
    try {
      const { error } = await db.from("quizzes").update({ estrutura_publicada: quiz.estrutura }).eq("id", quiz.id);
      if (error) throw error;
      setQuiz({ ...quiz, estrutura_publicada: quiz.estrutura });
      marcarHorario();
      toast.success(isDesktop() ? "Publicado ✓ — no ar no link" : "Publicado: as alterações já estão no link");
      onMudou?.();
    } catch { toast.error("Não consegui publicar"); } finally { setSalvando(false); }
  };
  const COLUNAS_QUIZ = "id, titulo, slug, status, previa_token, estrutura, estrutura_publicada, variante_de, versao, ab_ativo, ab_raiz_fora";
  const carregarVersoes = useCallback(async () => {
    if (!raizId) { setVersoes([]); return; }
    const { data } = await db.from("quizzes").select("id, versao, slug, status, ab_ativo").or(`id.eq.${raizId},variante_de.eq.${raizId}`).order("versao");
    setVersoes((data ?? []) as VersaoQuiz[]);
  }, [raizId]);
  useEffect(() => { void carregarVersoes(); }, [carregarVersoes, quiz?.status, quiz?.ab_ativo]);
  const abrirVersao = async (id: string | null) => {
    const alvo = id ?? raizId;
    if (!alvo) return;
    const { data } = await db.from("quizzes").select(COLUNAS_QUIZ).eq("id", alvo).maybeSingle();
    if (!data) { toast.error("Não consegui abrir essa versão"); return; }
    setVersaoSel(id);
    versaoSelRef.current = id;
    estruturaConhecida.current = JSON.stringify((data as NonNullable<typeof quiz>).estrutura ?? null);
    setChaveQuiz((k) => k + 1);
    setTelaSel(null);
    setQuiz(data as NonNullable<typeof quiz>);
  };
  useEffect(() => {
    const lugar = lugarPendente.current;
    if (!lugar || lugar.emCurso || !quiz || !raizId) return;
    lugar.emCurso = true;
    void (async () => {
      if (lugar.versao && lugar.versao !== raizId) await abrirVersao(lugar.versao);
      if (lugarPendente.current !== lugar) return;   // trocou de entrega no meio
      setTelaSel(lugar.tela);
      if (lugar.metricas) { voltarNasMetricas.current = true; setCarregarMetricas(true); }
      lugarPendente.current = null;
      setLugarAplicado((n) => n + 1);
    })();
  }, [quiz?.id, raizId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!tarefaId || !quiz || lugarPendente.current || voltarNasMetricas.current) return;
    salvarLugar(`quiz-editor:${tarefaId}`, { versao: versaoSel, tela: telaSel, metricas: nasMetricas } satisfies LugarNoQuiz);
  }, [tarefaId, quiz?.id, versaoSel, telaSel, nasMetricas, lugarAplicado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!voltarNasMetricas.current || !editorQuiz || !carregarMetricas) return;
    const t = window.setTimeout(() => {
      const caixa = rolagem.current, secao = secaoMetricas.current;
      voltarNasMetricas.current = false;
      if (!caixa || !secao) return;
      caixa.scrollTop += secao.getBoundingClientRect().top - caixa.getBoundingClientRect().top;
      setNasMetricas(true);
    }, 300);   // o diálogo termina de abrir antes
    return () => window.clearTimeout(t);
  }, [editorQuiz, carregarMetricas, lugarAplicado]);
  const novaVersao = async () => {
    if (!quiz || !raizId) return;
    const original = versoes.find((v) => v.id === raizId);
    const n = Math.max(1, ...versoes.map((v) => v.versao)) + 1;
    const base = (original?.slug ?? quiz.slug).slice(0, 54);
    setSalvando(true);
    try {
      const id = crypto.randomUUID();
      const { error } = await db.from("quizzes").insert({ id, cliente_id: clienteId, titulo: quiz.titulo, slug: `${base}-v${n}`, status: "revisar", estrutura: quiz.estrutura, variante_de: raizId, versao: n });
      if (error) throw error;
      await carregarVersoes();
      await abrirVersao(id);
      toast.success(`V${n} criada como cópia de V${quiz.versao ?? 1}: mude o que quiser, o original não é alterado`);
    } catch (e) { toast.error(`Não consegui criar a versão: ${(e as { message?: string })?.message ?? "erro"}`); } finally { setSalvando(false); }
  };
  const alternarAb = async () => {
    if (!quiz || !quiz.variante_de) return;
    const novo = !quiz.ab_ativo;
    const { error } = await db.from("quizzes").update({ ab_ativo: novo }).eq("id", quiz.id);
    if (error) { toast.error("Não consegui mudar o teste A/B"); return; }
    setQuiz({ ...quiz, ab_ativo: novo });
    toast.success(novo ? `V${quiz.versao} entra no teste A/B: o link do quiz passa a sortear entre as versões publicadas` : `V${quiz.versao} saiu do teste A/B`);
  };
  // Original (V1) fora do sorteio: o link do quiz sorteia só entre as versões marcadas (teste "com × sem abertura", sem o V1 no meio).
  const alternarRaizFora = async () => {
    if (!quiz || quiz.variante_de) return;
    const novo = !quiz.ab_raiz_fora;
    const { error } = await db.from("quizzes").update({ ab_raiz_fora: novo }).eq("id", quiz.id);
    if (error) { toast.error("Não consegui mudar o sorteio do original"); return; }
    setQuiz({ ...quiz, ab_raiz_fora: novo });
    toast.success(novo ? "O original saiu do sorteio: o link passa a sortear só entre as versões marcadas no teste A/B" : "O original voltou ao sorteio");
  };
  const passarParaRoy = async () => {
    setSalvando(true);
    try { depois(await aprovarEPassarParaRoy(tarefa.id, clienteId)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não consegui passar para o Roy"); } finally { setSalvando(false); }
  };
  const salvarQuiz = async (estrutura: EstruturaQuiz) => {
    if (!quiz) return;
    estruturaConhecida.current = JSON.stringify(estrutura);
    setQuiz({ ...quiz, estrutura });
    const { error } = await db.from("quizzes").update({ estrutura }).eq("id", quiz.id);
    if (error) toast.error("Não consegui salvar a mudança no quiz");
  };
  const enviarImagemQuiz = async (arquivo: File) => {
    const { data: u } = await supabase.auth.getUser();
    const ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const caminho = `${u.user?.id}/${quiz?.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("quiz-imagens").upload(caminho, arquivo, { contentType: arquivo.type || undefined });
    if (error) { toast.error(arquivo.type.startsWith("audio/") ? "Não consegui enviar o áudio (até 20 MB, mp3/m4a/wav)" : "Não consegui enviar a imagem (até 20 MB)"); throw error; }
    return supabase.storage.from("quiz-imagens").getPublicUrl(caminho).data.publicUrl;
  };
  // Caminho escolhido no mapa (ex.: gênero Mulher): a prévia mostra as imagens daquele caminho.
  const [variante, setVariante] = useState<{ pid: string; idx: number; nome: string } | null>(null);
  const escolherTela = (chave: string, v?: { pid: string; idx: number; nome: string }) => { setTelaSel(chave); setVariante(v ?? null); };
  // Apagar uma lâmina pelo fluxo (lixeira no bloco ou Delete) ou pelo botão da prévia; pede confirmação e dá para voltar pelo aviso.
  const excluirLamina = (l: Lamina) => {
    const est = quiz?.estrutura;
    if (!est) return;
    const i = laminas.findIndex((x) => x.chave === l.chave);
    const proxima = laminas[i + 1]?.chave ?? laminas[i - 1]?.chave ?? null;
    const nome = l.tipo === "captura" ? "o pedido de contato (nome e WhatsApp)" : `"${l.rotulo}"`;
    void confirmar(`Excluir ${nome}?`, { botao: "Excluir", destrutivo: true }).then((ok) => {
      if (!ok) return;
      const novo = l.tipo === "pergunta" ? excluirPergunta(est, l.indice!) : l.tipo === "tela" ? excluirTelaExtra(est, l.indice!) : l.tipo === "captura" ? desligarCaptura(est) : est;
      if (novo === est) return;
      void salvarQuiz(novo);
      setTelaSel(proxima);
      toast("Lâmina excluída", { action: { label: "Desfazer", onClick: () => void salvarQuiz(est) }, duration: 8000 });
    });
  };
  const pedirAoAgente = (texto: string) => {
    if (!info?.responsavelId) { toast.error("Esta entrega não tem chat com o agente"); return; }
    setPedidoTela({ id: Date.now(), texto });
    setLateralQuiz("conversa");
    toast.success("Pedido mandado para o chat");
  };
  // Esboço de quiz de outro funcionário (sem quiz ligado ainda): dá pra mandar pro Roy criar.
  const esbocoParaRoy = !quiz && !/^roy$/i.test(info?.responsavel ?? "") && pareceEsbocoDeQuiz(tarefa?.titulo, docs[0]?.titulo);
  let marcouPrimeira = false;

  return (
    <Dialog open={aberto && !!tarefa} onOpenChange={(a) => { if (!a) onFechar(); }}>
      <DialogContent
        // Com o X1 em tela cheia, o Esc sai só dela.
        onEscapeKeyDown={(e) => { if (document.querySelector("[data-x1-cheia]")) e.preventDefault(); }}
        className={cn("flex flex-col gap-3 overflow-hidden",
        // Em fileira a revisão ocupa quase a tela toda: cabem mais celulares, inteiros (25/10).
        quiz?.estrutura ? "h-[96vh] w-[98vw] max-w-[98vw] p-3 pb-2 sm:p-4 sm:pb-2" : "h-[92vh] max-w-6xl",
        // No computador sai o X (no celular ele fica: lá não existe Esc).
        semRodape && "md:[&>button]:hidden")}>
        {tarefa && (
          <>
            <style>{ESTILO_REVISAO}</style>
            <DialogHeader>
              <DialogTitle className="break-words pr-6 text-lg leading-snug">{tarefa.titulo}</DialogTitle>
              <DialogDescription className={cn("line-clamp-2 break-words", quiz?.estrutura && "sr-only")}>
                {info?.responsavel ? `${info.responsavel} entregou` : "Entrega"}{info?.observacao ? ` · ${info.observacao}` : ""}
              </DialogDescription>
            </DialogHeader>
            {tarefas.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {tarefas.map((t, i) => (
                  <button key={t.id} type="button" onClick={() => setIndice(i)}
                    className={cn("max-w-[220px] shrink-0 truncate rounded-full border px-2.5 py-1 text-xs", i === indice ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-muted")}>
                    {i + 1}. {t.titulo}
                  </button>
                ))}
              </div>
            )}
            {quiz?.estrutura && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {editorQuiz ? (
                  <button type="button" onClick={() => irPara(nasMetricas ? "editor" : "metricas")} title={nasMetricas ? "Subir para o editor" : "Ou role a tela para baixo"}
                    className="flex items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 text-sm font-medium hover:bg-muted/70">
                    {nasMetricas ? <><ArrowUp className="h-3.5 w-3.5" />Voltar ao editor</> : <><BarChart3 className="h-3.5 w-3.5" />Métricas<ArrowDown className="h-3.5 w-3.5" /></>}
                  </button>
                ) : (
                  <button type="button" onClick={() => setAbaQuiz("editar")} className="flex items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 text-sm font-medium hover:bg-muted/70">
                    <ArrowLeft className="h-3.5 w-3.5" />Voltar ao editor
                  </button>
                )}
                <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300">{ROTULO_STATUS[quiz.status]}</span>
                {/* Versões para teste A/B: V1 é o original; V2, V3… são cópias que você muda sem mexer nele. */}
                {versoes.length > 0 && (
                  <span className="flex items-center gap-1 rounded-full bg-muted p-0.5 text-xs">
                    {versoes.map((v) => {
                      const ativa = (versaoSel ?? raizId) === v.id;
                      return <button key={v.id} type="button" onClick={() => void abrirVersao(v.id === raizId ? null : v.id)} title={v.id === raizId ? "O quiz original" : `Versão ${v.versao}${v.ab_ativo ? " · no teste A/B" : ""}`}
                        className={cn("rounded-full px-2.5 py-0.5 font-semibold", ativa ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>V{v.versao}{v.ab_ativo && <span className="ml-1 text-[9px] font-normal text-emerald-600 dark:text-emerald-300">A/B</span>}</button>;
                    })}
                    <button type="button" onClick={() => void novaVersao()} disabled={salvando} title="Cria uma cópia deste quiz para testar uma mudança, sem alterar o original" className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-muted-foreground hover:text-foreground"><Plus className="h-3 w-3" />Nova versão</button>
                  </span>
                )}
                {quiz.variante_de && (
                  <button type="button" onClick={() => void alternarAb()} aria-pressed={!!quiz.ab_ativo} disabled={quiz.status !== "publicado" && !quiz.ab_ativo}
                    title={quiz.status !== "publicado" ? "Publique esta versão primeiro" : "Ligado: o link do quiz principal sorteia entre o original e as versões marcadas"}
                    className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-50", quiz.ab_ativo ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "hover:bg-muted")}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", quiz.ab_ativo ? "bg-emerald-500" : "bg-muted-foreground/50")} />No teste A/B</button>
                )}
                {!quiz.variante_de && versoes.length > 1 && (
                  <button type="button" onClick={() => void alternarRaizFora()} aria-pressed={!!quiz.ab_raiz_fora}
                    title="Ligado: o link deste quiz não mostra o original, só sorteia entre as versões marcadas no teste A/B (precisa de 2 ou mais)"
                    className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", quiz.ab_raiz_fora ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300" : "hover:bg-muted")}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", quiz.ab_raiz_fora ? "bg-amber-500" : "bg-muted-foreground/50")} />V1 fora do sorteio</button>
                )}
                {versoes.length > 1 && <button type="button" onClick={() => setComparando(true)} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted"><Scale className="h-3.5 w-3.5" />Comparar</button>}
                <button type="button" onClick={() => setAbaQuiz("andamento")} title="O que ainda falta e o que o agente está fazendo"
                  className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", faltasQuiz.length ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", verEsboco && "ring-1 ring-current")}>
                  {andamento?.esperando && <Loader2 className="h-3 w-3 animate-spin" />}{faltasQuiz.length ? `Pendências: ${faltasQuiz.length}` : "Sem pendências"}
                </button>
                {/* Link de teste (03/11): o mesmo do quiz publicado; antes de aprovar abre, mas não conta nas métricas. */}
                {(quiz.status === "revisar" || noAr) && (
                  <span className="flex items-center gap-1">
                    <button type="button" onClick={() => void navigator.clipboard.writeText(linkDoQuiz(quiz.slug)).then(() => toast.success("Link copiado: mande para o seu celular"))}
                      title={linkDoQuiz(quiz.slug)} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted"><Link2 className="h-3.5 w-3.5" />{noAr ? "Copiar link" : "Copiar link de teste"}</button>
                    <button type="button" onClick={() => void abrirLinkExterno(linkDoQuiz(quiz.slug))} title="Abrir no navegador" className="rounded-full border p-1 hover:bg-muted"><ExternalLink className="h-3.5 w-3.5" /></button>
                  </span>
                )}
                {/* Link de prévia (13/11): sempre o rascunho, mesmo publicado; abre sem login e não conta nas métricas. */}
                {quiz.previa_token && (
                  <button type="button" onClick={() => { void navigator.clipboard.writeText(linkDaPreviaDoQuiz(quiz.previa_token!)).then(() => toast.success("Link de prévia copiado: mostra o rascunho, sem publicar")); setQrPrevia(true); }}
                    title="Link secreto que mostra o rascunho, sem publicar" className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted"><QrCode className="h-3.5 w-3.5" />Link de prévia</button>
                )}
                {(quiz.status === "revisar" || (quiz.status === "publicado")) && (
                  <Button size="sm" className="h-7 gap-1.5 rounded-full px-3 text-xs" disabled={salvando || !!faseCodigo || escrevendo || (quiz.status === "publicado" && !alteracoesNaoPublicadas)}
                    title={quiz.status === "publicado" ? (alteracoesNaoPublicadas ? "Levar as alterações para o link do quiz" : "O link já está igual a esta versão") : "Publicar o quiz: o link passa a valer e a contar respostas"}
                    onClick={() => void publicar()}>
                    {salvando || faseCodigo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {faseCodigo === "enviando" ? "Enviando código…" : faseCodigo === "atualizando" ? `Atualizando o site… ${Math.floor(segEspera / 60)}:${String(segEspera % 60).padStart(2, "0")}` : quiz.status === "revisar" ? "Publicar" : alteracoesNaoPublicadas ? "Publicar alterações" : "Publicado"}
                  </Button>
                )}
                {faseCodigo === "atualizando" && (
                  <button type="button" onClick={() => { cancelouEspera.current = true; }} className="rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted">Cancelar</button>
                )}
                {isDesktop() && codigo.tipo !== "desconhecido" && (
                  <span className={cn("text-[11px] font-medium", codigo.tipo === "ok" ? "text-emerald-600 dark:text-emerald-300" : "text-amber-600 dark:text-amber-300")}
                    title="Código do app que está no link público (Vercel) comparado ao que está no Mac">
                    {codigo.tipo === "ok" ? "Código no ar: ✓ atualizado" : codigo.tipo === "pendente" ? `⚠ ${codigo.pendentes} ${codigo.pendentes === 1 ? "mudança" : "mudanças"} de código ainda não enviadas` : "⏳ Código enviado, o site está atualizando"}
                  </span>
                )}
                {publicadoEm && !alteracoesNaoPublicadas && <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-300">Publicado ✓ — no ar no link às {publicadoEm}</span>}
                {alteracoesNaoPublicadas && <span className="flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />alterações ainda não publicadas</span>}
                <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                  {telasProntas} de {laminas.length} telas prontas
                  <span className="h-1.5 w-28 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${laminas.length ? (telasProntas / laminas.length) * 100 : 0}%` }} /></span>
                </span>
              </div>
            )}
            <div ref={rolagem} onScroll={aoRolar} className={cn("min-h-0 flex-1", editorQuiz ? "overflow-y-auto overflow-x-hidden" : "flex flex-col")}>
            <div className={cn("flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto md:flex-row md:overflow-hidden",
              // O editor deixa um pedaço aparecendo embaixo: é por ali que se percebe que dá para rolar até as métricas.
              editorQuiz && "dark h-[calc(100%-3.25rem)] min-h-[520px] flex-none rounded-2xl bg-[#060a12] p-3 text-foreground")}>
              <div className={cn("min-h-[40vh] flex-1 overflow-y-auto rounded-lg border bg-background p-4 md:min-h-0", quiz?.estrutura && !verEsboco && vista !== "computador" && "flex flex-col", editorQuiz && "!flex-row gap-3 overflow-hidden !border-0 !bg-transparent !p-0")}>
                {quiz?.estrutura && abaQuiz === "testar" && (
                  <div className="mb-3 flex shrink-0 justify-center gap-1">
                    {(["celular", "computador"] as const).map((c) => {
                      const Icone = c === "celular" ? Smartphone : Monitor;
                      return (
                        <button key={c} type="button" onClick={() => mudarVista(c)}
                          className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs", (c === "celular") === noCelular ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted")}><Icone className="h-3.5 w-3.5" />{c === "celular" ? "Celular" : "Computador"}</button>
                      );
                    })}
                    <button type="button" onClick={alternarMapaTeste} aria-pressed={mapaNoTeste} title="Mostra o mapa mental do quiz ao lado e destaca a tela em que você está"
                      className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs", mapaNoTeste ? "border-cyan-400 bg-cyan-400/10 font-medium" : "hover:bg-muted")}><Workflow className="h-3.5 w-3.5" />Mapa mental</button>
                  </div>
                )}
                {quiz?.estrutura && abaQuiz === "editar" && tela ? (
                  <div className="flex min-h-0 min-w-0 flex-1 gap-3">
                  <div className="flex min-h-0 min-w-0 flex-col gap-2 rounded-2xl border border-white/10 bg-[#0a1019] p-3 md:w-[38%] md:max-w-[460px] md:flex-none">
                    <p className="flex shrink-0 items-center gap-2 text-base font-semibold text-white"><Workflow className="h-4 w-4 text-cyan-300" />Fluxo do quiz</p>
                    <div className="flex shrink-0 gap-1 self-start rounded-lg bg-muted p-0.5 text-xs">
                      {([["fluxo", Workflow, "Fluxo do quiz"], ["lista", List, "Lista de telas"]] as const).map(([m, Icone, rotulo]) => (
                        <button key={m} type="button" onClick={() => setMapaQuiz(m)} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1", mapaQuiz === m ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}><Icone className="h-3.5 w-3.5" />{rotulo}</button>
                      ))}
                    </div>
                    <div className="min-h-0 flex-1">
                      {mapaQuiz === "fluxo" ? (
                        <FluxoQuiz quizId={quiz.id} estrutura={quiz.estrutura} laminas={laminas} faltas={faltasQuiz} selecionada={tela.chave} varianteSel={variante} onEscolher={escolherTela}
                          onAdicionar={() => { const n = adicionarPergunta(quiz.estrutura!, tela); void salvarQuiz(n.estrutura); if (n.chave) escolherTela(n.chave); }} onExcluir={excluirLamina}
                          onReordenar={(origem, depoisDe) => {
                            const est = quiz.estrutura!;
                            const r = moverBloco(est, origem, depoisDe);
                            if (!r) { toast("Esse bloco já está nessa posição"); return; }
                            void salvarQuiz(r.estrutura);
                            if (r.chave) escolherTela(r.chave);
                            toast.success(`“${origem.rotulo.replace(/^P\d+\.\s*/, "").slice(0, 30)}” mudou de lugar`, { action: { label: "Desfazer", onClick: () => void salvarQuiz(est) }, duration: 8000 });
                          }} />
                      ) : (
                        <div className="mx-auto flex h-full max-w-xl flex-col"><EstruturaDoQuiz laminas={laminas} estrutura={quiz.estrutura} faltas={faltasQuiz} selecionada={tela.chave} onEscolher={escolherTela} /></div>
                      )}
                    </div>
                  </div>
                    <PreviaDaTela titulo={quiz!.titulo} estrutura={quiz!.estrutura!} lamina={tela!} numero={iTela + 1} total={laminas.length}
                      onAnterior={() => escolherTela(laminas[iTela - 1]?.chave ?? tela!.chave)} onProxima={() => escolherTela(laminas[iTela + 1]?.chave ?? tela!.chave)}
                      onMudar={(e) => void salvarQuiz(e)} onImagem={enviarImagemQuiz}
                      respostas={variante ? { [variante.pid]: variante.idx } : undefined} caminho={variante?.nome} laminas={laminas} onEscolher={escolherTela}
                      onDuplicar={tela!.tipo === "pergunta" ? () => { const n = duplicarPergunta(quiz!.estrutura!, tela!.indice!); void salvarQuiz(n.estrutura); if (n.chave) setTelaSel(n.chave); } : undefined}
                      onExcluir={(tela!.tipo === "pergunta" && quiz!.estrutura!.perguntas.length > 1) || tela!.tipo === "tela" ? () => excluirLamina(tela!) : undefined} />
                  </div>
                ) : quiz?.estrutura && abaQuiz === "geral" ? (
                  <FileiraQuiz quizId={quiz.id} titulo={quiz.titulo} estrutura={quiz.estrutura} editarTudo={false}
                    agente={andamento?.quem ?? info?.responsavel ?? "o agente"}
                    onMudar={(e) => void salvarQuiz(e)} onImagem={enviarImagemQuiz} onPedir={pedirAoAgente} />
                ) : quiz?.estrutura && abaQuiz === "testar" ? (
                  <div className="flex min-h-0 w-full flex-1 gap-3">
                    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
                      {noCelular ? (
                        <MolduraCelularEscalada escuro={quiz.estrutura.tema === "escuro"} visual={quiz.estrutura.visual}>
                          <QuizPlayer key={chaveQuiz} titulo={quiz.titulo} estrutura={quiz.estrutura} teste telaCheia irPara={saltoTeste} onPasso={(pos, perfil) => setPassoTeste({ pos, perfil })} />
                        </MolduraCelularEscalada>
                      ) : (
                        <QuizPlayer key={chaveQuiz} titulo={quiz.titulo} estrutura={quiz.estrutura} teste irPara={saltoTeste} onPasso={(pos, perfil) => setPassoTeste({ pos, perfil })} />
                      )}
                    </div>
                    {mapaNoTeste && (() => {
                      const atual = laminas.find((l) => l.passo === passoTeste.pos && (!l.perfil || l.perfil === passoTeste.perfil)) ?? laminas.find((l) => l.passo === passoTeste.pos) ?? laminas[0];
                      return (
                        <div className="hidden h-full min-h-[420px] w-[52%] min-w-[340px] shrink-0 flex-col rounded-2xl border border-white/10 bg-[#0a1019] p-3 md:flex">
                          <p className="mb-2 flex shrink-0 items-center gap-2 text-sm font-semibold text-white"><Workflow className="h-4 w-4 text-cyan-300" />Você está em: <span className="font-normal text-white/70">{atual?.rotulo ?? "—"}</span></p>
                          <div className="min-h-0 flex-1">
                            <FluxoQuiz quizId={quiz.id} estrutura={quiz.estrutura} laminas={laminas} faltas={faltasQuiz} selecionada={atual?.chave ?? ""} onEscolher={(chave, variante) => { const l = laminas.find((x) => x.chave === chave); if (l) setSaltoTeste((a) => ({ n: a.n + 1, passo: l.passo, perfil: l.perfil ?? null, respostas: variante ? { [variante.pid]: variante.idx } : undefined })); }}
                              onAdicionar={() => { /* o mapa do teste não cria telas */ }} />
                          </div>
                        </div>);
                    })()}
                  </div>
                ) : quiz?.estrutura && abaQuiz === "andamento" ? (
                  <AndamentoEntrega andamento={andamento} faltas={faltasQuiz} onTestar={() => setAbaQuiz("editar")} onVerEsboco={() => setAbaQuiz("esboco")} />
                ) : carregando ? (
                  <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
                ) : docs.length === 0 ? (
                  <EntregaSemDocumento tarefaId={tarefaId!} observacao={info?.observacao ?? null} />
                ) : docs.map((d) => (
                  <div key={d.id} className="mb-6 last:mb-0">
                    <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <FileText className="h-3.5 w-3.5" /><span className="min-w-0 flex-1 truncate">{d.titulo} · {format(new Date(d.updated_at), "d MMM, HH:mm", { locale: ptBR })}</span>
                      {/* 22/10 (Davi: "sou bem visual"): a entrega abre em slides; o texto corrido fica em "Documento". */}
                      <span className="flex shrink-0 rounded-md bg-muted p-0.5 text-[11px] font-medium">
                        {(["slides", "documento"] as const).map((m) => (
                          <button key={m} type="button" onClick={() => mudarModoDoc(m)}
                            className={modoDoc === m ? "rounded bg-background px-2 py-0.5 text-foreground shadow-sm" : "px-2 py-0.5 text-muted-foreground hover:text-foreground"}>
                            {m === "slides" ? "Slides" : "Documento"}
                          </button>
                        ))}
                      </span>
                    </p>
                    {modoDoc === "slides" ? (
                      <SlidesDoDocumento html={d.conteudo ?? ""}
                        mudou={(mudancas[d.id] ?? []).filter((b) => b.tipo === "novo").map((b) => b.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 50))} />
                    ) : mudancas[d.id] ? (
                      <article className="prose prose-sm max-w-none break-words dark:prose-invert prose-headings:mt-5 prose-a:text-primary">
                        {mudancas[d.id].map((b, k, todos) => {
                          const primeira = b.tipo !== "igual" && !marcouPrimeira;
                          if (primeira) marcouPrimeira = true;
                          const ordemNovo = todos.slice(0, k).filter((x) => x.tipo === "novo").length;
                          return (
                            <div key={b.chave} ref={primeira ? primeiraMudanca : undefined}
                              className={b.tipo === "novo" ? "rev-novo" : b.tipo === "removido" ? "rev-removido" : undefined}
                              style={b.tipo === "novo" ? ({ "--atraso": `${ordemNovo * 0.35}s` } as React.CSSProperties) : undefined}
                              dangerouslySetInnerHTML={{ __html: b.html }} />
                          );
                        })}
                      </article>
                    ) : (
                      <article className="prose prose-sm max-w-none break-words dark:prose-invert prose-headings:mt-5 prose-a:text-primary"
                        dangerouslySetInnerHTML={{ __html: htmlLimpo(d.conteudo ?? "") }} />
                    )}
                  </div>
                ))}
              </div>
              {(info?.responsavelId || editorQuiz) && (
                <div className={cn("flex h-[420px] shrink-0 flex-col gap-2 md:h-auto md:w-[360px]", editorQuiz && "rounded-2xl border border-white/10 bg-[#0a1019] p-3")}>
                  {editorQuiz && (
                    <div className="flex shrink-0 gap-1 rounded-lg bg-muted p-0.5 text-xs">
                      {([["conversa", MessageSquare, "Conversa com o agente"], ["logica", Pencil, "Editar a tela"]] as const).map(([a, Icone, rotulo]) => (
                        <button key={a} type="button" onClick={() => setLateralQuiz(a)}
                          className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1", lateralQuiz === a ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}><Icone className="h-3.5 w-3.5" />{rotulo}</button>
                      ))}
                    </div>
                  )}
                  {editorQuiz && lateralQuiz === "logica" && (
                    <div className="min-h-0 flex-1">
                      <AjustesDaTela estrutura={quiz!.estrutura!} lamina={tela!} numero={iTela + 1} chavePedido={`quiz-tela:${quiz!.id}:${tela!.chave}`}
                        agente={andamento?.quem ?? info?.responsavel ?? "o agente"} faltas={faltasQuiz} onMudar={(e) => void salvarQuiz(e)} onPedir={pedirAoAgente} />
                    </div>
                  )}
                  {/* Fica montada mesmo escondida: o chat não perde o andamento nem o rascunho. */}
                  {quiz?.variante_de && lateralQuiz === "conversa" && (
                    <p className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                      Você está na <b>V{quiz.versao}</b>: o que você pedir aqui o agente aplica só na <b>V{quiz.versao}</b>, sem mexer no V1 (original).</p>
                  )}
                  {info?.responsavelId && <div className={cn("min-h-0 flex-1", editorQuiz && lateralQuiz !== "conversa" && "hidden")}><ConversaEntrega key={tarefaId} prefixoMensagem={quiz?.variante_de ? `[Versão V${quiz.versao} do quiz]` : undefined} clienteId={clienteId} tarefaId={tarefa.id} membroId={info.responsavelId}
                    nome={info.responsavel ?? "Funcionário"} onDocumentoMudou={recarregarDoc} onEsperando={setEscrevendo} onAndamento={setAndamento} pedidoExterno={pedidoTela} /></div>}
                </div>
              )}
            </div>
            {editorQuiz && (
              <section ref={secaoMetricas} aria-label="Métricas do quiz" className="min-h-full pt-2">
                <button type="button" onClick={() => irPara("metricas")} className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border bg-muted/60 text-sm font-medium hover:bg-muted">
                  <BarChart3 className="h-4 w-4" />Métricas{!nasMetricas && <><span className="text-xs font-normal text-muted-foreground">role para baixo</span><ArrowDown className="h-3.5 w-3.5" /></>}
                </button>
                <div className="pt-2">
                  {carregarMetricas ? <MetricasDoQuiz key={quiz!.id} quiz={quiz!} /> : <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
                </div>
              </section>
            )}
            </div>
            <div className={cn("flex flex-wrap items-center justify-end gap-2", semRodape && "hidden")}>
              <p className={cn("mr-auto text-xs text-muted-foreground", quiz?.estrutura && "hidden")}>
                {escrevendo ? `${info?.responsavel ?? "Ele"} está trabalhando: o documento muda aqui na hora.`
                  : noAr ? "Quiz publicado: o que você ou o Roy mudarem fica em rascunho até você clicar em Publicar (no topo)."
                  : quiz?.status === "esboco" ? "Aprovar o esboço: o Roy começa a criar o quiz no Infopro."
                  : quiz?.status === "revisar" ? "Teste o quiz. Aprovar publica e libera o link."
                  : "Converse com ele: elogio, ajuste ou refazer, ele entende pela conversa."}
              </p>
              {(noAr || !!quiz?.variante_de) && <Button variant="outline" onClick={onFechar}>Fechar</Button>}
              {esbocoParaRoy && !noAr && (
                <Button variant="outline" className="gap-1.5" disabled={salvando || escrevendo} onClick={() => void passarParaRoy()}
                  title="Aprova o esboço e o Roy cria o quiz no Infopro (aba Quiz)">
                  <CheckCircle2 className="h-4 w-4" />Aprovar e passar pro Roy criar o quiz
                </Button>
              )}
              {!noAr && !quiz?.variante_de && <Button className="gap-1.5" disabled={salvando || escrevendo} title={escrevendo ? "Espere ele terminar a resposta" : undefined} onClick={() => void aprovar()}>
                {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{quiz?.status === "esboco" ? "Aprovar esboço" : quiz?.status === "revisar" ? "Aprovar e publicar" : "Aprovar"}
              </Button>}
            </div>
          </>
        )}
      </DialogContent>
      <ComparativoVersoes aberto={comparando} onFechar={() => setComparando(false)} clienteId={clienteId} versoes={versoes} />
      {quiz?.previa_token && <QrPrevia link={linkDaPreviaDoQuiz(quiz.previa_token)} aberto={qrPrevia} onFechar={() => setQrPrevia(false)} />}
    </Dialog>
  );
}
