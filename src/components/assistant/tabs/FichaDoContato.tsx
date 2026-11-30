import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { estadoDosLeads, etapaDoLead, type EstadoCompra, type LeadQuiz, type VendaPlataforma } from "@/lib/quiz/painel";
import { origemDoLead } from "@/lib/quiz/origem";
import { mesmoTelefone } from "@/lib/whatsapp/ficha";

// Ficha do contato (30/11/2026, Davi: "caso a pessoa tenha vindo do quiz, clicar no rosto dela e abrir uma aba na lateral que
// mostre de onde ela veio, respostas do quiz"). Só lê; o elo com o quiz é o telefone, nos projetos que usam este número.
const db = supabase as unknown as SupabaseClient;

type Quiz = { id: string; titulo: string; slug: string; variante_de: string | null; estrutura_publicada: { perguntas?: { texto: string }[]; perfis?: { id: string; nome: string }[]; oferta?: { preco?: string } } | null };
interface Entrada { lead: LeadQuiz; quiz: Quiz | undefined; compra: EstadoCompra | undefined; afiliados: Map<string, string> }

async function buscar(conta: string, telefone: string): Promise<Entrada[]> {
  const projetos = await db.from("clientes").select("id").eq("whatsapp_conta", conta);
  if (projetos.error) throw projetos.error;
  const ids = ((projetos.data ?? []) as { id: string }[]).map((c) => c.id);
  const final = telefone.replace(/\D/g, "").slice(-4);   // os 4 últimos aparecem juntos em qualquer formatação; o resto confere aqui
  if (!ids.length || final.length < 4) return [];
  const r = await db.from("quiz_respostas").select("id, quiz_id, perfil, nome, email, whatsapp, criada_em, respostas, status, utm, sessao")
    .in("cliente_id", ids).ilike("whatsapp", `%${final}%`).order("criada_em", { ascending: false }).limit(200);
  if (r.error) throw r.error;
  const leads = ((r.data ?? []) as (LeadQuiz & { quiz_id: string })[]).filter((l) => mesmoTelefone(l.whatsapp, telefone))
    .map((l) => ({ ...l, respostas: l.respostas ?? [] }));
  if (!leads.length) return [];
  const quizIds = [...new Set(leads.map((l) => l.quiz_id))];
  const sessoes = leads.map((l) => l.sessao).filter((s): s is string => !!s);
  const [q, produtos, cliques] = await Promise.all([
    db.from("quizzes").select("id, titulo, slug, variante_de, estrutura_publicada").in("id", quizIds),
    db.from("produtos_cliente").select("id").in("cliente_id", ids),
    sessoes.length ? db.from("quiz_eventos").select("sessao, tipo").in("sessao", sessoes).eq("tipo", "cta").limit(500) : Promise.resolve({ data: [], error: null }),
  ]);
  const quizzes = (q.data ?? []) as Quiz[];
  const produtoIds = ((produtos.data ?? []) as { id: string }[]).map((p) => p.id);
  const vendas = produtoIds.length
    ? await db.from("vendas_plataforma_eventos").select("transacao_id, tipo, comprador_email, comprador_telefone, valor, data").in("produto_id", produtoIds).in("tipo", ["venda", "reembolso"]).limit(10000)
    : { data: [], error: null };
  // sem as compras ou os cliques a ficha diria "não comprou" sem saber: melhor falhar
  if (q.error || produtos.error || cliques.error || vendas.error) throw new Error("leitura incompleta");
  const estados = estadoDosLeads(leads, (cliques.data ?? []) as { sessao: string; tipo: "cta" }[], (vendas.data ?? []) as VendaPlataforma[]);
  const a = await db.from("quiz_afiliados").select("codigo, nome").in("quiz_id", [...new Set(quizzes.flatMap((x) => [x.id, ...(x.variante_de ? [x.variante_de] : [])]))]);
  const afiliados = new Map(((a.data ?? []) as { codigo: string; nome: string }[]).map((x) => [x.codigo.toLowerCase(), x.nome]));
  return leads.map((lead) => ({ lead, quiz: quizzes.find((x) => x.id === lead.quiz_id), compra: estados.get(lead.id), afiliados }));
}

