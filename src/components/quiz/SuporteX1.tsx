import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, Loader2, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { confirmar } from "@/components/DialogosGlobais";
import { Switch } from "@/components/ui/switch";

// Suporte do WhatsApp (28/11/2026, Davi: "mandar manualmente ou ativar alguma coisa de suporte, para mandar para quem comprou e não recebeu o acesso").
// Quem envia é o robô do servidor (scripts/entrega_acesso.py); aqui só se põe na fila, por funções que só o dono consegue chamar.
const db = supabase as unknown as SupabaseClient;

type Estado = "pendente" | "enviando" | "enviado" | "falhou";
interface ProdutoSuporte { id: string; nome: string; ativo: boolean; link: string | null; integrado: boolean; espera_seg: number; mensagem: string; teste: { estado: Estado; erro: string | null } | null }
interface Comprador {
  produto_id: string; email: string; nome: string | null; telefone: string | null; comprado_em: string;
  entrega: { estado: Estado; erro: string | null; enviado_em: string | null; proxima_em: string; manual: boolean } | null;
}
type Filtro = "faltando" | "enviados" | "todos";

const cartao = "rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-[#0c1b27] to-[#08121c] p-4";
const campo = "w-full rounded-xl border border-white/10 bg-[#060f17] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400/50";
const botao = "flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-400/10 px-3 py-1.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-40";
const botaoLeve = "flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-sm text-white/70 hover:text-white disabled:opacity-40";

const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const chaveDe = (c: Comprador) => `${c.produto_id}|${c.email}`;
const jaRecebeu = (c: Comprador) => c.entrega?.estado === "enviado";
const naFila = (c: Comprador) => c.entrega?.estado === "pendente" || c.entrega?.estado === "enviando";

function situacao(c: Comprador): { texto: string; cor: string } {
  const e = c.entrega;
  if (!e) return { texto: "Sem envio pelo Hub", cor: "text-amber-300" };
  if (e.estado === "enviado") return e.enviado_em ? { texto: `Enviado ${quando(e.enviado_em)}`, cor: "text-emerald-300" } : { texto: "Marcado como já recebeu", cor: "text-white/50" };
  if (e.estado === "falhou") return { texto: "Falhou", cor: "text-red-300" };
  if (e.estado === "enviando") return { texto: "Enviando…", cor: "text-sky-300" };
  return { texto: `Na fila para ${quando(e.proxima_em)}`, cor: "text-sky-300" };
}

