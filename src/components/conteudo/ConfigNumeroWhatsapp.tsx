import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Camera, Check, ChevronDown, Loader2, Play, QrCode, UserRound } from "lucide-react";
import { SONS_DO_WHATSAPP, carregarToqueDoWhatsapp, escolherSom, playMensagemWhatsappSound, somEscolhido, type SomDoWhatsapp } from "@/lib/assistant/sound";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { confirmar } from "@/components/DialogosGlobais";
import { ConectarWhatsapp } from "@/components/quiz/ConectarWhatsapp";
import { TIPOS_GATILHO_WA } from "@/components/automacoes/FluxoEditor";
import { EXECUCOES_NO_MEIO, avisoAoLigar, mensagensDoFluxo } from "@/lib/whatsapp/automaticas";
import { isDesktop } from "@/lib/platform";
import { cn } from "@/lib/utils";
import type { GrafoFluxo } from "../../../supabase/functions/_shared/fluxo";

// Configurações do número (30/11/2026, Davi: "ver configurações, foto de perfil daquela conta, se tem alguma mensagem
// automática, para desabilitar ou habilitar"). Perfil fala com o WhatsApp pelo app do computador (src-tauri/src/whatsapp.rs);
// as mensagens automáticas são os mesmos interruptores que o robô do servidor lê no banco.
const db = supabase as unknown as SupabaseClient;

