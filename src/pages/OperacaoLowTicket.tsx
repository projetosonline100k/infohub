import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowUpRight, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { confirmar } from "@/components/DialogosGlobais";
import { StatTile } from "@/components/dashboard/StatTile";
import { TrafegoProjeto } from "@/components/trafego/TrafegoProjeto";
import { GerenciadorDoProjeto, PaginaEInfo, type FichaProjeto } from "@/components/operacao/PaginaEInfo";
import { brl, nf, pct } from "@/components/trafego/formato";
import { cn } from "@/lib/utils";
import { hojeBrasilia, intervalo, somarDias, type InsightDia, type PeriodoId } from "@/lib/trafego/atribuicao";
import type { Custos, EventoVenda } from "@/lib/trafego/painel";
import { resumirProjeto, totalDaOperacao, type ProjetoResumo, type Situacao } from "@/lib/operacao/resumo";
import { Banknote, Megaphone, Percent, Receipt, TrendingUp, Wallet } from "lucide-react";

const db = supabase as unknown as SupabaseClient;
const OPERACAO = "low_ticket";
const COLUNAS_VENDA = "produto_id, transacao_id, plataforma, tipo, valor, data, recebido_em, produto_plataforma, metodo_pagamento, comprador_nome, utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_atribuida, atribuicao, liquido_centavos:payload->Commissions->>my_commission";   // sem e-mail nem telefone do comprador
const PERIODOS: { id: PeriodoId; r: string }[] = [{ id: "hoje", r: "Hoje" }, { id: "ontem", r: "Ontem" }, { id: "7d", r: "7 dias" }, { id: "30d", r: "30 dias" }];
const SITUACAO: Record<Situacao, { r: string; cls: string }> = {
  lucrando: { r: "No verde", cls: "bg-status-success/15 text-status-success" },
  no_vermelho: { r: "No vermelho", cls: "bg-status-danger/15 text-status-danger" },
  sem_gasto: { r: "Sem gasto da Meta", cls: "bg-muted text-muted-foreground" },
  sem_vendas: { r: "Sem vendas", cls: "bg-muted text-muted-foreground" },
};

interface Projeto { id: string; nome: string; produtos: string[]; ficha: FichaProjeto }
interface Dados { projetos: Projeto[]; resumos: Map<string, ProjetoResumo>; carregadoEm: number }

/** Operação low ticket (24/12/2026, Davi: "estou testando vários produtos"): os projetos de ticket baixo juntos, com as
 *  mesmas contas do painel Resultados do Tráfego (lucro líquido, ROAS, CPA) e o Tráfego completo de cada projeto logo abaixo. */