export function SuporteX1({ quizId }: { quizId: string }) {
  const [produtos, setProdutos] = useState<ProdutoSuporte[] | null>(null);
  const [compradores, setCompradores] = useState<Comprador[]>([]);
  const [produtoId, setProdutoId] = useState<string | null>(null);
  const [erro, setErro] = useState(false);

  const carregar = useCallback(async () => {
    const { data: q } = await db.from("quizzes").select("cliente_id").eq("id", quizId).maybeSingle();
    const cliente = (q as { cliente_id: string } | null)?.cliente_id;
    if (!cliente) { setErro(true); return; }
    const { data, error } = await db.rpc("suporte_acesso_painel", { p_cliente: cliente });
    if (error) { setErro(true); return; }
    const d = data as { produtos: ProdutoSuporte[]; compradores: Comprador[] };
    setErro(false);
    setProdutos(d.produtos);
    setCompradores(d.compradores);
    setProdutoId((atual) => (atual && d.produtos.some((p) => p.id === atual) ? atual : d.produtos[0]?.id ?? null));
  }, [quizId]);
  useEffect(() => {
    void carregar();
    const t = window.setInterval(() => { if (!document.hidden) void carregar(); }, 10_000);
    return () => window.clearInterval(t);
  }, [carregar]);

  if (!produtos) return erro ? <p className={cn(cartao, "text-sm text-white/60")}>Não consegui abrir o Suporte. Tente recarregar a página.</p> : <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-white/40" /></div>;
  const produto = produtos.find((p) => p.id === produtoId);
  if (!produto) return <p className={cn(cartao, "text-sm text-white/60")}>Nenhum produto deste projeto tem o envio de acesso configurado (só o dono do projeto vê esta aba).</p>;

  return (
    <div className="space-y-3">
      {produtos.length > 1 && (
        <select value={produto.id} onChange={(e) => setProdutoId(e.target.value)} className={cn(campo, "w-auto")} aria-label="Produto">
          {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      )}
      <Configuracao key={produto.id} produto={produto} recarregar={carregar} />
      <Compradores key={`c-${produto.id}`} produto={produto} compradores={compradores.filter((c) => c.produto_id === produto.id)} recarregar={carregar} />
    </div>
  );
}

function Configuracao({ produto, recarregar }: { produto: ProdutoSuporte; recarregar: () => Promise<void> }) {
  const [mensagem, setMensagem] = useState(produto.mensagem);
  const [link, setLink] = useState(produto.link ?? "");
  const [minutos, setMinutos] = useState(String(produto.espera_seg / 60));
  const [salvando, setSalvando] = useState(false);
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const mudou = mensagem !== produto.mensagem || link !== (produto.link ?? "") || Number(minutos) * 60 !== produto.espera_seg;

  const salvar = async (ativo: boolean) => {
    if (!link.trim() && !produto.integrado) { toast.error("Coloque o link de acesso"); return false; }
    setSalvando(true);
    const { error } = await db.rpc("suporte_acesso_salvar", { p_produto: produto.id, p_ativo: ativo, p_mensagem: mensagem, p_link: link, p_espera_seg: Math.round((Number(minutos) || 0) * 60) });
    setSalvando(false);
    if (error) { toast.error(error.message.startsWith("A mensagem") || error.message.startsWith("O link") ? error.message : "Não consegui salvar"); return false; }
    await recarregar();
    return true;
  };

  const ligarDesligar = async (ligar: boolean) => {
    if (ligar) {
      const ok = await confirmar(`Ligar o envio automático? Cada compra nova recebe esta mensagem no WhatsApp ${minutos || 0} minuto(s) depois. Quem comprou antes não recebe sozinho.`, { botao: "Ligar", destrutivo: false });
      if (!ok) return;
    }
    if (await salvar(ligar)) toast.success(ligar ? "Envio automático ligado" : "Envio automático desligado");
  };

  const testar = async () => {
    if (mudou) { toast.error("Salve a mensagem antes de testar"); return; }
    const { error } = await db.rpc("suporte_acesso_testar", { p_produto: produto.id, p_telefone: telefone, p_email: email });
    if (error) { toast.error(error.message.startsWith("Coloque") ? error.message : "Não consegui mandar o teste"); return; }
    toast.success("Teste na fila: chega em alguns segundos");
    await recarregar();
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
      <div className={cn(cartao, "space-y-3")}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-white">Mensagem de acesso · {produto.nome}</p>
            <p className="text-xs text-white/50">Use {"{nome}"}, {"{email}"} (o da compra) e {"{link}"}.</p>
          </div>
          <label className="flex items-center gap-2 text-sm text-white/80">
            <Switch checked={produto.ativo} disabled={salvando} onCheckedChange={(v) => void ligarDesligar(v)} />
            {produto.ativo ? "Automático ligado" : "Automático desligado"}
          </label>
        </div>
        <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={11} className={cn(campo, "leading-relaxed")} aria-label="Mensagem de acesso" />
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1 text-xs text-white/50">Link de acesso
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className={cn(campo, "mt-1")} />
          </label>
          <label className="w-36 text-xs text-white/50">Minutos após a compra
            <input type="number" min={0} max={1440} value={minutos} onChange={(e) => setMinutos(e.target.value)} className={cn(campo, "mt-1")} />
          </label>
          <button type="button" className={botao} disabled={!mudou || salvando} onClick={async () => { if (await salvar(produto.ativo)) toast.success("Salvo"); }}>Salvar</button>
        </div>
      </div>
      <div className={cn(cartao, "h-fit space-y-2")}>
        <p className="font-semibold text-white">Testar no seu WhatsApp</p>
        <input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="WhatsApp com DDD" inputMode="tel" className={campo} />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail (opcional)" inputMode="email" className={campo} />
        <button type="button" className={cn(botao, "w-full")} disabled={!telefone.trim()} onClick={() => void testar()}><Send className="h-3.5 w-3.5" />Mandar teste</button>
        {produto.teste && (
          <p className={cn("text-xs", produto.teste.estado === "falhou" ? "text-red-300" : "text-white/60")}>
            Último teste: {produto.teste.estado === "enviado" ? "enviado" : produto.teste.estado === "falhou" ? "falhou" : "na fila"}
            {produto.teste.erro ? ` — ${produto.teste.erro}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}

function Compradores({ produto, compradores, recarregar }: { produto: ProdutoSuporte; compradores: Comprador[]; recarregar: () => Promise<void> }) {
  const [filtro, setFiltro] = useState<Filtro>("faltando");
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);

  const faltando = compradores.filter((c) => !jaRecebeu(c)).length;
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return compradores.filter((c) => (filtro === "todos" || (filtro === "enviados") === jaRecebeu(c))
      && (!t || [c.nome, c.email, c.telefone].some((v) => (v ?? "").toLowerCase().includes(t))));
  }, [compradores, filtro, busca]);
  // só quem não está na fila pode ser escolhido para o envio em lote; quem já recebeu só se reenvia um por um
  const selecionaveis = lista.filter((c) => !jaRecebeu(c) && !naFila(c)).slice(0, 100);
  const escolhidos = selecionaveis.filter((c) => marcados.has(chaveDe(c)));

  const enviar = async (alvos: Comprador[]) => {
    const um = alvos.length === 1 ? alvos[0] : null;
    const texto = um
      ? `${jaRecebeu(um) ? "Essa pessoa já consta como recebida. Mandar de novo" : "Mandar a mensagem de acesso"} para ${um.nome || um.email} (${um.telefone || "sem telefone"})?${um.entrega?.estado === "falhou" ? " Confira antes se a mensagem já não chegou na conversa." : ""}`
      : `Mandar a mensagem de acesso para ${alvos.length} pessoas? Sai uma a cada 45 segundos (cerca de ${Math.ceil((alvos.length * 45) / 60)} min).`;
    if (!(await confirmar(texto, { botao: "Mandar", destrutivo: false }))) return;
    setOcupado(true);
    const { data, error } = await db.rpc("suporte_acesso_enviar", { p_produto: produto.id, p_emails: alvos.map((a) => a.email) });
    setOcupado(false);
    if (error) { toast.error("Não consegui colocar na fila"); return; }
    setMarcados(new Set());
    toast.success(data === 1 ? "1 mensagem na fila" : `${data} mensagens na fila`);
    await recarregar();
  };

  const marcar = async (c: Comprador) => {
    if (!(await confirmar(`Marcar que ${c.nome || c.email} já recebeu o acesso? Nada é enviado${naFila(c) ? " e sai da fila" : ""}.`, { botao: "Marcar", destrutivo: false }))) return;
    const { error } = await db.rpc("suporte_acesso_marcar", { p_produto: produto.id, p_email: c.email });
    if (error) { toast.error("Não consegui marcar"); return; }
    await recarregar();
  };

  const alternar = (k: string) => setMarcados((m) => { const n = new Set(m); if (!n.delete(k)) n.add(k); return n; });

  return (
    <div className={cn(cartao, "space-y-3")}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full border border-white/10 bg-[#0a1520] p-0.5 text-xs">
          {([["faltando", `Falta enviar (${faltando})`], ["enviados", "Já receberam"], ["todos", "Todos"]] as const).map(([v, r]) => (
            <button key={v} type="button" onClick={() => { setFiltro(v); setMarcados(new Set()); }} className={cn("rounded-full px-3 py-1", filtro === v ? "bg-cyan-400/15 font-semibold text-cyan-200" : "text-white/55 hover:text-white")}>{r}</button>
          ))}
        </div>
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, e-mail ou telefone" className={cn(campo, "py-1.5 pl-8")} />
        </div>
        {selecionaveis.length > 0 && (
          <button type="button" className={botaoLeve} onClick={() => setMarcados(escolhidos.length === selecionaveis.length ? new Set() : new Set(selecionaveis.map(chaveDe)))}>
            {escolhidos.length === selecionaveis.length ? "Desmarcar todos" : `Selecionar todos (${selecionaveis.length})`}
          </button>
        )}
        <button type="button" className={botao} disabled={!escolhidos.length || ocupado} onClick={() => void enviar(escolhidos)}><Send className="h-3.5 w-3.5" />Mandar para {escolhidos.length || "selecionados"}</button>
      </div>
      <p className="text-xs text-white/45">Compras dos últimos 180 dias, sem as reembolsadas. O Hub não sabe quem recebeu o acesso por fora: confira antes de mandar e use “Já recebeu” para tirar da lista.</p>
      <div className="divide-y divide-white/5">
        {lista.length === 0 && <p className="py-6 text-center text-sm text-white/45">Ninguém aqui.</p>}
        {lista.map((c) => {
          const s = situacao(c);
          const pode = selecionaveis.includes(c);
          return (
            <div key={chaveDe(c)} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <input type="checkbox" aria-label={`Selecionar ${c.nome || c.email}`} checked={pode && marcados.has(chaveDe(c))} disabled={!pode} onChange={() => alternar(chaveDe(c))} className="h-4 w-4 accent-cyan-400 disabled:opacity-20" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-white">{c.nome || "(sem nome)"}</p>
                <p className="truncate text-xs text-white/45">{c.email} · {c.telefone || "sem telefone"}</p>
              </div>
              <span className="w-28 text-xs text-white/45">Comprou {quando(c.comprado_em)}</span>
              <span className={cn("w-44 text-xs", s.cor)}>{s.texto}</span>
              <div className="flex gap-1.5">
                <button type="button" className={botaoLeve} disabled={ocupado || c.entrega?.estado === "enviando" || (naFila(c) && !!c.entrega?.manual)} onClick={() => void enviar([c])}>
                  <Send className="h-3.5 w-3.5" />{jaRecebeu(c) ? "Reenviar" : "Mandar"}
                </button>
                {!jaRecebeu(c) && c.entrega?.estado !== "enviando" && <button type="button" className={botaoLeve} onClick={() => void marcar(c)}><Check className="h-3.5 w-3.5" />Já recebeu</button>}
              </div>
              {c.entrega?.erro && c.entrega.estado !== "enviado" && <p className="w-full pl-7 text-xs text-red-300/80">{c.entrega.erro}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