export function ConfigNumeroWhatsapp({ aberto, onFechar, conta, clienteId }: { aberto: boolean; onFechar: () => void; conta: string; clienteId?: string }) {
  const [guia, setGuia] = useState<"perfil" | "automaticas" | "som">("perfil");
  const guias = clienteId ? ([["perfil", "Perfil"], ["automaticas", "Mensagens automáticas"], ["som", "Som do aviso"]] as const) : ([["perfil", "Perfil"], ["som", "Som do aviso"]] as const);
  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a) onFechar(); }}>
      <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col">
        <DialogHeader>
          <DialogTitle>Configurações do número</DialogTitle>
          <DialogDescription>Perfil do WhatsApp e tudo o que é enviado sozinho neste projeto.</DialogDescription>
        </DialogHeader>
        <div className="flex rounded-lg bg-muted p-0.5 text-sm font-medium">
          {guias.map(([id, rotulo]) => (
            <button key={id} type="button" onClick={() => setGuia(id)}
              className={cn("flex-1 rounded-md py-1.5", guia === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{rotulo}</button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {guia === "som" ? <SomDoAviso /> : guia === "automaticas" && clienteId ? <Automaticas clienteId={clienteId} conta={conta} /> : <Perfil conta={conta} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- som do aviso

function SomDoAviso() {
  const [atual, setAtual] = useState<SomDoWhatsapp>(somEscolhido);
  const [temOriginal, setTemOriginal] = useState<boolean | null>(null);
  useEffect(() => { void carregarToqueDoWhatsapp().then(setTemOriginal); }, []);
  const ouvir = async (id: SomDoWhatsapp) => {
    if (id === "whatsapp") await carregarToqueDoWhatsapp();
    if (!playMensagemWhatsappSound(id)) window.setTimeout(() => playMensagemWhatsappSound(id), 200);   // o 1º clique ainda está liberando o áudio
  };
  return (
    <div className="space-y-2 py-1">
      {SONS_DO_WHATSAPP.map((s) => {
        const indisponivel = s.id === "whatsapp" && temOriginal === false;
        return (
          <div key={s.id} className={cn("flex items-center gap-3 rounded-lg border p-3", atual === s.id && "border-emerald-500")}>
            <Button size="icon" variant="outline" disabled={indisponivel} onClick={() => void ouvir(s.id)} aria-label={`Ouvir ${s.nome}`}><Play className="h-4 w-4" /></Button>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{s.nome}</p>
              <p className="text-xs text-muted-foreground">{indisponivel ? "Só toca no Hub aberto no seu Mac." : s.descricao}</p>
            </div>
            {atual === s.id ? <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"><Check className="h-4 w-4" />Em uso</span>
              : <Button size="sm" disabled={indisponivel} onClick={() => { escolherSom(s.id); setAtual(s.id); void ouvir(s.id); }}>Usar este</Button>}
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">Vale para este navegador. Vendas e quiz continuam com os sons deles.</p>
    </div>
  );
}

// ---------------------------------------------------------------- perfil

interface PerfilWa { nome: string | null; foto: string | null; numero: string | null; status: string }

/** O WhatsApp quer foto quadrada: corta o meio e reduz para 640 px, em JPEG. */
async function fotoQuadrada(arquivo: File): Promise<string> {
  const img = await createImageBitmap(arquivo);
  const lado = Math.min(img.width, img.height);
  const tela = document.createElement("canvas");
  tela.width = tela.height = Math.min(640, lado);
  tela.getContext("2d")!.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, tela.width, tela.height);
  return tela.toDataURL("image/jpeg", 0.9);
}

const numeroBonito = (id: string | null) => {
  const d = (id ?? "").split(/[@:]/)[0];
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : d ? `+${d}` : "";
};

function Perfil({ conta }: { conta: string }) {
  const [perfil, setPerfil] = useState<PerfilWa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [recado, setRecado] = useState("");
  const [novaFoto, setNovaFoto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [conectar, setConectar] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const c = await invoke<{ status: string; nome?: string | null; numero?: string | null }>("whatsapp_conexao", { conta });
      const p = c.status === "WORKING" ? await invoke<{ name?: string; picture?: string | null }>("whatsapp_perfil", { conta }) : null;
      setPerfil({ status: c.status, numero: c.numero ?? null, nome: p?.name ?? c.nome ?? null, foto: p?.picture ?? null });
      setNome(p?.name ?? c.nome ?? "");
      setErro(null);
    } catch (e) {
      const texto = typeof e === "string" ? e : "Não consegui falar com o WhatsApp.";
      // app aberto antes desta novidade: o comando só existe depois de reabrir
      setErro(texto.includes("whatsapp_perfil") ? "Feche e abra o app uma vez para liberar o perfil." : texto);
    }
  }, [conta]);
  useEffect(() => { if (isDesktop()) void carregar(); }, [carregar]);

  if (!isDesktop()) return <p className="py-8 text-center text-sm text-muted-foreground">O perfil do WhatsApp só abre pelo app do computador. As mensagens automáticas funcionam aqui também.</p>;
  if (erro) return <div className="space-y-3 py-8 text-center text-sm"><p className="text-destructive">{erro}</p><Button variant="outline" size="sm" onClick={() => void carregar()}>Tentar de novo</Button></div>;
  if (!perfil) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const mudar = async (campo: "nome" | "recado" | "foto", valor: string, aviso: string) => {
    const rotulo = { nome: "o nome", recado: "o recado", foto: "a foto" }[campo];
    if (!(await confirmar(`Trocar ${rotulo} deste WhatsApp?`, { botao: "Trocar", destrutivo: false, descricao: "Quem conversa com esse número passa a ver a mudança." }))) return;
    setSalvando(campo);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("whatsapp_perfil_mudar", { conta, campo, valor });
      toast.success(aviso);
      if (campo === "foto") setNovaFoto(null);
      if (campo === "recado") setRecado("");
      window.setTimeout(() => void carregar(), 2500);   // o WhatsApp leva um instante para devolver o dado novo
    } catch (e) { toast.error(typeof e === "string" ? e : `Não consegui trocar ${rotulo}`); }
    setSalvando(null);
  };

  const ligado = perfil.status === "WORKING";
  return (
    <div className="space-y-4 py-1">
      <div className="flex items-center gap-4">
        {novaFoto || perfil.foto
          ? <img src={novaFoto ?? perfil.foto!} alt="Foto de perfil" className="h-24 w-24 rounded-full border object-cover" />
          : <div className="flex h-24 w-24 items-center justify-center rounded-full border bg-muted"><UserRound className="h-10 w-10 text-muted-foreground" /></div>}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate font-semibold">{perfil.nome || "Sem nome"}</p>
          <p className="text-sm text-muted-foreground">{numeroBonito(perfil.numero)}</p>
          <p className="flex items-center gap-1.5 text-sm"><span className={cn("h-2 w-2 rounded-full", ligado ? "bg-emerald-500" : "bg-destructive")} />{ligado ? "Conectado" : `Desconectado (${perfil.status})`}</p>
          {!ligado && <Button size="sm" variant="outline" onClick={() => setConectar(true)}><QrCode className="mr-1.5 h-4 w-4" />Reconectar</Button>}
        </div>
      </div>
      {ligado && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fotoQuadrada(f).then(setNovaFoto).catch(() => toast.error("Não consegui abrir essa imagem")); }} />
            <Button size="sm" variant="outline" onClick={() => arquivo.current?.click()}><Camera className="mr-1.5 h-4 w-4" />Escolher outra foto</Button>
            {novaFoto && <>
              <Button size="sm" disabled={!!salvando} onClick={() => void mudar("foto", novaFoto.split(",")[1], "Foto trocada")}>{salvando === "foto" ? "Enviando…" : "Salvar foto"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setNovaFoto(null)}>Cancelar</Button>
            </>}
          </div>
          <label className="block text-sm font-medium">Nome que aparece
            <span className="mt-1 flex gap-2">
              <Input value={nome} maxLength={25} onChange={(e) => setNome(e.target.value)} />
              <Button disabled={!!salvando || !nome.trim() || nome.trim() === (perfil.nome ?? "")} onClick={() => void mudar("nome", nome.trim(), "Nome trocado")}>Salvar</Button>
            </span>
          </label>
          <label className="block text-sm font-medium">Recado
            <span className="mt-1 flex gap-2">
              <Input value={recado} maxLength={139} onChange={(e) => setRecado(e.target.value)} placeholder="Escreva o novo recado" />
              <Button disabled={!!salvando || !recado.trim()} onClick={() => void mudar("recado", recado.trim(), "Recado trocado")}>Salvar</Button>
            </span>
            <span className="mt-1 block text-xs font-normal text-muted-foreground">A conexão não deixa ler o recado atual, só trocar. Confira no celular.</span>
          </label>
        </>
      )}
      <ConectarWhatsapp aberto={conectar} conta={conta} onFechar={() => setConectar(false)} onConectado={() => void carregar()} />
    </div>
  );
}

// ---------------------------------------------------------------- mensagens automáticas

interface Entrega { id: string; nome: string; ativo: boolean; link: string | null; integrado: boolean; espera_seg: number; mensagem: string }
interface Fluxo { id: string; nome: string; ativo: boolean; grafo: GrafoFluxo; gatilho: string; gatilho_espera_min: number; gatilho_tag: string | null }
interface Dados { entregas: Entrega[]; semAcessoEntrega: boolean; fluxos: Fluxo[]; noMeio: { fluxo_id: string; conta: string | null }[]; agenteLigado: boolean; conversasDoAgente: number }

const espera = (min: number) => (min >= 1440 && min % 1440 === 0 ? `${min / 1440} dia(s)` : min >= 60 && min % 60 === 0 ? `${min / 60} h` : `${min} min`);

function Automaticas({ clienteId, conta }: { clienteId: string; conta: string }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [s, f, x, a, c] = await Promise.all([
      db.rpc("suporte_acesso_painel", { p_cliente: clienteId }),
      db.from("whatsapp_fluxos").select("id, nome, ativo, grafo, gatilho, gatilho_espera_min, gatilho_tag").eq("cliente_id", clienteId).order("nome"),
      db.from("whatsapp_fluxo_execucoes").select("fluxo_id, conta").eq("cliente_id", clienteId).in("estado", EXECUCOES_NO_MEIO).limit(1000),
      db.from("agentes_whatsapp").select("automatico").eq("cliente_id", clienteId).maybeSingle(),
      db.from("x1_agente_conversas").select("id", { count: "exact", head: true }).eq("cliente_id", clienteId).in("estado", ["abordar", "conversando", "aprovacao"]),
    ]);
    // sem estas leituras a tela mentiria ("nada ligado"): melhor dizer que falhou
    if (f.error || x.error || a.error || c.error) { setErro(true); return; }
    setErro(false);
    setDados({
      entregas: s.error ? [] : (s.data as { produtos: Entrega[] }).produtos, semAcessoEntrega: !!s.error,
      fluxos: (f.data ?? []) as Fluxo[], noMeio: (x.data ?? []) as Dados["noMeio"],
      agenteLigado: (a.data as { automatico?: boolean } | null)?.automatico !== false, conversasDoAgente: c.count ?? 0,
    });
  }, [clienteId]);
  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) return <div className="space-y-3 py-8 text-center text-sm"><p className="text-destructive">Não consegui ler as mensagens automáticas.</p><Button variant="outline" size="sm" onClick={() => void carregar()}>Tentar de novo</Button></div>;
  if (!dados) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const gravar = async (feito: () => PromiseLike<{ error: unknown; data?: unknown }>, aviso: string) => {
    setOcupado(true);
    const { error } = await feito();
    if (error) toast.error("Não consegui mudar. Talvez só o dono do projeto possa.");
    else toast.success(aviso);
    await carregar();
    setOcupado(false);
  };

  const ligarEntrega = async (p: Entrega, ligar: boolean) => {
    if (ligar && !p.link && !p.integrado) { toast.error("Falta o link de acesso. Coloque na aba Suporte do X1."); return; }
    if (!(await confirmar(`${ligar ? "Ligar" : "Desligar"} a mensagem de acesso de ${p.nome}?`, { botao: ligar ? "Ligar" : "Desligar", destrutivo: !ligar,
      descricao: ligar ? "Cada compra nova passa a receber a mensagem. Quem comprou antes não recebe sozinho." : "Quem comprar NÃO vai receber o acesso pelo WhatsApp." }))) return;
    await gravar(() => db.rpc("suporte_acesso_salvar", { p_produto: p.id, p_ativo: ligar, p_mensagem: p.mensagem, p_link: p.link ?? "", p_espera_seg: p.espera_seg }), ligar ? "Ligada" : "Desligada");
  };

  const ligarFluxo = async (f: Fluxo, ligar: boolean, quantos: number) => {
    if (ligar && mensagensDoFluxo(f.grafo).length === 0) { toast.error("Esse fluxo não tem mensagem ligada ao início."); return; }
    if (!(await confirmar(`${ligar ? "Ligar" : "Desligar"} “${f.nome}”?`, { botao: ligar ? "Ligar" : "Desligar", destrutivo: false,
      descricao: ligar ? avisoAoLigar(f.gatilho, f.gatilho_tag) : quantos ? `Ninguém novo entra. As ${quantos} pessoa(s) que estão no meio continuam: para parar também, use “Parar quem está no meio”.` : "Ninguém novo entra." }))) return;
    await gravar(() => db.from("whatsapp_fluxos").update({ ativo: ligar, atualizado_em: new Date().toISOString() }).eq("id", f.id), ligar ? "Fluxo ligado" : "Fluxo desligado");
  };

  const pararNoMeio = async (f: Fluxo, quantos: number) => {
    if (!(await confirmar(`Parar as ${quantos} pessoa(s) que estão no meio de “${f.nome}”?`, { botao: "Parar todas", destrutivo: true, descricao: "Elas não recebem mais nada desse fluxo. Não dá para retomar de onde pararam." }))) return;
    await gravar(() => db.from("whatsapp_fluxo_execucoes").update({ estado: "parado", motivo: "Parado por você nas configurações do número", atualizado_em: new Date().toISOString() })
      .eq("fluxo_id", f.id).in("estado", EXECUCOES_NO_MEIO), "Paradas");
  };

  const ligarAgente = async (ligar: boolean) => {
    if (!(await confirmar(`${ligar ? "Ligar" : "Desligar"} o agente automático (IA do X1)?`, { botao: ligar ? "Ligar" : "Desligar", destrutivo: false,
      descricao: ligar ? "Ele volta a cuidar das conversas que foram entregues a ele." : "Ele não aborda nem responde ninguém sozinho." }))) return;
    await gravar(() => db.from("agentes_whatsapp").upsert({ cliente_id: clienteId, automatico: ligar }), ligar ? "Agente ligado" : "Agente desligado");
  };

  return (
    <div className="space-y-5 py-1">
      <Secao titulo="Acesso depois da compra">
        {dados.semAcessoEntrega ? <Vazio>Só o dono do projeto vê esta parte.</Vazio> : dados.entregas.length === 0 ? <Vazio>Nenhum produto com envio de acesso.</Vazio> :
          dados.entregas.map((p) => (
            <Item key={p.id} nome={p.nome} detalhe={`${Math.round(p.espera_seg / 60)} min depois da compra`} ligado={p.ativo} ocupado={ocupado}
              onMudar={(v) => void ligarEntrega(p, v)} mensagens={[p.mensagem]} />
          ))}
      </Secao>
      <Secao titulo="Fluxos">
        {dados.fluxos.length === 0 ? <Vazio>Este projeto não tem fluxos.</Vazio> : dados.fluxos.map((f) => {
          const meio = dados.noMeio.filter((x) => x.fluxo_id === f.id);
          const antigo = meio.filter((x) => x.conta && x.conta !== conta).length;
          const g = TIPOS_GATILHO_WA.find((t) => t.valor === f.gatilho);
          return (
            <Item key={f.id} nome={f.nome} ligado={f.ativo} ocupado={ocupado} onMudar={(v) => void ligarFluxo(f, v, meio.length)}
              detalhe={`${g?.titulo ?? f.gatilho}${g?.espera ? ` (${espera(f.gatilho_espera_min)})` : ""}`} mensagens={mensagensDoFluxo(f.grafo)}>
              {meio.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{meio.length} no meio{antigo ? ` (${antigo} por outro número, onde começaram)` : ""}{f.ativo ? "" : ": ainda podem receber mensagem"}</span>
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={ocupado} onClick={() => void pararNoMeio(f, meio.length)}>Parar quem está no meio</Button>
                </div>
              )}
            </Item>
          );
        })}
      </Secao>
      <Secao titulo="Inteligência artificial">
        <Item nome="Agente automático do X1" detalhe={`${dados.conversasDoAgente} conversa(s) com ele agora`} ligado={dados.agenteLigado} ocupado={ocupado} onMudar={(v) => void ligarAgente(v)} />
      </Secao>
      <p className="text-xs text-muted-foreground">
        Para editar os textos: aba Quiz → X1 (Fluxos e Suporte). Saudação e mensagem de ausência criadas no WhatsApp Business ficam só no celular e não aparecem aqui.
      </p>
    </div>
  );
}

const Secao = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="space-y-2"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</h3>{children}</section>
);
const Vazio = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

function Item({ nome, detalhe, ligado, ocupado, onMudar, mensagens, children }: {
  nome: string; detalhe: string; ligado: boolean; ocupado: boolean; onMudar: (v: boolean) => void; mensagens?: string[]; children?: React.ReactNode;
}) {
  const [ver, setVer] = useState(false);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{nome}</p>
          <p className="text-xs text-muted-foreground">{detalhe}</p>
        </div>
        <span className={cn("text-xs font-medium", ligado ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{ligado ? "Ligado" : "Desligado"}</span>
        <Switch checked={ligado} disabled={ocupado} onCheckedChange={onMudar} aria-label={`${ligado ? "Desligar" : "Ligar"} ${nome}`} />
      </div>
      {children}
      {!!mensagens?.length && (
        <div>
          <button type="button" onClick={() => setVer(!ver)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", ver && "rotate-180")} />{ver ? "Esconder" : "Ver"} o que é enviado ({mensagens.length})
          </button>
          {ver && <ol className="mt-2 space-y-2">{mensagens.map((m, i) => <li key={i} className="whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-xs">{m}</li>)}</ol>}
        </div>
      )}
    </div>
  );
}
