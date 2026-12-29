import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { nf, pct } from "@/components/trafego/formato";
import { daCampanha } from "@/lib/operacao/sigla";
import { somarDias } from "@/lib/trafego/atribuicao";
import { criativosDoFunil, montarFunil, nomeDoCriativo, type Etapa, type PassoFunil, type VendaFunil } from "@/lib/operacao/funil";

const db = supabase as unknown as SupabaseClient;
/** O banco devolve no máximo 1000 linhas por vez. */
async function tudo<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const l: T[] = [];
  for (let i = 0; i < 50_000; i += 1000) {
    const { data, error } = await pagina(i, i + 999);
    if (error) throw new Error(error.message);
    l.push(...((data ?? []) as T[]));
    if (((data ?? []) as T[]).length < 1000) break;
  }
  return l;
}
interface Bruto {
  passos: PassoFunil[]; vendas: VendaFunil[]; produtos: { id: string; nome: string }[];
  insights: { nivel: string; ref: string; dia: string; cliques: number }[]; campanhas: string[]; anuncios: { ref: string; nome: string }[];
}
interface Props { clienteId: string; de: string; ate: string; contas: string[]; sigla?: string; campanhasLigadas?: string[] }

export function FunilProduto({ clienteId, de, ate, contas, sigla, campanhasLigadas }: Props) {
  const [bruto, setBruto] = useState<Bruto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [criativo, setCriativo] = useState("");

  const ler = useCallback(async () => {
    try {
      const desde = somarDias(ate, -89);
      const { data: pr, error } = await db.from("produtos_cliente").select("id, nome_produto").eq("cliente_id", clienteId);
      if (error) throw new Error(error.message);
      const produtos = ((pr ?? []) as { id: string; nome_produto: string }[]).map((p) => ({ id: p.id, nome: p.nome_produto }));
      const semContas = Promise.resolve({ data: [], error: null });
      const [passos, vendas, camp, anuncios] = await Promise.all([
        tudo<PassoFunil>((a, b) => db.from("funil_eventos").select("sessao, passo, utm, criado_em").eq("cliente_id", clienteId).gte("criado_em", `${desde}T00:00:00-03:00`).order("id").range(a, b)),
        produtos.length ? tudo<VendaFunil>((a, b) => db.from("vendas_plataforma_eventos").select("transacao_id, tipo, data, produto_id, utm_content, oferta_tipo:payload->data->>offer_type").in("produto_id", produtos.map((p) => p.id)).gte("data", desde).order("recebido_em").range(a, b)) : Promise.resolve([]),
        contas.length ? db.from("ads_campanhas").select("campanha_ref, nome").in("conta", contas) : semContas,
        contas.length ? db.from("ads_anuncios").select("anuncio_ref, campanha_ref, nome").in("conta_ref", contas) : semContas,
      ]);
      // mesma regra do painel: com sigla (ou campanha ligada à mão), só as campanhas do projeto
      const todas = (camp.data ?? []) as { campanha_ref: string; nome: string }[];
      const separa = !!sigla || !!campanhasLigadas?.length;
      const campanhas = todas.filter((c) => !separa || daCampanha({ ref: c.campanha_ref, nome: c.nome }, sigla, campanhasLigadas)).map((c) => c.campanha_ref);
      const meus = ((anuncios.data ?? []) as { anuncio_ref: string; campanha_ref: string; nome: string }[]).filter((x) => campanhas.includes(x.campanha_ref)).map((x) => ({ ref: x.anuncio_ref, nome: x.nome }));
      const refs = [...campanhas, ...meus.map((x) => x.ref)];
      const insights = refs.length ? await tudo<Bruto["insights"][number]>((a, b) => db.from("ads_insights_diarios").select("nivel, ref, dia, cliques").in("conta_ref", contas).in("ref", refs).gte("dia", desde).order("dia").order("ref").range(a, b)) : [];
      setBruto({ passos, vendas, produtos, insights, campanhas, anuncios: meus }); setErro(null);
    } catch (e) { setErro(e instanceof Error ? e.message : "Não consegui carregar o funil"); }
  }, [clienteId, ate, contas.join(","), sigla, (campanhasLigadas ?? []).join(",")]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setBruto(null); setCriativo(""); }, [clienteId]);
  useEffect(() => { void ler(); const t = setInterval(() => void ler(), 60_000); return () => clearInterval(t); }, [ler]);

  const criativos = useMemo(() => (bruto ? criativosDoFunil(bruto.passos, bruto.vendas) : []), [bruto]);
  const f = useMemo(() => {
    if (!bruto) return null;
    const nivel = criativo ? "anuncio" : "campanha";
    const refs = new Set(criativo ? bruto.anuncios.filter((a) => nomeDoCriativo(a.nome) === criativo).map((a) => a.ref) : bruto.campanhas);
    const meus = bruto.insights.filter((i) => i.nivel === nivel && refs.has(i.ref) && i.dia >= de && i.dia <= ate);
    const cliques = refs.size ? meus.reduce((s, i) => s + (+i.cliques || 0), 0) : null;
    return montarFunil({ passos: bruto.passos, vendas: bruto.vendas, produtos: bruto.produtos, cliques, de, ate, criativo: criativo || undefined });
  }, [bruto, de, ate, criativo]);

  if (erro) return <div className="rounded-lg border border-status-danger/40 bg-status-danger/10 p-3 text-sm text-status-danger">{erro}</div>;
  if (!f) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Montando o funil…</div>;

  const barras = (etapas: Etapa[], pior: number | null = null) => {
    const max = Math.max(1, ...etapas.map((x) => x.n ?? 0));
    return (
      <div className="space-y-3">
        {etapas.map((x, i) => (
          <div key={x.rotulo}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{x.rotulo}</span>
              <span className="shrink-0 tabular-nums">
                {x.taxa !== null && <span className={pior === i ? "mr-2 text-xs font-semibold text-status-danger" : "mr-2 text-xs text-muted-foreground"}>{pct(x.taxa)}{pior === i ? " · pior queda" : ""}</span>}
                <b>{x.n === null ? "—" : nf(x.n)}</b>
              </span>
            </div>
            <div className="mt-1 h-2.5 rounded-full bg-muted"><div className={`h-2.5 rounded-full ${pior === i ? "bg-status-danger" : "bg-primary"}`} style={{ width: `${x.n ? Math.max(2, (x.n / max) * 100) : 0}%` }} /></div>
            {x.detalhe && <p className="mt-1 text-xs text-muted-foreground">{x.detalhe}</p>}
          </div>
        ))}
      </div>
    );
  };
  const cartao = "rounded-xl border border-border bg-card p-4 md:p-5";
  const dia = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="text-muted-foreground" htmlFor="funil-criativo">Criativo</label>
        <select id="funil-criativo" value={criativo} onChange={(e) => setCriativo(e.target.value)} className="max-w-full rounded-md border border-border bg-background px-2 py-1.5">
          <option value="">Todos</option>
          {criativos.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">{f.medindoDesde ? `Passos das páginas medidos desde ${dia(f.medindoDesde)}` : "Os passos das páginas aparecem a partir da primeira visita"}</span>
      </div>
      {f.medindoDesde && de < f.medindoDesde && <p className="rounded-lg border border-status-warning/40 bg-status-warning/10 p-3 text-xs">Este período começa antes da medição das páginas, então as vendas podem ser mais que as visitas. Para comparar as etapas, escolha um período a partir de {dia(f.medindoDesde)}.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={cartao}><h3 className="mb-3 font-semibold">Venda principal</h3>{barras(f.principal, f.piorQueda)}</div>
        <div className="space-y-3">
          <div className={cartao}>
            <h3 className="mb-2 font-semibold">Order bumps</h3>
            {f.bumps.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum no período.</p> : f.bumps.map((b) => (
              <p key={b.nome} className="flex justify-between gap-3 py-1 text-sm"><span>{b.nome}</span><span className="shrink-0 tabular-nums">{b.taxa !== null && <span className="mr-2 text-xs text-muted-foreground">{pct(b.taxa)} dos compradores</span>}<b>{nf(b.n)}</b></span></p>
            ))}
          </div>
          {f.upsells.map((u) => <div key={u.titulo} className={cartao}><h3 className="mb-3 font-semibold">{u.titulo}</h3>{barras(u.etapas)}</div>)}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Cliques vêm da Meta; páginas contam pessoas por navegador; pedidos e compras vêm da Cakto. Vendas do Insta Insights ainda não chegam ao Hub.</p>
    </div>
  );
}
