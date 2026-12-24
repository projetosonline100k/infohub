import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Check, Copy, Loader2, MessageCircle, Search, UserPlus, Video as IconeVideo, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { confirmar } from "@/components/DialogosGlobais";
import { cn } from "@/lib/utils";
import { faltam, passaNoFiltro, passos, relogio, rodando, textoDoMomento, type Evento, type Filtro } from "@/lib/zapcut/painel";
import { rpc, type Detalhe, type Formato, type Pessoa, type Processo, type Treino, type Video } from "./api";
import { Barra, Selo, falhou, formatosDe, ha, hora, nomeDe, resumoPrefs, telefone, useAgora } from "./comum";
import { Edicao, LinhaVideo, Nome } from "./Pessoa";
import { BalaoTreino, CaixaDeTreino } from "./Treino";

const FILTROS: [Filtro, string][] = [["todos", "Todos"], ["ativos", "Ativos"], ["fila", "Em fila"], ["concluidos", "Concluídos"]];
const COR_EVENTO = { info: "bg-slate-400", ok: "bg-emerald-400", erro: "bg-red-400", ajuste: "bg-violet-400" };

function Avatar({ grande }: { grande?: boolean }) {
  return <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white", grande ? "h-11 w-11" : "h-9 w-9")}><MessageCircle className={grande ? "h-5 w-5" : "h-4 w-4"} /></span>;
}

function Cadastrar({ aoCadastrar }: { aoCadastrar: (id: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const [numero, setNumero] = useState("");
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      const id = await rpc<string>("zapcut_admin_cadastrar", { p_telefone: numero, p_nome: nome });
      toast.success("Número cadastrado: qualquer mensagem dele já chama o ZapCut");
      setAberto(false);
      setNumero("");
      setNome("");
      aoCadastrar(id);
    } catch (erro) {
      falhou(erro);
    } finally {
      setSalvando(false);
    }
  };
  if (!aberto) return <Button size="sm" className="w-full" onClick={() => setAberto(true)}><UserPlus className="mr-1.5 h-4 w-4" />Cadastrar número</Button>;
  return (
    <form onSubmit={salvar} className="space-y-2 rounded-xl border border-primary/60 p-2.5">
      <Input autoFocus inputMode="tel" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="DDD e número" aria-label="Número" className="h-9" />
      <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome (opcional)" aria-label="Nome" maxLength={80} className="h-9" />
      <p className="text-xs text-muted-foreground">Toda mensagem desse número no seu WhatsApp vai ser respondida pelo ZapCut.</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="flex-1" disabled={salvando || numero.replace(/\D/g, "").length < 10}>Cadastrar</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
      </div>
    </form>
  );
}

function RespondeSempre({ conta, aoMudar }: { conta: string; aoMudar: () => void }) {
  const diretos = useQuery({ queryKey: ["zapcut-adm", "diretos"], queryFn: () => rpc<string[]>("zapcut_admin_diretos"), refetchInterval: 8000 });
  const ligado = !!diretos.data?.includes(conta);
  const mudar = async (v: boolean) => {
    try {
      await rpc("zapcut_admin_direto", { p_conta: conta, p_ligar: v });
      await diretos.refetch();
      aoMudar();
    } catch (e) {
      falhou(e);
    }
  };
  return (
    <Linha titulo="Responde qualquer mensagem">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs text-muted-foreground">{ligado ? "Não precisa escrever zapcut." : "Só entra quando a pessoa escrever zapcut."}</span>
        <Switch aria-label="Responde qualquer mensagem" checked={ligado} disabled={!diretos.data} onCheckedChange={mudar} />
      </div>
    </Linha>
  );
}