export function FichaDoContato({ conta, telefone, nome, foto, onFechar }: { conta: string; telefone: string; nome: string | null; foto: React.ReactNode; onFechar: () => void }) {
  const [entradas, setEntradas] = useState<Entrada[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    setEntradas(null); setErro(false);
    buscar(conta, telefone).then((e) => { if (vivo) setEntradas(e); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [conta, telefone, tentativa]);

  const primeira = entradas?.[0]?.lead;
  return (
    <aside className="absolute inset-y-0 right-0 z-30 flex w-[340px] max-w-full flex-col border-l border-border bg-card shadow-xl" aria-label="Ficha do contato">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <p className="flex-1 text-[13px] font-semibold">Dados do contato</p>
        <button type="button" onClick={onFechar} aria-label="Fechar a ficha" className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div className="flex flex-col items-center gap-1 text-center">
          {foto}
          <p className="text-sm font-semibold">{primeira?.nome || nome || "Sem nome"}</p>
          <p className="text-xs text-muted-foreground">+{telefone}</p>
          {primeira?.email && <p className="break-all text-xs text-muted-foreground">{primeira.email}</p>}
        </div>
        {erro ? <p className="text-center text-xs text-destructive">Não consegui ler os dados do quiz. <button type="button" className="underline" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button></p>
          : !entradas ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          : entradas.length === 0 ? <p className="rounded-lg bg-muted px-3 py-3 text-center text-xs text-muted-foreground">Não achei essa pessoa no quiz com este telefone.</p>
          : entradas.map((e) => <EntradaNoQuiz key={e.lead.id} {...e} />)}
      </div>
    </aside>
  );
}

const Linha = ({ rotulo, children }: { rotulo: string; children: React.ReactNode }) => (
  <div className="flex gap-2 text-xs"><span className="w-20 shrink-0 text-muted-foreground">{rotulo}</span><span className="min-w-0 flex-1 break-words">{children}</span></div>
);

function EntradaNoQuiz({ lead, quiz, compra, afiliados }: Entrada) {
  const origem = origemDoLead(lead.utm, afiliados);
  const estrutura = quiz?.estrutura_publicada;
  const perfil = estrutura?.perfis?.find((p) => p.id === lead.perfil)?.nome ?? lead.perfil;
  const utm = Object.entries(lead.utm ?? {}).filter(([, v]) => !!v);
  const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <section className="space-y-2 rounded-lg border border-border p-3">
      <div className="space-y-1">
        <Linha rotulo="Veio de"><b>{origem.rotulo}</b>{origem.detalhe && <span className="block text-muted-foreground">{origem.detalhe}</span>}</Linha>
        <Linha rotulo="Quiz">{quiz ? `/${quiz.slug}${estrutura?.oferta?.preco ? ` · ${estrutura.oferta.preco}` : ""}` : "—"}</Linha>
        <Linha rotulo="Quando">{format(new Date(lead.criada_em), "d 'de' MMM 'às' HH:mm", { locale: ptBR })}</Linha>
        {perfil && <Linha rotulo="Perfil">{perfil}</Linha>}
        <Linha rotulo="Etapa">{etapaDoLead(lead, (estrutura?.perguntas ?? []).map((p) => p.texto))}</Linha>
        <Linha rotulo="Compra">
          {compra?.compra ? <b className="text-emerald-600 dark:text-emerald-400">Comprou · {reais(compra.compra.valor)}</b>
            : compra?.clicouCheckout ? <b className="text-amber-600 dark:text-amber-400">Foi ao checkout e não comprou</b> : "Não comprou"}
        </Linha>
      </div>
      <div>
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Respostas do quiz</p>
        {lead.respostas.length === 0 ? <p className="text-xs text-muted-foreground">Sem respostas guardadas.</p> : (
          <ol className="space-y-1.5">
            {lead.respostas.map((r, i) => (
              <li key={i} className="rounded-md bg-muted px-2.5 py-1.5 text-xs">
                <span className="block text-muted-foreground">{r.pergunta}</span><b>{r.resposta ?? "—"}</b>
              </li>
            ))}
          </ol>
        )}
      </div>
      {utm.length > 0 && (
        <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">Detalhes do link</summary>
          <ul className="mt-1 space-y-0.5">{utm.map(([k, v]) => <li key={k} className="break-all"><span className="text-muted-foreground">{k.replace("utm_", "")}:</span> {String(v)}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
