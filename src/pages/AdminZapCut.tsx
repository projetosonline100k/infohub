import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowLeft, Ban, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { ehAdmin } from "@/lib/admin";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { confirmar } from "@/components/DialogosGlobais";
import { cn } from "@/lib/utils";

type Pessoa = {
  id: string; nome: string | null; telefone: string; claude_ligado: boolean; cerebro: string; chave_erro: string | null;
  bloqueada: boolean; pausada: boolean; personalizada: boolean; videos: number; prontos: number;
  ultimo_estado: string | null; ultima_atividade: string;
};
type PainelAdm = {
  numero: string | null; agora: string;
  servico: { quando: string; whatsapp: string; disco_livre_gb: number } | null;
  resumo: { hoje: number; semana: number; prontos: number; andando: number; erros: number };
  pessoas: Pessoa[];
};
type Video = {
  id: string; estado: string; estilo: string | null; pedido: string; versao: number; duracao: number | null; duracao_final: number | null;
  mensagem: string | null; resumo: string | null; palavras_cortadas: number; criado_em: string; da_para_refazer: boolean;
};
type Detalhe = {
  id: string; nome: string | null; telefone: string; cerebro: string; modelo: string; claude_ligado: boolean;
  chave_final: string | null; chave_erro: string | null; bloqueada: boolean; pausada: boolean; criada_em: string;
  preferencias: Record<string, string>; notas: string; videos: Video[];
  mensagens: { id: string; de_mim: boolean; texto: string; criada_em: string }[];
};