export default function OperacaoLowTicket() {
  const navigate = useNavigate();
  const [busca] = useSearchParams();   // /operacao?projeto=<id>&aba=trafego abre direto num projeto
  const [periodo, setPeriodo] = useState<PeriodoId>("7d");
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aberto, setAberto] = useState<string | null>(busca.get("projeto"));
  const [aba, setAba] = useState<"ficha" | "trafego">(busca.get("aba") === "trafego" ? "trafego" : "ficha");
  const [adicionando, setAdicionando] = useState(false);
  const [fora, setFora] = useState<{ id: string; nome_especialista: string }[]>([]);

  const ler = useCallback(async () => {
    setCarregando(true); setErro(null);
    try {
      const hoje = hojeBrasilia();
      const de30 = somarDias(hoje, -29);
      const { data: cl, error: e1 } = await db.from("clientes").select("id, nome_especialista, operacao_info").eq("operacao", OPERACAO).eq("arquivado", false).order("nome_especialista");
      if (e1) throw new Error(e1.message);
      const clientes = (cl ?? []) as { id: string; nome_especialista: string; operacao_info: FichaProjeto | null }[];
      const ids = clientes.map((c) => c.id);
      if (!ids.length) { setDados({ projetos: [], resumos: new Map(), carregadoEm: Date.now() }); return; }

      const [prods, contas, custos] = await Promise.all([
        db.from("produtos_cliente").select("id, cliente_id, nome_produto, status").in("cliente_id", ids),
        db.from("ads_contas").select("conta_ref, cliente_id").in("cliente_id", ids),
        db.from("trafego_custos").select("cliente_id, taxa_plataforma_pct, imposto_pct, outros_custos_dia").in("cliente_id", ids),
      ]);
      const produtos = (prods.data ?? []) as { id: string; cliente_id: string; nome_produto: string; status: string }[];
      const contaDe = new Map(((contas.data ?? []) as { conta_ref: string; cliente_id: string }[]).map((c) => [c.conta_ref, c.cliente_id]));
      const prodIds = produtos.map((p) => p.id);
      const refs = [...contaDe.keys()];
      const [vs, ins] = await Promise.all([
        prodIds.length ? db.from("vendas_plataforma_eventos").select(COLUNAS_VENDA).in("produto_id", prodIds).gte("data", de30).order("recebido_em", { ascending: false }).limit(20000) : Promise.resolve({ data: [], error: null }),
        refs.length ? db.from("ads_insights_diarios").select("conta_ref, ref, dia, gasto, impressoes, cliques, resultados").eq("nivel", "campanha").in("conta_ref", refs).gte("dia", de30).limit(50000) : Promise.resolve({ data: [], error: null }),
      ]);
      if (vs.error) throw new Error(vs.error.message);
      const clienteDoProduto = new Map(produtos.map((p) => [p.id, p.cliente_id]));
      const vendasPor = new Map<string, EventoVenda[]>();
      for (const v of (vs.data ?? []) as (EventoVenda & { produto_id: string })[]) {
        const c = clienteDoProduto.get(v.produto_id); if (!c) continue;
        (vendasPor.get(c) ?? vendasPor.set(c, []).get(c)!).push(v);
      }
      const gastoPor = new Map<string, InsightDia[]>();
      for (const x of (ins.data ?? []) as (InsightDia & { conta_ref: string })[]) {
        const c = contaDe.get(x.conta_ref); if (!c) continue;
        (gastoPor.get(c) ?? gastoPor.set(c, []).get(c)!).push({ ref: x.ref, dia: x.dia, gasto: +x.gasto, impressoes: +x.impressoes, cliques: +x.cliques, resultados: +(x.resultados ?? 0) });
      }
      const custoPor = new Map(((custos.data ?? []) as { cliente_id: string; taxa_plataforma_pct: number | string; imposto_pct: number | string; outros_custos_dia: number | string }[])
        .map((c): [string, Partial<Custos>] => [c.cliente_id, { taxaPct: +c.taxa_plataforma_pct, impostoPct: +c.imposto_pct, outrosDia: +c.outros_custos_dia }]));
      const { de, ate } = intervalo(periodo, hoje);
      const resumos = new Map<string, ProjetoResumo>();
      for (const c of clientes) resumos.set(c.id, resumirProjeto({ id: c.id, vendas: vendasPor.get(c.id) ?? [], gastoCampanhas: gastoPor.get(c.id) ?? [], custos: custoPor.get(c.id) ?? null }, de, ate));
      setDados({
        projetos: clientes.map((c) => ({ id: c.id, nome: c.nome_especialista, produtos: produtos.filter((p) => p.cliente_id === c.id && p.status !== "Pausado").map((p) => p.nome_produto), ficha: c.operacao_info ?? {} })),
        resumos, carregadoEm: Date.now(),
      });
    } catch (e) { setErro(e instanceof Error ? e.message : "Não consegui carregar a operação"); }
    finally { setCarregando(false); }
  }, [periodo]);

  useEffect(() => { void ler(); }, [ler]);
  useEffect(() => {   // vendas novas aparecem sozinhas (a cada minuto e quando a janela volta ao foco)
    const t = setInterval(() => void ler(), 60_000);
    const f = () => void ler();
    window.addEventListener("focus", f);
    return () => { clearInterval(t); window.removeEventListener("focus", f); };
  }, [ler]);
  useEffect(() => { if (dados && (!aberto || !dados.projetos.some((p) => p.id === aberto))) setAberto(dados.projetos[0]?.id ?? null); }, [dados, aberto]);

  const lista = useMemo(() => (dados ? dados.projetos.map((p) => ({ p, x: dados.resumos.get(p.id)! })) : []), [dados]);
  const total = useMemo(() => totalDaOperacao(lista.map((l) => l.x)), [lista]);

  const abrirAdicionar = async () => {
    const { data } = await db.from("clientes").select("id, nome_especialista").is("operacao", null).eq("arquivado", false).order("nome_especialista");
    setFora((data ?? []) as { id: string; nome_especialista: string }[]); setAdicionando(true);
  };
  const adicionar = async (id: string) => {
    const { error } = await db.from("clientes").update({ operacao: OPERACAO }).eq("id", id);
    if (error) { toast.error("Não consegui adicionar o projeto"); return; }
    setAdicionando(false); setAberto(id); toast.success("Projeto na operação"); void ler();
  };
  const tirar = async (id: string, nome: string) => {
    if (!(await confirmar(`Tirar "${nome}" da operação?`, { botao: "Tirar", destrutivo: false, descricao: "O projeto continua existindo; só deixa de aparecer aqui." }))) return;
    const { error } = await db.from("clientes").update({ operacao: null }).eq("id", id);
    if (error) toast.error("Não consegui tirar o projeto"); else { toast.success("Projeto fora da operação"); void ler(); }
  };

  const verde = (v: number | null) => (v === null ? "" : v > 0 ? "text-status-success" : v < 0 ? "text-status-danger" : "");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Operação low ticket</h1>
          <p className="text-sm text-muted-foreground">Os produtos de ticket baixo juntos: faturamento, gasto, lucro e tráfego de cada um.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-border p-0.5">
            {PERIODOS.map((p) => (
              <button key={p.id} onClick={() => setPeriodo(p.id)} className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", periodo === p.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{p.r}</button>
            ))}
          </div>
          <Button variant="outline" size="icon" onClick={() => void ler()} disabled={carregando} aria-label="Atualizar">{carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</Button>
          <Button onClick={() => void abrirAdicionar()}><Plus className="mr-1 h-4 w-4" />Adicionar projeto</Button>
        </div>
      </div>

      {erro && <div className="rounded-lg border border-status-danger/40 bg-status-danger/10 p-3 text-sm text-status-danger">{erro}</div>}
      {!dados && !erro && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando a operação…</div>}

      {dados && !dados.projetos.length && (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <p className="font-medium">Nenhum projeto na operação ainda</p>
          <p className="mt-1 text-sm text-muted-foreground">Adicione os projetos de ticket baixo para ver tudo junto.</p>
          <Button className="mt-4" onClick={() => void abrirAdicionar()}><Plus className="mr-1 h-4 w-4" />Adicionar projeto</Button>
        </div>
      )}

      {dados && dados.projetos.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile icon={Banknote} label="Faturamento" value={brl(total.faturamento)} tone="neutral" hint={`${total.vendas} ${total.vendas === 1 ? "venda" : "vendas"}`} />
            <StatTile icon={Megaphone} label="Gasto em anúncios" value={brl(total.gasto)} tone="neutral" />
            <StatTile icon={Wallet} label="Lucro líquido" value={brl(total.lucro)} tone={total.lucro === null ? "neutral" : total.lucro > 0 ? "good" : total.lucro < 0 ? "critical" : "neutral"} hint={total.lucro === null ? "Sem gasto da Meta" : undefined} />
            <StatTile icon={TrendingUp} label="ROAS" value={total.roas === null ? "—" : `${nf(total.roas, 2)}x`} tone={total.roas === null ? "neutral" : total.roas >= 1 ? "good" : "critical"} />
            <StatTile icon={Receipt} label="CPA" value={brl(total.cpa)} tone="neutral" />
            <StatTile icon={Percent} label="Projetos" value={`${total.lucrando}/${lista.length}`} tone={total.noVermelho ? "warning" : "good"} hint={total.noVermelho ? `${total.noVermelho} no vermelho` : "no verde"} />
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Projeto</th><th className="px-3 py-3 text-right">Faturamento</th><th className="px-3 py-3 text-right">Vendas</th>
                  <th className="px-3 py-3 text-right">Gasto</th><th className="px-3 py-3 text-right">Lucro</th><th className="px-3 py-3 text-right">ROAS</th>
                  <th className="px-3 py-3 text-right">CPA</th><th className="px-3 py-3 text-right">Reembolso</th><th className="px-3 py-3 text-left">Situação</th><th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {lista.map(({ p, x }) => (
                  <tr key={p.id} onClick={() => setAberto(p.id)} className={cn("cursor-pointer border-t border-border transition-colors hover:bg-muted/40", aberto === p.id && "bg-primary/5")}>
                    <td className="px-4 py-3"><div className="font-medium">{p.nome}</div>{p.produtos.length > 0 && <div className="text-xs text-muted-foreground">{p.produtos.join(" · ")}</div>}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{brl(x.r.faturamento)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{x.r.aprovadas}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{brl(x.r.gasto)}</td>
                    <td className={cn("px-3 py-3 text-right font-semibold tabular-nums", verde(x.r.lucro))}>{brl(x.r.lucro)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{x.r.roas === null ? "—" : `${nf(x.r.roas, 2)}x`}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{brl(x.r.cpa)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{pct(x.r.pctReembolso)}</td>
                    <td className="px-3 py-3"><span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", SITUACAO[x.situacao].cls)}>{SITUACAO[x.situacao].r}</span></td>
                    <td className="px-2 py-3"><button title="Tirar da operação" aria-label={`Tirar ${p.nome} da operação`} onClick={(e) => { e.stopPropagation(); void tirar(p.id, p.nome); }} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Lucro = vendas líquidas (descontados taxa da plataforma, imposto e reembolso) menos o gasto da Meta, com os custos de cada projeto. Sem conta de anúncios ligada ao projeto, gasto e lucro ficam "—". Atualiza sozinho a cada minuto.</p>

          {aberto && (() => {
            const proj = dados.projetos.find((p) => p.id === aberto);
            if (!proj) return null;
            return (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">{proj.nome}</h2>
                  <Button variant="outline" size="sm" onClick={() => navigate(`/clientes/${aberto}`)}>Abrir projeto<ArrowUpRight className="ml-1 h-4 w-4" /></Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {dados.projetos.map((p) => (
                    <button key={p.id} onClick={() => setAberto(p.id)} className={cn("rounded-full border px-3 py-1 text-sm", aberto === p.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>{p.nome}</button>
                  ))}
                  <span className="mx-1 h-5 w-px bg-border" />
                  {([["ficha", "Página e info"], ["trafego", "Tráfego e criativos"]] as const).map(([id, r]) => (
                    <button key={id} onClick={() => setAba(id)} className={cn("rounded-md px-3 py-1 text-sm font-medium", aba === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{r}</button>
                  ))}
                </div>
                {aba === "ficha"
                  ? <div className="space-y-4">
                      <PaginaEInfo clienteId={proj.id} nome={proj.nome} produtos={proj.produtos} ficha={proj.ficha} resumo={dados.resumos.get(proj.id)} aoSalvar={() => void ler()} />
                      <GerenciadorDoProjeto clienteId={proj.id} nomes={new Map(dados.projetos.map((p) => [p.id, p.nome]))} aoMudar={() => void ler()} />
                    </div>
                  : <TrafegoProjeto key={aberto} clienteId={aberto} />}
              </section>
            );
          })()}
        </>
      )}

      <Dialog open={adicionando} onOpenChange={setAdicionando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar à operação low ticket</DialogTitle>
            <DialogDescription>Escolha um projeto existente. Para um produto novo, crie o projeto em Projetos Milionários e volte aqui.</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {fora.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Todos os projetos já estão na operação.</p>}
            {fora.map((c) => (
              <button key={c.id} onClick={() => void adicionar(c.id)} className="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2.5 text-left text-sm hover:border-primary/50 hover:bg-muted/40">
                {c.nome_especialista}<Plus className="h-4 w-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