function Lista({ pessoas, processos, escolhida, aoEscolher, aoMudar }: { pessoas: Pessoa[]; processos: Processo[]; escolhida: string | null; aoEscolher: (id: string) => void; aoMudar: () => void }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const agora = useAgora(30000);
  const vivos = new Set(processos.filter((p) => !["pronto", "erro"].includes(p.estado)).map((p) => p.conta_id));
  const termo = busca.trim().toLowerCase();
  const numeros = termo.replace(/\D/g, "");
  const lista = pessoas.filter((p) => passaNoFiltro(p, filtro, agora, vivos)
    && (!termo || (p.nome ?? "").toLowerCase().includes(termo) || p.id.startsWith(termo) || (numeros.length > 2 && p.telefone.includes(numeros))));
  return (
    <Card className="space-y-2 p-3">
      <Cadastrar aoCadastrar={(id) => { aoMudar(); aoEscolher(id); }} />
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, número ou ID" className="h-9 pl-8" />
      </div>
      <div className="flex flex-wrap gap-1">
        {FILTROS.map(([chave, nome]) => (
          <button key={chave} onClick={() => setFiltro(chave)}
            className={cn("rounded-full border px-2.5 py-1 text-xs", filtro === chave ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
            {nome} ({pessoas.filter((p) => passaNoFiltro(p, chave, agora, vivos)).length})
          </button>
        ))}
      </div>
      <div className="max-h-[70vh] space-y-1.5 overflow-y-auto">
        {lista.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">{pessoas.length ? "Ninguém neste filtro." : "Ninguém usou ainda."}</p>}
        {lista.map((p) => {
          const andando = processos.find((v) => v.conta_id === p.id && rodando(v.estado));
          return (
            <button key={p.id} onClick={() => aoEscolher(p.id)}
              className={cn("flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left", escolhida === p.id ? "border-primary bg-primary/10" : "border-border hover:bg-muted/60")}>
              <Avatar />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{nomeDe(p)}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{ha(p.ultima_atividade).replace(/^há /, "")}</span>
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className={cn("truncate text-xs", andando ? "text-violet-300" : "text-muted-foreground")}>
                    {p.bloqueada ? "Bloqueada" : andando ? textoDoMomento(andando) : !p.claude_ligado ? "Sem Claude" : `${p.videos} vídeo${p.videos === 1 ? "" : "s"} · ${p.prontos} entregue${p.prontos === 1 ? "" : "s"}`}
                  </span>
                  {andando ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-violet-300" /> : p.ultimo_estado && <Selo estado={p.ultimo_estado} />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

// o que está andando; sem nada andando, o último que deu erro
const videoDoMomento = (videos: Video[]) =>
  videos.find((v) => v.estado === "editando" || v.estado === "enviando") ?? [...videos].reverse().find((v) => v.estado === "na_fila")
  ?? (videos[0]?.estado === "erro" ? videos[0] : undefined);

function ProcessoAtual({ video, eventos }: { video: Video; eventos: Evento[] }) {
  const agora = useAgora();
  const etapas = passos(video, eventos, video.id);
  const erro = video.estado === "erro";
  return (
    <div className={cn("rounded-xl border p-3", erro ? "border-red-500/50 bg-red-500/10" : "border-primary/60 bg-primary/10")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <IconeVideo className={cn("h-5 w-5", erro ? "text-red-300" : "text-violet-300")} />
          <div>
            <p className="text-sm font-semibold text-foreground">Processo atual{video.versao > 1 && ` · ajuste (versão ${video.versao})`}</p>
            <p className="text-xs text-muted-foreground">{erro ? video.mensagem || "Deu erro" : textoDoMomento(video)}</p>
          </div>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          {video.iniciado_em && !erro && <p>Tempo: <b className="text-violet-300">{relogio((agora - new Date(video.iniciado_em).getTime()) / 1000)}</b></p>}
          <p>ID: #{video.id.slice(0, 6)}</p>
        </div>
      </div>
      <ol className="mt-3 grid grid-cols-5">
        {etapas.map((p, i) => (
          <li key={p.chave} className="relative flex flex-col items-center text-center">
            {i > 0 && <span className={cn("absolute right-1/2 top-[11px] h-0.5 w-full", p.situacao === "falta" ? "bg-muted" : p.situacao === "erro" ? "bg-red-400" : "bg-emerald-400")} />}
            <span className={cn("relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2",
              p.situacao === "feito" ? "border-emerald-400 bg-emerald-500 text-white" : p.situacao === "agora" ? "border-violet-300 bg-primary shadow-[0_0_12px_hsl(var(--primary))]"
                : p.situacao === "erro" ? "border-red-400 bg-red-500 text-white" : "border-muted-foreground/40 bg-card")}>
              {p.situacao === "feito" && <Check className="h-3.5 w-3.5" />}
              {p.situacao === "erro" && <X className="h-3.5 w-3.5" />}
              {p.situacao === "agora" && <span className="h-2 w-2 animate-pulse rounded-full bg-white" />}
            </span>
            <span className="mt-1 text-[11px] text-foreground">{p.nome}</span>
            <span className="text-[11px] text-muted-foreground">
              {p.situacao === "agora" && p.chave === "renderizando" && video.progresso != null ? `${video.progresso}%` : p.quando ? hora(p.quando) : "—"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function LinhaDoTempo({ pessoa, formatos, aoMudar }: { pessoa: Detalhe; formatos: Formato[]; aoMudar: () => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  type Item = { quando: string; chave: string; mensagem?: Detalhe["mensagens"][number]; video?: Video; treino?: Treino };
  const itens: Item[] = [
    ...pessoa.mensagens.filter((m) => m.de_mim || m.texto !== "[vídeo]").map((m) => ({ quando: m.criada_em, chave: m.id, mensagem: m })),
    ...pessoa.videos.map((v) => ({ quando: v.criado_em, chave: v.id, video: v })),
    ...pessoa.treinos.map((t) => ({ quando: t.criado_em, chave: t.id, treino: t })),
  ].sort((a, b) => new Date(a.quando).getTime() - new Date(b.quando).getTime());
  useEffect(() => { caixa.current?.scrollTo({ top: caixa.current.scrollHeight }); }, [itens.length]);

  return (
    <div ref={caixa} className="max-h-[50vh] min-h-[200px] space-y-2 overflow-y-auto rounded-xl border border-border bg-background/60 p-3">
      {!itens.length && <p className="text-sm text-muted-foreground">Sem mensagens.</p>}
      {itens.map(({ chave, mensagem: m, video: v, treino: t }) => v ? (
        <div key={chave} className="max-w-[92%]"><LinhaVideo video={v} formatos={formatos} aoMudar={aoMudar} /></div>
      ) : t ? (
        <BalaoTreino key={chave} treino={t} aoMudar={aoMudar} />
      ) : m && (
        <div key={chave} className={cn("flex", m.de_mim && "justify-end")}>
          <div className={cn("max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm text-foreground", m.de_mim ? "rounded-br-sm bg-primary/25" : "rounded-bl-sm bg-muted")}>
            {m.de_mim && <span className="mb-0.5 block text-[11px] font-semibold text-violet-300">ZapCut</span>}
            {m.texto.replace(/#c=[0-9a-f]+/g, "#c=•••")}
            <span className="mt-1 block text-[11px] text-muted-foreground">{ha(m.criada_em)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Registro({ eventos, curto }: { eventos: Evento[]; curto?: boolean }) {
  if (!eventos.length) return <p className="text-sm text-muted-foreground">Nada registrado ainda. O que acontecer com os próximos vídeos aparece aqui.</p>;
  return (
    <ul className={cn("space-y-2", !curto && "max-h-[65vh] overflow-y-auto pr-1")}>
      {eventos.map((e) => (
        <li key={e.id} className="flex gap-2 text-sm">
          <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", COR_EVENTO[e.tipo])} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn("text-foreground", curto && "truncate text-xs")}>{e.texto}{!curto && e.video_id && <span className="text-xs text-muted-foreground"> · #{e.video_id.slice(0, 6)}</span>}</span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                {!curto && `${new Date(e.criado_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} `}{hora(e.criado_em, true)}
              </span>
            </div>
            {!curto && e.detalhe && (e.detalhe.includes("\n") ? (
              <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Ver o detalhe</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-background p-2">{e.detalhe}</pre></details>
            ) : <p className="break-words text-xs text-muted-foreground">{e.detalhe}</p>)}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Linha({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <div className="border-t border-border py-2"><p className="text-xs text-muted-foreground">{titulo}</p><div className="text-sm text-foreground">{children}</div></div>;
}

function Detalhes({ p, formatos, ultimaAtividade, verLogs, aoMudar }: { p: Detalhe; formatos: Formato[]; ultimaAtividade: string; verLogs: () => void; aoMudar: () => void }) {
  const agora = useAgora();
  const video = p.videos.find((v) => v.estado === "editando" || v.estado === "enviando");
  const resta = video ? faltam(video, passos(video, p.eventos, video.id), agora) : null;
  const usados = [...new Set(p.videos.map((v) => v.formato_nome).filter(Boolean))].join(", ");
  const guardado = resumoPrefs(p.preferencias, formatos);
  const copiar = () => navigator.clipboard.writeText(p.telefone).then(() => toast.success("Número copiado"), () => toast.error("Não consegui copiar"));
  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-foreground">Detalhes</p>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", p.bloqueada ? "bg-red-500/15 text-red-300" : p.pausada ? "bg-muted text-muted-foreground" : "bg-emerald-500/15 text-emerald-300")}>
          {p.bloqueada ? "Bloqueada" : p.pausada ? "Fora da conversa" : "Ativa"}
        </span>
      </div>
      <button onClick={copiar} className="flex items-center gap-1.5 text-sm text-foreground">{telefone(p.telefone)}<Copy className="h-3.5 w-3.5 text-muted-foreground" /></button>
      <RespondeSempre conta={p.id} aoMudar={aoMudar} />
      <Linha titulo="Entrou">{ha(p.criada_em)}</Linha>
      <Linha titulo="Última atividade">{ha(ultimaAtividade)}</Linha>
      <Linha titulo="Formatos usados">{usados || "Nenhum ainda"}</Linha>
      <Linha titulo="Claude">
        {p.cerebro === "casa" ? "O do seu servidor" : p.claude_ligado ? `Chave própria (final ${p.chave_final})` : "Ainda não conectou"}
        {p.chave_erro && <p className="text-red-300">{p.chave_erro}</p>}
      </Linha>
      <Linha titulo="Guardado para ela">{guardado.length ? guardado.join(" · ") : "Edição padrão"}</Linha>
      {video && (
        <div className="space-y-1.5 rounded-xl border border-primary/60 p-3">
          <p className="text-sm font-semibold text-foreground">Processo em andamento</p>
          <div className="flex justify-between text-xs text-foreground"><span>{textoDoMomento({ ...video, progresso: null })}</span>{video.etapa === "renderizando" && <span>{video.progresso ?? 0}%</span>}</div>
          <Barra valor={video.etapa === "renderizando" ? video.progresso ?? 0 : 100} pulsa={video.etapa !== "renderizando"} />
          {resta != null && <p className="text-xs text-muted-foreground">Faltam uns {relogio(resta)} para montar</p>}
        </div>
      )}
      <div className="border-t border-border pt-2">
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-medium text-foreground">Últimos eventos</p>
          <button onClick={verLogs} className="text-xs font-medium text-violet-300">Ver tudo</button></div>
        <Registro eventos={p.eventos.slice(0, 6)} curto />
      </div>
    </Card>
  );
}

function Ficha({ id, todos, pessoa, aoMudar }: { id: string; todos: Formato[]; pessoa: Pessoa | undefined; aoMudar: () => void }) {
  const consulta = useQuery({ queryKey: ["zapcut-adm", "pessoa", id], queryFn: () => rpc<Detalhe | null>("zapcut_admin_pessoa", { p_conta: id }), refetchInterval: 4000 });
  const [aba, setAba] = useState("conversa");
  const p = consulta.data;
  if (!p) return <Card className="p-6 text-sm text-muted-foreground xl:col-span-2">{consulta.error ? consulta.error.message : "Carregando..."}</Card>;
  const atualizar = () => { consulta.refetch(); aoMudar(); };
  const formatos = formatosDe(todos, p.id);
  const atual = videoDoMomento(p.videos);
  const ultima = pessoa?.ultima_atividade ?? p.criada_em;
  const entregues = p.videos.filter((v) => v.estado === "pronto").length;

  const bloquear = async () => {
    if (!p.bloqueada && !(await confirmar(`Bloquear ${nomeDe(p)}? O ZapCut para de responder essa pessoa e os vídeos em espera são cancelados.`))) return;
    try {
      await rpc("zapcut_admin_bloquear", { p_conta: p.id, p_bloquear: !p.bloqueada });
      atualizar();
    } catch (e) {
      falhou(e);
    }
  };

  return (
    <>
      <Card className="min-w-0 space-y-3 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar grande />
            <div className="min-w-0">
              <Nome pessoa={p} aoMudar={atualizar} />
              <p className="text-xs text-muted-foreground">{p.videos.length} vídeo{p.videos.length === 1 ? "" : "s"} · {entregues} entregue{entregues === 1 ? "" : "s"} · última atividade {ha(ultima)}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={bloquear}><Ban className="mr-1.5 h-3.5 w-3.5" />{p.bloqueada ? "Desbloquear" : "Bloquear"}</Button>
        </div>
        <Tabs value={aba} onValueChange={setAba}>
          <TabsList className="h-auto max-w-full flex-wrap justify-start">
            <TabsTrigger value="conversa">Conversa</TabsTrigger>
            <TabsTrigger value="videos">Vídeos ({p.videos.length})</TabsTrigger>
            <TabsTrigger value="logs">Logs</TabsTrigger>
            <TabsTrigger value="jeito">Do jeito dela</TabsTrigger>
          </TabsList>
          <TabsContent value="conversa" className="space-y-3">
            {atual && <ProcessoAtual video={atual} eventos={p.eventos} />}
            <LinhaDoTempo pessoa={p} formatos={formatos} aoMudar={atualizar} />
            <CaixaDeTreino pessoa={p} formatos={formatos} aoMudar={atualizar} />
          </TabsContent>
          <TabsContent value="videos" className="space-y-2">
            {p.videos.length === 0 && <p className="py-4 text-sm text-muted-foreground">Ainda não mandou vídeo.</p>}
            {p.videos.map((v) => <LinhaVideo key={v.id} video={v} formatos={formatos} aoMudar={atualizar} />)}
          </TabsContent>
          <TabsContent value="logs"><Registro eventos={p.eventos} /></TabsContent>
          {/* a chave recria o formulário quando o ZapCut guarda algo novo, para salvar não apagar o que ele aprendeu */}
          <TabsContent value="jeito"><Edicao key={JSON.stringify(p.preferencias)} pessoa={p} formatos={formatos} aoSalvar={atualizar} /></TabsContent>
        </Tabs>
      </Card>
      <Detalhes p={p} formatos={formatos} ultimaAtividade={ultima} verLogs={() => setAba("logs")} aoMudar={atualizar} />
    </>
  );
}

export default function Conversas({ pessoas, processos, formatos, escolhida, aoEscolher, aoMudar }: {
  pessoas: Pessoa[]; processos: Processo[]; formatos: Formato[]; escolhida: string | null; aoEscolher: (id: string) => void; aoMudar: () => void;
}) {
  const atual = escolhida ?? pessoas[0]?.id ?? null;
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_270px]">
      <div className="lg:row-span-2 xl:row-span-1"><Lista pessoas={pessoas} processos={processos} escolhida={atual} aoEscolher={aoEscolher} aoMudar={aoMudar} /></div>
      {atual && <Ficha key={atual} id={atual} todos={formatos} pessoa={pessoas.find((p) => p.id === atual)} aoMudar={aoMudar} />}
    </div>
  );
}