async function rpc<T>(nome: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(nome as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
}

const ESTADOS: Record<string, { texto: string; cor: string }> = {
  aguardando_claude: { texto: "Esperando conectar o Claude", cor: "bg-amber-500/15 text-amber-600" },
  aguardando_estilo: { texto: "Esperando escolher o estilo", cor: "bg-amber-500/15 text-amber-600" },
  na_fila: { texto: "Na fila", cor: "bg-sky-500/15 text-sky-600" },
  editando: { texto: "Editando", cor: "bg-sky-500/15 text-sky-600" },
  enviando: { texto: "Enviando", cor: "bg-sky-500/15 text-sky-600" },
  pronto: { texto: "Entregue", cor: "bg-emerald-500/15 text-emerald-600" },
  erro: { texto: "Deu erro", cor: "bg-destructive/15 text-destructive" },
  cancelado: { texto: "Cancelado", cor: "bg-muted text-muted-foreground" },
  expirado: { texto: "Expirou", cor: "bg-muted text-muted-foreground" },
};
const ESTILOS: [string, string][] = [["destaque", "Destaque"], ["limpo", "Limpo"], ["impacto", "Impacto"], ["cortes", "Só cortes"]];

// A primeira opção (valor vazio) é o comportamento padrão do ZapCut.
const CAMPOS: { chave: string; rotulo: string; opcoes: [string, string][] }[] = [
  { chave: "estilo", rotulo: "Estilo", opcoes: [["", "Perguntar a cada vídeo"], ...ESTILOS] },
  { chave: "velocidade", rotulo: "Velocidade", opcoes: [["", "Normal (1x)"], ["1.1", "1.1x"], ["1.2", "1.2x"], ["1.3", "1.3x"]] },
  { chave: "musica", rotulo: "Música de fundo", opcoes: [["", "Sem música"], ["gymnopedie-1", "Satie · Gymnopédie nº 1"], ["gymnopedie-3", "Satie · Gymnopédie nº 3"], ["gnossienne-1", "Satie · Gnossienne nº 1"], ["gnossienne-3", "Satie · Gnossienne nº 3"], ["clair-de-lune", "Debussy · Clair de lune"], ["air-bach", "Bach · Air"]] },
  { chave: "volume", rotulo: "Volume da música", opcoes: [["", "Baixo"], ["medio", "Médio"], ["alto", "Alto"]] },
  { chave: "cor", rotulo: "Cor do vídeo", opcoes: [["", "Original"], ["viva", "Mais viva"], ["quente", "Quente"], ["fria", "Fria"], ["pb", "Preto e branco"]] },
  { chave: "legenda_cor", rotulo: "Cor da legenda", opcoes: [["", "A do estilo"], ["amarelo", "Amarelo"], ["branco", "Branco"], ["verde", "Verde"], ["azul", "Azul"], ["rosa", "Rosa"]] },
  { chave: "legenda_tamanho", rotulo: "Tamanho da legenda", opcoes: [["", "O do estilo"], ["pequena", "Menor"], ["grande", "Maior"]] },
  { chave: "legenda_posicao", rotulo: "Posição da legenda", opcoes: [["", "A do estilo"], ["meio", "No meio"], ["baixo", "Mais embaixo"]] },
];

const ha = (d: string) => formatDistanceToNow(new Date(d), { locale: ptBR, addSuffix: true });
const mmss = (s: number | null) => (s == null ? "—" : `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`);
const telefone = (t: string) => t.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
const nomeDe = (p: { nome: string | null; telefone: string }) => p.nome || telefone(p.telefone);

function Selo({ estado }: { estado: string }) {
  const e = ESTADOS[estado] ?? { texto: estado, cor: "bg-muted text-muted-foreground" };
  return <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", e.cor)}>{e.texto}</span>;
}

function Edicao({ pessoa, aoSalvar }: { pessoa: Detalhe; aoSalvar: () => void }) {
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
      toast.error(e instanceof Error ? e.message : "Não consegui salvar");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {CAMPOS.map((c) => (
          <label key={c.chave} className="space-y-1 text-sm">
            <span className="text-muted-foreground">{c.rotulo}</span>
            <select
              value={prefs[c.chave] ?? ""}
              onChange={(e) => muda(c.chave, e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              {c.opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        ))}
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
    </div>
  );
}

function LinhaVideo({ video, aoMudar }: { video: Video; aoMudar: () => void }) {
  const [refazendo, setRefazendo] = useState(false);
  const [estilo, setEstilo] = useState(video.estilo ?? "destaque");
  const [pedido, setPedido] = useState(video.pedido);
  const esperando = ["aguardando_claude", "aguardando_estilo", "na_fila"].includes(video.estado);

  const agir = async (acao: "refazer" | "cancelar") => {
    try {
      await rpc("zapcut_admin_video", { p_video: video.id, p_acao: acao, p_estilo: acao === "refazer" ? estilo : null, p_pedido: acao === "refazer" ? pedido : null });
      toast.success(acao === "refazer" ? "Na fila. Quando ficar pronto, vai para o WhatsApp da pessoa." : "Cancelado");
      setRefazendo(false);
      aoMudar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não deu certo");
    }
  };

  return (
    <div className="rounded-lg border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Selo estado={video.estado} />
        <span className="font-medium text-foreground">{ESTILOS.find(([v]) => v === video.estilo)?.[1] ?? "Sem estilo"}</span>
        {video.versao > 1 && <span className="text-muted-foreground">v{video.versao}</span>}
        <span className="text-muted-foreground">{mmss(video.duracao)}{video.duracao_final != null && ` → ${mmss(video.duracao_final)}`}</span>
        <span className="ml-auto text-xs text-muted-foreground">{ha(video.criado_em)}</span>
      </div>
      {video.pedido && <p className="mt-1.5 text-foreground">Pedido: {video.pedido}</p>}
      {(video.mensagem || video.resumo) && <p className="mt-1 text-muted-foreground">{video.mensagem || video.resumo}</p>}
      {(video.da_para_refazer || video.estado === "aguardando_estilo" || esperando) && (
        <div className="mt-2 flex gap-1">
          {(video.da_para_refazer || video.estado === "aguardando_estilo") && !refazendo && (
            <Button variant="ghost" size="sm" onClick={() => setRefazendo(true)}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />{video.estado === "aguardando_estilo" ? "Editar por ela" : "Refazer"}
            </Button>
          )}
          {esperando && (
            <Button variant="ghost" size="sm" onClick={() => agir("cancelar")}><X className="mr-1.5 h-3.5 w-3.5" />Cancelar</Button>
          )}
        </div>
      )}
      {refazendo && (
        <div className="mt-2 space-y-2">
          <select value={estilo} onChange={(e) => setEstilo(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
            {ESTILOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
          <Textarea value={pedido} rows={2} maxLength={1000} onChange={(e) => setPedido(e.target.value)} placeholder="O que mudar neste vídeo (opcional)" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => agir("refazer")}>Editar e enviar para a pessoa</Button>
            <Button size="sm" variant="outline" onClick={() => setRefazendo(false)}>Voltar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Ficha({ id, aoMudar }: { id: string; aoMudar: () => void }) {
  const consulta = useQuery({ queryKey: ["zapcut-adm", id], queryFn: () => rpc<Detalhe | null>("zapcut_admin_pessoa", { p_conta: id }), refetchInterval: 10000 });
  const p = consulta.data;
  if (!p) return <Card className="p-6 text-sm text-muted-foreground">{consulta.error ? consulta.error.message : "Carregando..."}</Card>;
  const atualizar = () => { consulta.refetch(); aoMudar(); };

  const bloquear = async () => {
    if (!p.bloqueada && !(await confirmar(`Bloquear ${nomeDe(p)}? O ZapCut para de responder essa pessoa e os vídeos em espera são cancelados.`))) return;
    try {
      await rpc("zapcut_admin_bloquear", { p_conta: p.id, p_bloquear: !p.bloqueada });
      atualizar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não deu certo");
    }
  };

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{nomeDe(p)}</h2>
          <p className="text-sm text-muted-foreground">{telefone(p.telefone)} · entrou {ha(p.criada_em)}</p>
          <p className="text-sm text-muted-foreground">
            Claude: {p.cerebro === "casa" ? "o do seu servidor" : p.claude_ligado ? `chave própria (final ${p.chave_final})` : "ainda não conectou"}
            {p.chave_erro && <span className="text-destructive"> · {p.chave_erro}</span>}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={bloquear}><Ban className="mr-1.5 h-3.5 w-3.5" />{p.bloqueada ? "Desbloquear" : "Bloquear"}</Button>
      </div>
      <Tabs defaultValue="andamento">
        <TabsList>
          <TabsTrigger value="andamento">Andamento</TabsTrigger>
          <TabsTrigger value="edicao">Edição</TabsTrigger>
          <TabsTrigger value="conversa">Conversa</TabsTrigger>
        </TabsList>
        <TabsContent value="andamento" className="space-y-2">
          {p.videos.length === 0 && <p className="py-4 text-sm text-muted-foreground">Ainda não mandou vídeo.</p>}
          {p.videos.map((v) => <LinhaVideo key={v.id} video={v} aoMudar={atualizar} />)}
        </TabsContent>
        <TabsContent value="edicao"><Edicao key={p.id} pessoa={p} aoSalvar={atualizar} /></TabsContent>
        <TabsContent value="conversa" className="max-h-[60vh] space-y-2 overflow-y-auto">
          {p.mensagens.length === 0 && <p className="py-4 text-sm text-muted-foreground">Sem mensagens.</p>}
          {p.mensagens.map((m) => (
            <div key={m.id} className={cn("flex", m.de_mim && "justify-end")}>
              <div className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm text-foreground", m.de_mim ? "bg-primary/10" : "bg-muted")}>
                {m.texto.replace(/#c=[0-9a-f]+/g, "#c=•••")}
                <span className="mt-1 block text-[11px] text-muted-foreground">{m.de_mim ? "ZapCut" : "Pessoa"} · {ha(m.criada_em)}</span>
              </div>
            </div>
          ))}
        </TabsContent>
      </Tabs>
    </Card>
  );
}

export default function AdminZapCut() {
  const { user } = useAuth();
  const admin = ehAdmin(user?.email);
  const fila = useQueryClient();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const consulta = useQuery({ queryKey: ["zapcut-adm"], queryFn: () => rpc<PainelAdm>("zapcut_admin_painel"), enabled: admin, refetchInterval: 10000 });
  const d = consulta.data;

  if (!admin) return <p className="mt-24 text-center text-muted-foreground">Esta área é restrita ao administrador da conta.</p>;

  const parado = !d?.servico || new Date(d.agora).getTime() - new Date(d.servico.quando).getTime() > 4 * 60000;
  const noAr = !parado && d?.servico?.whatsapp === "WORKING";
  const atual = escolhida ?? d?.pessoas[0]?.id ?? null;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />Administração</Link>
        <h1 className="text-3xl font-bold text-foreground">ZapCut</h1>
        {d && (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-full", noAr ? "bg-emerald-500" : "bg-destructive")} />
            {noAr ? "No ar" : parado ? "Serviço sem sinal no servidor" : "WhatsApp desconectado"}
            {d.numero && <span>· número {telefone(d.numero)}</span>}
            {d.servico && <span>· {d.servico.disco_livre_gb} GB livres no servidor</span>}
          </p>
        )}
      </div>

      {consulta.error && <Card className="p-4 text-sm text-destructive">{consulta.error.message}</Card>}
      {!d && !consulta.error && <p className="text-muted-foreground">Carregando...</p>}

      {d && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            {([["Pessoas", d.pessoas.length], ["Vídeos em 24 h", d.resumo.hoje], ["Vídeos em 7 dias", d.resumo.semana], ["Andando agora", d.resumo.andando], ["Erros em 7 dias", d.resumo.erros]] as const).map(([t, n]) => (
              <Card key={t} className="p-3">
                <p className="text-xs text-muted-foreground">{t}</p>
                <p className="text-2xl font-semibold text-foreground">{n}</p>
              </Card>
            ))}
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[320px_1fr]">
            <div className="space-y-2">
              {d.pessoas.length === 0 && <p className="text-sm text-muted-foreground">Ninguém usou ainda.</p>}
              {d.pessoas.map((p) => (
                <button key={p.id} onClick={() => setEscolhida(p.id)}
                  className={cn("w-full rounded-lg border bg-card p-3 text-left", atual === p.id ? "border-primary" : "border-border hover:bg-muted/50")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-foreground">{nomeDe(p)}</span>
                    {p.bloqueada ? <span className="shrink-0 text-[11px] font-medium text-destructive">Bloqueada</span>
                      : p.ultimo_estado ? <Selo estado={p.ultimo_estado} />
                      : !p.claude_ligado && <span className="shrink-0 text-[11px] text-amber-600">Sem Claude</span>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {p.videos} vídeo{p.videos === 1 ? "" : "s"} · {p.prontos} entregue{p.prontos === 1 ? "" : "s"}{p.personalizada && " · edição personalizada"}
                  </p>
                  <p className="text-xs text-muted-foreground">Última atividade {ha(p.ultima_atividade)}</p>
                </button>
              ))}
            </div>
            {atual && <Ficha key={atual} id={atual} aoMudar={() => fila.invalidateQueries({ queryKey: ["zapcut-adm"] })} />}
          </div>
        </>
      )}
    </div>
  );
}
