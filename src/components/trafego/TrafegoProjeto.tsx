import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AlertTriangle, Copy, ExternalLink, Loader2, Megaphone, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { confirmar } from "@/components/DialogosGlobais";
import { chamarFacebook, type ContaAds } from "@/lib/empresa/adsApi";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { linkDoQuiz } from "@/lib/quiz/quiz";
import { cn } from "@/lib/utils";
import {
  aplicarUtmHerdada, vendasDasCampanhas, liquidoDe, funilZero, historicoPorDia, vendasPorLinha, hojeBrasilia, intervalo, montarTabela, somarDias,
  type EventoSimples, type InsightDia, type LeadSimples, type LinhaTrafego, type Nivel, type PeriodoId, type Tabela, type VendaTrafego,
} from "@/lib/trafego/atribuicao";
import { custosValidos, custosZero, periodoAnterior, type Custos, type EventoVenda } from "@/lib/trafego/painel";
import { diasRodando, donosDaVerba, situacaoEscala, textoSituacao, type SituacaoEscala } from "@/lib/trafego/regras";
import { AutomacoesTrafego, type MudancaAuto, type RegraTrafego } from "./AutomacoesTrafego";
import { FunilAnuncios } from "./FunilAnuncios";
import { GeradorUtm } from "./GeradorUtm";
import { CampanhasTabela, type FotoVerba, type Mudanca, type VendaNova } from "./CampanhasTabela";
import { PainelResultados, SeletorVisao, gravarVisao, lerVisao, type Visao as VisaoCaixa } from "./PainelResultados";
import { RankingCriativos } from "./RankingCriativos";
import { MapaCopias } from "./MapaCopias";
import { familiasDeCopias } from "@/lib/trafego/copias";
import { brl, campo, painel } from "./formato";
import { paginar } from "@/lib/quiz/paginar";
import { eventosDasSessoes, type SessaoQuiz } from "@/lib/trafego/sessoes";
import { separarRobos } from "@/lib/quiz/robos";
import { filtrarPorSigla } from "@/lib/operacao/sigla";

const db = supabase as unknown as SupabaseClient;
interface Status { conectado: boolean; nome: string | null; expira_em: string | null; configurado: boolean }
type Visao = "resultados" | "painel" | "criativos" | "funil" | "utm";
const COLUNAS_VENDA = "transacao_id, plataforma, tipo, valor, data, recebido_em, produto_plataforma, metodo_pagamento, comprador_nome, utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_atribuida, atribuicao, liquido_centavos:payload->Commissions->>my_commission";   // sem e-mail nem telefone do comprador
const PERIODOS: { id: PeriodoId; r: string }[] = [{ id: "hoje", r: "Hoje" }, { id: "ontem", r: "Ontem" }, { id: "7d", r: "7 dias" }, { id: "30d", r: "30 dias" }, { id: "custom", r: "Personalizado" }];
const HISTORICO_DIAS = 90;   // busca 90 dias de uma vez: o filtro de período troca na tela sem nova consulta

interface Base {
  campanhas: { ref: string; nome: string; status: string | null; orcamento: number | null; conta: string }[];
  conjuntos: { ref: string; nome: string; campanha_ref: string; status: string | null; orcamento: number | null; conta: string }[];
  anuncios: { ref: string; nome: string; conjunto_ref: string; campanha_ref: string; status: string | null; miniatura: string | null; conta: string }[];
  insights: Record<Nivel, InsightDia[]>;
  vendas: EventoVenda[]; eventos: EventoSimples[]; leads: LeadSimples[];
  slugQuiz: string | null;
  minimoComecou: number;
  /** Campanhas/conjuntos/anúncios das contas NÃO escolhidas no seletor (só ids e nomes), para saber de quem é cada venda. */
  outras: { campanhas: { ref: string; nome: string }[]; conjuntos: { ref: string; nome: string; campanha_ref: string }[]; anuncios: { ref: string; nome: string; conjunto_ref: string; campanha_ref: string }[] };
  acoes: { acao: string; alvo: string; detalhe: { nivel?: string; valor?: number; antes?: number | null; nome?: string; regra?: string; foto?: FotoVerba } | null; criado_em: string }[];
}

/** Aba Tráfego do Escritório (20/11/2026, Davi: "UTMify Hub"): gasto da Meta + vendas por UTM + funil por anúncio + gerador de UTM + controles. */
const MIN_AUTO = 15;
/** Saiu versão nova do Hub desde que a tela abriu? Compara o script principal da página no ar com o desta tela. */
async function temVersaoNova(): Promise<boolean> {
  try {
    const html = await (await fetch(`/?v=${Date.now()}`, { cache: "no-store" })).text();
    const noAr = html.match(/assets\/index-[^"']+\.js/)?.[0];
    const aqui = [...document.querySelectorAll("script[src]")].map((x) => x.getAttribute("src") ?? "").find((x) => /assets\/index-/.test(x));
    return !!noAr && !!aqui && !aqui.includes(noAr);
  } catch { return false; }
}

/** `sigla` + `contasRefs` (Operação low ticket, 24/12/2026): várias ofertas na MESMA conta de anúncios. As contas vêm da escolha do projeto (não de ads_contas.cliente_id)
 *  e só entram as campanhas com [sigla] no nome (com os conjuntos, anúncios e gasto delas). Sem esses dois, tudo funciona como antes. */
export function TrafegoProjeto({ clienteId, sigla, campanhasLigadas, contasRefs }: { clienteId: string; sigla?: string; campanhasLigadas?: string[]; contasRefs?: string[] }) {
  const contasRefsChave = contasRefs ? [...contasRefs].sort().join(",") : null;
  const [status, setStatus] = useState<Status | null>(null);
  const [erroStatus, setErroStatus] = useState<string | null>(null);
  const [contas, setContas] = useState<ContaAds[]>([]);
  const [todasContas, setTodasContas] = useState<ContaAds[]>([]);
  const [base, setBase] = useState<Base | null>(null);
  const [visao, setVisao] = useState<Visao>("resultados");
  const [custos, setCustos] = useState<Custos>(custosZero());
  const [custosDisponivel, setCustosDisponivel] = useState(true);
  const [atualizadoEm, setAtualizadoEm] = useState(Date.now());
  const prodIds = useRef<string[]>([]);
  const [periodo, setPeriodo] = useState<PeriodoId>("7d");
  const [custom, setCustom] = useState<{ de: string; ate: string }>({ de: somarDias(hojeBrasilia(), -6), ate: hojeBrasilia() });
  const [sincronizando, setSincronizando] = useState(false);
  const [linkConexao, setLinkConexao] = useState<string | null>(null);
  const [produto, setProduto] = useState("");   // aba Campanhas: só as vendas deste produto/plano
  const [otimista, setOtimista] = useState<Record<string, string>>({});   // status mostrado enquanto a Meta confirma

  // 17/12/2026: um projeto pode ter várias contas de anúncios (a antiga que caiu + a nova). "todas" soma; ou escolhe uma.
  const [contaSel, setContaSel] = useState<string>(() => { try { return localStorage.getItem(`trafego:conta:${clienteId}`) || "todas"; } catch { return "todas"; } });
  const escolherConta = (v: string) => { setContaSel(v); try { localStorage.setItem(`trafego:conta:${clienteId}`, v); } catch { /* sem localStorage */ } };
  const selecionadas = useMemo(() => { const u = contas.find((c) => c.conta_ref === contaSel); return u ? [u] : contas; }, [contas, contaSel]);
  const contaRefs = useMemo(() => selecionadas.map((c) => c.conta_ref), [selecionadas]);
  const refsChave = contaRefs.join(",");
  const outrasChave = contas.filter((c) => !contaRefs.includes(c.conta_ref)).map((c) => c.conta_ref).join(",");
  const isolada = outrasChave !== "";   // só uma das contas do projeto escolhida: números só dela
  const [regras, setRegras] = useState<RegraTrafego[]>([]);
  const conta = selecionadas[0] ?? null;
  const contaRef = conta?.conta_ref ?? "";
  const moeda = conta?.moeda ?? "BRL";
  /** Mais antiga atualização entre as contas escolhidas (null se alguma nunca atualizou). */
  const sincronizadaEm = useMemo(() => selecionadas.some((c) => !c.sincronizada_em) ? null : selecionadas.map((c) => c.sincronizada_em as string).sort()[0] ?? null, [selecionadas]);
  const contaDe = (nivel: Nivel, ref: string): ContaAds | null => {
    const r = nivel === "campanha" ? base?.campanhas.find((x) => x.ref === ref)?.conta : nivel === "conjunto" ? base?.conjuntos.find((x) => x.ref === ref)?.conta : base?.anuncios.find((x) => x.ref === ref)?.conta;
    return contas.find((c) => c.conta_ref === r) ?? conta;
  };

  const lerContas = useCallback(async () => {
    const [s, c] = await Promise.all([
      chamarFacebook<Status>("status").then((x) => { setErroStatus(null); return x; }).catch((e: Error) => { setErroStatus(e.message); return null; }),
      db.from("ads_contas").select("id, conta_ref, nome, moeda, status, empresa, cliente_id, limite_diario, sincronizada_em").order("nome"),
    ]);
    setStatus(s);
    const lista = (c.data ?? []) as ContaAds[];
    setTodasContas(lista); setContas(contasRefsChave !== null ? lista.filter((x) => contasRefsChave.split(",").includes(x.conta_ref)) : lista.filter((x) => x.cliente_id === clienteId));
  }, [clienteId, contasRefsChave]);
  useEffect(() => { setStatus(null); setBase(null); void lerContas(); }, [lerContas]);

  const lerRegras = useCallback(async () => {
    const { data } = await db.from("trafego_regras").select("id, conta_ref, nome, tipo, dias, aumento_pct, teto_verba, roas_min, gasto_min, teste_reduzir, teste_desligar, ativa, ultima_execucao, ultimo_resultado").eq("cliente_id", clienteId).order("criado_em");
    setRegras(((data ?? []) as RegraTrafego[]).map((r) => ({ ...r, aumento_pct: +r.aumento_pct, teto_verba: r.teto_verba != null ? +r.teto_verba : null })));
  }, [clienteId]);
  useEffect(() => { void lerRegras(); }, [lerRegras]);
  const alterarRegra = async (id: string, p: Partial<Pick<RegraTrafego, "ativa" | "dias" | "aumento_pct" | "teto_verba">>) => {
    const { error } = await db.from("trafego_regras").update(p).eq("id", id);
    if (error) toast.error("Não consegui salvar a automação"); else { toast.success(p.ativa === undefined ? "Automação atualizada" : p.ativa ? "Automação ligada" : "Automação desligada"); await lerRegras(); }
  };

  const lerVendas = useCallback(async () => {   // só as vendas: chamada pelo tempo real e a cada 30 s
    const ids = prodIds.current; if (!ids.length) return;
    const de = somarDias(hojeBrasilia(), -HISTORICO_DIAS);
    const { data } = await db.from("vendas_plataforma_eventos").select(COLUNAS_VENDA).in("produto_id", ids).gte("data", de).order("recebido_em", { ascending: false }).limit(20000);
    if (data) { setBase((b) => (b ? { ...b, vendas: (data as EventoVenda[]).map(aplicarUtmHerdada) } : b)); setAtualizadoEm(Date.now()); }
  }, []);

  const lerDados = useCallback(async () => {
    const de = somarDias(hojeBrasilia(), -HISTORICO_DIAS);
    // Meta (só com conta ligada) — vendas, quiz e custos funcionam sem ela
    const refs = refsChave ? refsChave.split(",") : [];
    const refsOutras = outrasChave ? outrasChave.split(",") : [];
    const metaP = refs.length ? Promise.all([
      db.from("ads_campanhas").select("campanha_ref, nome, status, status_efetivo, orcamento_diario, conta").in("conta", refs),
      db.from("ads_conjuntos").select("conjunto_ref, campanha_ref, nome, status, status_efetivo, orcamento_diario, conta_ref").in("conta_ref", refs),
      db.from("ads_anuncios").select("anuncio_ref, conjunto_ref, campanha_ref, nome, status, status_efetivo, miniatura, conta_ref").in("conta_ref", refs),
      db.from("ads_insights_diarios").select("nivel, ref, dia, gasto, impressoes, cliques, resultados").in("conta_ref", refs).gte("dia", de).limit(50000),
      db.from("ads_acoes").select("acao, alvo, detalhe, criado_em").in("conta_ref", refs).eq("ok", true).in("acao", ["ligar", "pausar", "verba", "criar_campanha", "criar_conjunto", "criar_anuncio"]).gte("criado_em", `${somarDias(hojeBrasilia(), -60)}T00:00:00Z`).order("criado_em").limit(2000),
    ]) : Promise.resolve(null);
    const outrasP = refsOutras.length ? Promise.all([
      db.from("ads_campanhas").select("campanha_ref, nome").in("conta", refsOutras),
      db.from("ads_conjuntos").select("conjunto_ref, campanha_ref, nome").in("conta_ref", refsOutras),
      db.from("ads_anuncios").select("anuncio_ref, conjunto_ref, campanha_ref, nome").in("conta_ref", refsOutras),
    ]) : Promise.resolve(null);
    const [meta, outras, prods, quizzes, custosRes] = await Promise.all([
      metaP,
      outrasP,
      db.from("produtos_cliente").select("id").eq("cliente_id", clienteId),
      db.from("quizzes").select("id, slug, status, variante_de, intro:estrutura->intro").eq("cliente_id", clienteId).neq("status", "cancelado"),
      db.from("trafego_custos").select("taxa_plataforma_pct, imposto_pct, outros_custos_dia").eq("cliente_id", clienteId).maybeSingle(),
    ]);
    if (custosRes.error) setCustosDisponivel(false);
    else { setCustosDisponivel(true); const c = custosRes.data as { taxa_plataforma_pct: number | string; imposto_pct: number | string; outros_custos_dia: number | string } | null; if (c) setCustos(custosValidos({ taxaPct: +c.taxa_plataforma_pct, impostoPct: +c.imposto_pct, outrosDia: +c.outros_custos_dia })); }
    const [camp, conj, anu, ins, acs] = meta ?? [null, null, null, null, null];
    const insights: Base["insights"] = { campanha: [], conjunto: [], anuncio: [] };
    for (const x of (ins?.data ?? []) as (InsightDia & { nivel: Nivel })[]) insights[x.nivel]?.push({ ref: x.ref, dia: x.dia, gasto: +x.gasto, impressoes: +x.impressoes, cliques: +x.cliques, resultados: +x.resultados });
    prodIds.current = ((prods.data ?? []) as { id: string }[]).map((p) => p.id);
    const quizList = (quizzes.data ?? []) as { id: string; slug: string; status: string; variante_de: string | null; intro?: { pular?: boolean } | null }[];
    const quizIds = quizList.map((q) => q.id);
    const [vs, ev, ld] = await Promise.all([
      prodIds.current.length ? db.from("vendas_plataforma_eventos").select(COLUNAS_VENDA).in("produto_id", prodIds.current).gte("data", de).order("recebido_em", { ascending: false }).limit(20000) : Promise.resolve({ data: [] }),
      quizIds.length ? db.rpc("trafego_sessoes", { p_cliente: clienteId, p_de: de }) : Promise.resolve({ data: [] }),
      quizIds.length ? paginar<any>((a, b) => db.from("quiz_respostas").select("criada_em, utm").in("quiz_id", quizIds).gte("criada_em", `${de}T00:00:00Z`).order("criada_em").order("id").range(a, b)) : Promise.resolve({ data: [] }),
    ]);
    const publicado = quizList.find((q) => !q.variante_de && q.status === "publicado") ?? quizList.find((q) => !q.variante_de) ?? null;
    const bruta: Base = {
      campanhas: ((camp?.data ?? []) as { campanha_ref: string; nome: string; status: string | null; status_efetivo: string | null; orcamento_diario: number | string | null; conta: string }[]).map((x) => ({ ref: x.campanha_ref, nome: x.nome, status: x.status_efetivo ?? x.status, orcamento: x.orcamento_diario != null ? +x.orcamento_diario : null, conta: x.conta })),
      conjuntos: ((conj?.data ?? []) as { conjunto_ref: string; campanha_ref: string; nome: string; status: string | null; status_efetivo: string | null; orcamento_diario: number | string | null; conta_ref: string }[]).map((x) => ({ ref: x.conjunto_ref, nome: x.nome, campanha_ref: x.campanha_ref, status: x.status, orcamento: x.orcamento_diario != null ? +x.orcamento_diario : null, conta: x.conta_ref })),
      anuncios: ((anu?.data ?? []) as { anuncio_ref: string; conjunto_ref: string; campanha_ref: string; nome: string; status: string | null; miniatura: string | null; conta_ref: string }[]).map((x) => ({ ref: x.anuncio_ref, nome: x.nome, conjunto_ref: x.conjunto_ref, campanha_ref: x.campanha_ref, status: x.status, miniatura: x.miniatura, conta: x.conta_ref })),
      insights, vendas: ((vs.data ?? []) as EventoVenda[]).map(aplicarUtmHerdada), eventos: separarRobos(eventosDasSessoes((ev.data ?? []) as SessaoQuiz[])).limpos, leads: (ld.data ?? []) as LeadSimples[],
      slugQuiz: publicado?.slug ?? null,
      outras: {
        campanhas: ((outras?.[0].data ?? []) as { campanha_ref: string; nome: string }[]).map((x) => ({ ref: x.campanha_ref, nome: x.nome })),
        conjuntos: ((outras?.[1].data ?? []) as { conjunto_ref: string; campanha_ref: string; nome: string }[]).map((x) => ({ ref: x.conjunto_ref, nome: x.nome, campanha_ref: x.campanha_ref })),
        anuncios: ((outras?.[2].data ?? []) as { anuncio_ref: string; conjunto_ref: string; campanha_ref: string; nome: string }[]).map((x) => ({ ref: x.anuncio_ref, nome: x.nome, conjunto_ref: x.conjunto_ref, campanha_ref: x.campanha_ref })),
      },
      acoes: (acs?.data ?? []) as Base["acoes"],
      minimoComecou: quizList.length > 0 && quizList.every((q) => q.intro?.pular) ? 2 : 1,
    };
    setBase(sigla || campanhasLigadas?.length ? filtrarPorSigla(bruta, sigla ?? "", campanhasLigadas) : bruta);
    setAtualizadoEm(Date.now());
  }, [refsChave, outrasChave, clienteId, sigla, campanhasLigadas]);
  useEffect(() => { void lerDados(); }, [lerDados]);
  useEffect(() => {   // "vendas ao vivo": o banco avisa quando entra venda; a cada 30 s confere também (plano B se o aviso cair)
    const canal = supabase.channel(`trafego-vendas-${clienteId}`).on("postgres_changes", { event: "*", schema: "public", table: "vendas_plataforma_eventos" }, () => { void lerVendas(); }).subscribe();
    const t = window.setInterval(() => { if (!document.hidden) void lerVendas(); }, 30_000);
    return () => { void supabase.removeChannel(canal); window.clearInterval(t); };
  }, [clienteId, lerVendas]);
  const salvarCustos = async (c: Custos) => {
    const v = custosValidos(c); setCustos(v);
    if (!custosDisponivel) { toast.message("Custos aplicados só nesta tela (a tabela ainda não existe no banco)"); return; }
    const { error } = await db.from("trafego_custos").upsert({ cliente_id: clienteId, taxa_plataforma_pct: v.taxaPct, imposto_pct: v.impostoPct, outros_custos_dia: v.outrosDia, atualizado_em: new Date().toISOString() }, { onConflict: "cliente_id" });
    if (error) toast.error("Não consegui salvar os custos"); else toast.success("Custos salvos");
  };

  /** Botão Atualizar (08/12/2026): puxa a Meta, relê tudo do banco (mesmo se a Meta falhar) e, se saiu versão nova do Hub, recarrega a tela (o ⌘R). */
  const sincronizar = useCallback(async (manual = false) => {
    if (!selecionadas.length || sincronizando) return;
    setSincronizando(true);
    try {
      const tot = { campanhas: 0, conjuntos: 0, anuncios: 0 };
      await Promise.all(selecionadas.map(async (c) => {   // contas em paralelo; uma com problema não impede as outras
        try {
          const velho = !c.sincronizada_em || Date.now() - Date.parse(c.sincronizada_em) > 24 * 3600_000;
          const r = await chamarFacebook<{ campanhas: number; conjuntos: number; anuncios: number }>("sync", { conta_ref: c.conta_ref, dias: velho ? 30 : 3 });
          tot.campanhas += r.campanhas; tot.conjuntos += r.conjuntos; tot.anuncios += r.anuncios;
        } catch (e) { toast.error(`Meta (${c.nome ?? c.conta_ref}): ${(e as Error).message}`); }
      }));
      if (manual) toast.success(`Atualizado: ${tot.campanhas} campanhas, ${tot.conjuntos} conjuntos, ${tot.anuncios} anúncios`);
    } catch (e) { toast.error(`Meta: ${(e as Error).message}`); }
    try { await Promise.all([lerContas(), lerDados()]); } finally { setSincronizando(false); }
    if (manual && await temVersaoNova()) window.location.reload();
  }, [selecionadas, sincronizando, lerContas, lerDados]);
  const sincAuto = useRef(false);
  useEffect(() => {   // abre e os números têm mais de 15 min: atualiza sozinho (uma vez)
    if (!conta || sincAuto.current || sincronizando) return;
    sincAuto.current = true;
    if (!sincronizadaEm || Date.now() - Date.parse(sincronizadaEm) > MIN_AUTO * 60_000) void sincronizar();
  }, [conta, sincronizadaEm, sincronizando, sincronizar]);
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setAgora(Date.now()), 20_000); return () => window.clearInterval(t); }, []);
  const tentouEm = useRef(Date.now());
  useEffect(() => {   // tela aberta: a cada 15 min sem atualizar, atualiza sozinho (se a Meta falhar, só tenta de novo 15 min depois)
    if (!sincronizadaEm || sincronizando || document.hidden) return;
    if (agora - Date.parse(sincronizadaEm) > MIN_AUTO * 60_000 && agora - tentouEm.current > MIN_AUTO * 60_000) { tentouEm.current = agora; void sincronizar(); }
  }, [agora, sincronizadaEm, sincronizando, sincronizar]);
  const minutosSem = sincronizadaEm ? Math.max(0, Math.floor((agora - Date.parse(sincronizadaEm)) / 60_000)) : null;

  const conectar = async () => { try { const r = await chamarFacebook<{ url: string }>("link"); setLinkConexao(r.url); } catch (e) { toast.error((e as Error).message); } };
  useEffect(() => {   // esperando a autorização: confere a cada 4 s
    if (!linkConexao) return;
    const t = window.setInterval(async () => { const s = await chamarFacebook<Status>("status").catch(() => null); if (s?.conectado) { setLinkConexao(null); await chamarFacebook("contas").catch(() => null); await lerContas(); toast.success("Facebook conectado"); } }, 4000);
    return () => window.clearInterval(t);
  }, [linkConexao, lerContas]);
  const ligarContaAoProjeto = async (id: string) => {
    const { error } = await db.from("ads_contas").update({ cliente_id: clienteId }).eq("id", id);
    if (error) { toast.error("Não consegui ligar a conta a este projeto"); return; }
    sincAuto.current = false; await lerContas();
  };

  // ---------- números
  const [visaoCaixa, setVisaoCaixa] = useState<VisaoCaixa>(lerVisao);
  const escolherVisaoCaixa = (v: VisaoCaixa) => { setVisaoCaixa(v); gravarVisao(v); };
  /** Vendas do projeto; com UMA conta escolhida, só as que vieram de anúncios dessa conta (venda sem UTM ou de outra conta fica de fora). */
  const vendasBase = useMemo(() => {
    if (!base) return [];
    if (!isolada) return base.vendas;
    const est = { campanhas: [...base.campanhas, ...base.outras.campanhas], conjuntos: [...base.conjuntos, ...base.outras.conjuntos], anuncios: [...base.anuncios, ...base.outras.anuncios] };
    return vendasDasCampanhas(base.vendas, est, new Set(base.campanhas.map((c) => c.ref)));
  }, [base, isolada]);
  /** Conta isolada: o funil do total só conta o que veio das campanhas dela (as outras contas não entram). */
  const soDaConta = useCallback((t: Tabela): Tabela => {
    if (!isolada) return t;
    const f = funilZero();
    for (const l of t.linhas) if (l.nivel === "campanha") for (const k of Object.keys(f) as (keyof typeof f)[]) f[k] += l.funil[k];
    return { ...t, total: { ...t.total, funil: f, leads: f.leads, cliquesOferta: f.cliquesOferta } };
  }, [isolada]);
  const vendasVisao = useMemo(() => (visaoCaixa === "caixa" ? vendasBase : vendasBase.filter((v) => v.tipo !== "reembolso")), [vendasBase, visaoCaixa]);
  const { de, ate } = useMemo(() => intervalo(periodo, hojeBrasilia(), custom), [periodo, custom]);
  /** Conta isolada: vendas do período que ficaram de fora por não terem anúncio desta conta (WhatsApp, orgânico, outra conta), para o total bater com a Kiwify. */
  const foraDaConta = useMemo(() => {
    if (!base || !isolada) return null;
    const dentro = new Set(vendasBase.map((v) => `${v.plataforma ?? ""}|${v.transacao_id}|${v.tipo}`));
    const dia = (v: { recebido_em: string }) => new Date(Date.parse(v.recebido_em) - 3 * 3600_000).toISOString().slice(0, 10);
    const fora = base.vendas.filter((v) => v.tipo === "venda" && !dentro.has(`${v.plataforma ?? ""}|${v.transacao_id}|${v.tipo}`) && dia(v) >= de && dia(v) <= ate);
    if (!fora.length) return null;
    return { n: fora.length, liquido: fora.reduce((t, v) => t + (liquidoDe(v) ?? (Number(v.valor) || 0)), 0), whats: fora.filter((v) => String(v.utm_source ?? "").toLowerCase().includes("whats")).length };
  }, [base, isolada, vendasBase, de, ate]);
  const tabela: Tabela | null = useMemo(() => {
    if (!base) return null;
    const statusDe: Record<string, { status: string | null; orcamento: number | null }> = {};
    for (const c of base.campanhas) statusDe[`campanha:${c.ref}`] = { status: c.status, orcamento: c.orcamento };
    for (const c of base.conjuntos) statusDe[`conjunto:${c.ref}`] = { status: c.status, orcamento: c.orcamento };
    for (const a of base.anuncios) statusDe[`anuncio:${a.ref}`] = { status: a.status, orcamento: null };
    return soDaConta(montarTabela({ est: { campanhas: base.campanhas, conjuntos: base.conjuntos, anuncios: base.anuncios, statusDe }, insights: base.insights, vendas: vendasVisao, eventos: base.eventos, leads: base.leads, de, ate, minimoComecou: base.minimoComecou }));
  }, [base, vendasVisao, de, ate, soDaConta]);
  const tabelaAnt: Tabela | null = useMemo(() => {   // só para comparar o funil com o período anterior
    if (!base) return null;
    const ant = periodoAnterior(de, ate);
    const est = isolada ? { campanhas: base.campanhas, conjuntos: base.conjuntos, anuncios: base.anuncios } : { campanhas: [], conjuntos: [], anuncios: [] };
    return soDaConta(montarTabela({ est, insights: { campanha: [], conjunto: [], anuncio: [] }, vendas: vendasBase, eventos: base.eventos, leads: base.leads, de: ant.de, ate: ant.ate, minimoComecou: base.minimoComecou }));
  }, [base, vendasBase, isolada, soDaConta, de, ate]);
  const estrutura = useMemo(() => ({ campanhas: base?.campanhas ?? [], conjuntos: base?.conjuntos ?? [], anuncios: base?.anuncios ?? [] }), [base]);
  const produtos = useMemo(() => [...new Set(vendasBase.map((v) => String(v.produto_plataforma ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [vendasBase]);
  const tabelaCamp: Tabela | null = useMemo(() => {   // mesma tabela, com as vendas filtradas pelo produto escolhido
    if (!base || !tabela || !produto) return tabela;
    const statusDe: Record<string, { status: string | null; orcamento: number | null }> = {};
    for (const c of base.campanhas) statusDe[`campanha:${c.ref}`] = { status: c.status, orcamento: c.orcamento };
    for (const c of base.conjuntos) statusDe[`conjunto:${c.ref}`] = { status: c.status, orcamento: c.orcamento };
    for (const a of base.anuncios) statusDe[`anuncio:${a.ref}`] = { status: a.status, orcamento: null };
    const vendas = vendasVisao.filter((v) => String(v.produto_plataforma ?? "").trim() === produto);
    return soDaConta(montarTabela({ est: { campanhas: base.campanhas, conjuntos: base.conjuntos, anuncios: base.anuncios, statusDe }, insights: base.insights, vendas, eventos: base.eventos, leads: base.leads, de, ate, minimoComecou: base.minimoComecou }));
  }, [base, tabela, vendasVisao, produto, de, ate, soDaConta]);
  const historico = useMemo(() => {   // últimos 7 dias até o fim do período escolhido (cartão ao passar o mouse)
    if (!base) return new Map();
    const vendas = produto ? vendasVisao.filter((v) => String(v.produto_plataforma ?? "").trim() === produto) : vendasVisao;
    return historicoPorDia(vendas, estrutura, base.insights, ate);
  }, [base, vendasVisao, produto, estrutura, ate]);
  const historicoLongo = useMemo(() => {   // 21 dias até hoje: base do "antes/depois" da última mudança de verba
    if (!base) return new Map();
    const vendas = produto ? vendasVisao.filter((v) => String(v.produto_plataforma ?? "").trim() === produto) : vendasVisao;
    return historicoPorDia(vendas, estrutura, base.insights, hojeBrasilia(), 21);
  }, [base, vendasVisao, produto, estrutura]);
  const vendasDaLinha = useMemo(() => {   // selo "+1": vendas do período por linha, com hora, comprador e anúncio
    const mapa = new Map<string, VendaNova[]>();
    if (!base) return mapa;
    const nomeAnuncio = new Map(base.anuncios.map((a) => [a.ref, a.nome]));
    const vendas = produto ? vendasVisao.filter((v) => String(v.produto_plataforma ?? "").trim() === produto) : vendasVisao;
    for (const [k, l] of vendasPorLinha(vendas, estrutura, de, ate)) mapa.set(k, l.map(({ venda: v, anuncio_ref }) => ({
      id: `${v.plataforma ?? ""}|${v.transacao_id}`, quando: v.recebido_em, comprador: v.comprador_nome ?? null, valor: Number(v.valor) || 0,
      produto: v.produto_plataforma ?? null, metodo: v.metodo_pagamento ?? null, anuncio: anuncio_ref ? nomeAnuncio.get(anuncio_ref) ?? null : null, herdada: !!v.herdada,
    })).sort((a, b) => b.quando.localeCompare(a.quando)));
    return mapa;
  }, [base, vendasVisao, produto, estrutura, de, ate]);
  const mudancas = useMemo(() => {   // histórico de mudanças por linha ("nivel:ref"), mais nova primeiro
    const mapa = new Map<string, Mudanca[]>();
    const ultimaVerba = new Map<string, number>();
    for (const a of base?.acoes ?? []) {
      const nivel = a.detalhe?.nivel ?? (a.acao === "criar_campanha" ? "campanha" : a.acao === "criar_conjunto" ? "conjunto" : a.acao === "criar_anuncio" ? "anuncio" : null);
      if (!nivel || !a.alvo) continue;
      const k = `${nivel}:${a.alvo}`;
      let texto = "";
      let verbaAntes: number | null = null;
      if (a.acao === "ligar") texto = "Ligou";
      else if (a.acao === "pausar") texto = "Pausou";
      else if (a.acao === "verba") {
        const para = Number(a.detalhe?.valor), de = a.detalhe?.antes ?? ultimaVerba.get(k) ?? null;
        verbaAntes = de != null && Number.isFinite(de) ? Number(de) : null;
        texto = de != null && Number.isFinite(de) ? `Verba ${brl(de, moeda)} → ${brl(para, moeda)}` : `Verba para ${brl(para, moeda)}`;
        if (a.detalhe?.regra) texto += " (regra automática)";
        if (Number.isFinite(para)) ultimaVerba.set(k, para);
      } else texto = "Criou pelo Hub";
      const l = mapa.get(k) ?? []; l.unshift({ quando: a.criado_em, acao: a.acao, texto, ...(a.acao === "verba" && Number.isFinite(Number(a.detalhe?.valor)) ? { verba: { de: verbaAntes, para: Number(a.detalhe?.valor), foto: a.detalhe?.foto } } : {}) }); mapa.set(k, l);
    }
    return mapa;
  }, [base, moeda]);
  // ---------- automações (17/12/2026): onde cada campanha/conjunto está na regra, e há quantos dias roda
  const regrasDaTela = useMemo(() => regras.filter((r) => contaRefs.includes(r.conta_ref)), [regras, contaRefs]);
  const hoje = hojeBrasilia();
  const situacoes = useMemo(() => {
    const m = new Map<string, SituacaoEscala & { regraId: string }>();
    if (!base) return m;
    const ultimaMudanca: Record<string, string> = {};
    for (const a of base.acoes) {
      if (!["verba", "criar_campanha", "criar_conjunto"].includes(a.acao) || !a.alvo) continue;
      const k = `${a.detalhe?.nivel ?? (a.acao === "criar_campanha" ? "campanha" : "conjunto")}:${a.alvo}`;
      if (!ultimaMudanca[k] || a.criado_em > ultimaMudanca[k]) ultimaMudanca[k] = a.criado_em;
    }
    const vendas = base.vendas.filter((v) => v.tipo !== "reembolso");
    for (const r of regrasDaTela.filter((x) => x.ativa && x.tipo === "escalar")) {
      const daConta = <T extends { conta: string }>(l: T[]) => l.filter((x) => x.conta === r.conta_ref);
      const campanhas = daConta(base.campanhas), conjuntos = daConta(base.conjuntos), anuncios = daConta(base.anuncios);
      const donos = donosDaVerba(campanhas.map((c) => ({ ...c, status: c.status })), conjuntos.map((c) => ({ ...c, status: c.status })));
      for (const sit of situacaoEscala({ regra: { dias: r.dias, aumento_pct: r.aumento_pct, teto_verba: r.teto_verba }, hoje, donos, est: { campanhas, conjuntos, anuncios }, insights: base.insights, vendas, ultimaMudanca })) m.set(`${sit.dono.nivel}:${sit.dono.ref}`, { ...sit, regraId: r.id });
    }
    return m;
  }, [base, regrasDaTela, hoje]);
  const rodando = useMemo(() => (base ? diasRodando(base.insights, hoje, HISTORICO_DIAS) : new Map()), [base, hoje]);
  const mudancasAuto = useMemo<MudancaAuto[]>(() => {
    const nomes = new Map<string, string>([...(base?.campanhas ?? []), ...(base?.conjuntos ?? [])].map((x) => [x.ref, x.nome]));
    return (base?.acoes ?? []).filter((a) => a.acao === "verba" && a.detalhe?.regra).slice(-5).reverse()
      .map((a) => ({ quando: a.criado_em, nome: nomes.get(a.alvo) ?? a.alvo, texto: a.detalhe?.antes != null ? `${brl(a.detalhe.antes, moeda)} → ${brl(Number(a.detalhe.valor), moeda)}` : `para ${brl(Number(a.detalhe?.valor), moeda)}` }));
  }, [base, moeda]);
  const automacaoDe = (l: LinhaTrafego) => {
    if (l.nivel !== "campanha" && l.nivel !== "conjunto" && l.nivel !== "anuncio") return null;
    const r = rodando.get(`${l.nivel}:${l.ref}`);
    const ativa = l.status === "ACTIVE";
    const roda = r ? `${ativa ? "rodando há" : "rodou"} ${r.mais ? `${r.dias}+` : r.dias} dia${r.dias === 1 ? "" : "s"}` : null;
    const sit = situacoes.get(`${l.nivel}:${l.ref}`);
    const regra = sit ? regras.find((x) => x.id === sit.regraId) : undefined;
    const t = sit && regra ? textoSituacao(sit, { dias: regra.dias, aumento_pct: regra.aumento_pct, teto_verba: regra.teto_verba }, hoje) : null;
    return roda || t ? { rodando: roda, proxima: t?.curto ?? null, detalhe: t?.detalhe ?? null, tom: t?.tom ?? "neutro" } : null;
  };
  /** Olho na linha da campanha: o mapa só com os conjuntos duplicados dela. */
  const copiasDe = (l: LinhaTrafego) => {
    if (l.nivel !== "campanha" || !base || !tabelaCamp) return null;
    const conjuntos = base.conjuntos.filter((c) => c.campanha_ref === l.ref);
    if (!familiasDeCopias(conjuntos).length) return null;
    return <MapaCopias conjuntos={conjuntos} anuncios={base.anuncios} linhas={tabelaCamp.linhas} miniaturas={miniaturas} moeda={moeda} statusDe={statusDe} mudarVerba={mudarVerba} historico={historico} historicoLongo={historicoLongo} mudancas={mudancas} mudarStatus={(x, ligar) => void (async () => {
      if (!ligar && !(await confirmar(`Desligar “${x.nome}”?`, { botao: "Desligar", destrutivo: false, descricao: "Isso pausa o conjunto na Meta." }))) return;
      await mudarStatus(x, ligar);
    })()} />;
  };
  /** Olho da aba Conjuntos: o mapa com o que está na tabela (respeita os filtros). */
  const mapaConjuntos = (refs: string[]) => {
    if (!base || !tabelaCamp) return null;
    const naTela = new Set(refs);
    return <MapaCopias comSozinhos conjuntos={base.conjuntos.filter((c) => naTela.has(c.ref))} anuncios={base.anuncios} linhas={tabelaCamp.linhas} miniaturas={miniaturas} moeda={moeda} statusDe={statusDe} mudarVerba={mudarVerba} historico={historico} historicoLongo={historicoLongo} mudancas={mudancas} mudarStatus={(x, ligar) => void (async () => {
      if (!ligar && !(await confirmar(`Desligar “${x.nome}”?`, { botao: "Desligar", destrutivo: false, descricao: "Isso pausa o conjunto na Meta." }))) return;
      await mudarStatus(x, ligar);
    })()} />;
  };
  const miniaturas = useMemo(() => Object.fromEntries((base?.anuncios ?? []).map((a) => [a.ref, a.miniatura])), [base]);

  // ---------- controles (mesmas regras do dash do Kdu: teto diário da conta, confirmação, registro em ads_acoes feito pela função)
  const statusDe = (l: LinhaTrafego) => otimista[l.chave] ?? l.status;
  const mudarStatus = async (l: LinhaTrafego, ligar: boolean) => {
    const nivel = l.nivel as Nivel;
    const ctaConta = contaDe(nivel, l.ref);
    if (ligar && !(await confirmar(`Ligar “${l.nome}”?`, { botao: "Ligar", destrutivo: false, descricao: `Isso volta a gastar dinheiro (${l.orcamento != null ? `${brl(l.orcamento, moeda)}/dia` : "a verba do conjunto/campanha"}). Só liga se couber no teto diário da conta (${ctaConta?.limite_diario ? brl(ctaConta.limite_diario, moeda) : "sem teto"}).` }))) return;
    const anterior = statusDe(l);
    setOtimista((o) => ({ ...o, [l.chave]: ligar ? "ACTIVE" : "PAUSED" }));
    try { await chamarFacebook("acao", { conta_ref: ctaConta?.conta_ref ?? contaRef, tipo: "status", nivel, ref: l.ref, status: ligar ? "ACTIVE" : "PAUSED" }); toast.success(ligar ? "Ligado" : "Pausado"); await lerDados(); setOtimista((o) => { const n = { ...o }; delete n[l.chave]; return n; }); }
    catch (e) { setOtimista((o) => ({ ...o, [l.chave]: anterior ?? "PAUSED" })); toast.error((e as Error).message); }
  };
  const mudarVerba = async (l: LinhaTrafego, valor: string): Promise<boolean> => {
    const ctaConta = contaDe(l.nivel as Nivel, l.ref);
    const novo = Number(String(valor ?? "").replace(",", "."));
    if (!(novo >= 6)) { toast.error("A verba diária mínima é R$ 6,00."); return false; }
    if (!(await confirmar(`Mudar a verba de “${l.nome}” para ${brl(novo, moeda)}/dia?`, { botao: "Mudar verba", destrutivo: false, descricao: `Verba atual: ${l.orcamento != null ? `${brl(l.orcamento, moeda)}/dia` : "—"}. Gasta de verdade na sua conta de anúncios, ${ctaConta?.limite_diario ? `dentro do teto diário (${brl(ctaConta.limite_diario, moeda)})` : "sem teto diário definido"}.` }))) return false;
    // Fecha a edição na hora e já mostra a verba nova; se a Meta recusar, volta a antiga.
    const trocar = (v: number | null) => setBase((b) => b ? {
      ...b,
      campanhas: l.nivel === "campanha" ? b.campanhas.map((c) => c.ref === l.ref ? { ...c, orcamento: v } : c) : b.campanhas,
      conjuntos: l.nivel === "conjunto" ? b.conjuntos.map((c) => c.ref === l.ref ? { ...c, orcamento: v } : c) : b.conjuntos,
    } : b);
    const anterior = l.orcamento;
    trocar(novo);
    void (async () => {
      try { await chamarFacebook("acao", { conta_ref: ctaConta?.conta_ref ?? contaRef, tipo: "orcamento", nivel: l.nivel, ref: l.ref, valor: novo, foto: { gasto: l.gasto, faturamento: l.faturamento, liquido: l.liquido, vendas: l.vendas, de, ate, dados_em: sincronizadaEm ?? "" } }); toast.success(`Verba de “${l.nome}” agora é ${brl(novo, moeda)}/dia`); void lerDados(); }
      catch (e) { trocar(anterior); toast.error((e as Error).message); }
    })();
    return true;
  };

  // ---------- telas de estado
  const casca = (filhos: React.ReactNode) => <div className="dark h-full overflow-y-auto bg-[#070b14] p-4 text-white sm:p-6"><div className="mx-auto max-w-[1400px] space-y-4">{filhos}</div></div>;
  const cabeca = (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30"><Megaphone className="h-6 w-6" /></span>
      <div className="mr-2"><h2 className="text-xl font-bold leading-tight">Tráfego</h2><p className="text-xs text-white/50">{status?.conectado ? `Facebook conectado${status.nome ? ` como ${status.nome}` : ""}${conta ? (contas.length > 1 && contaSel === "todas" ? ` · ${contas.length} contas de anúncios` : ` · conta ${conta.nome ?? conta.conta_ref}`) : ""}` : "Gasto da Meta, vendas por UTM e funil por anúncio"}</p></div>
      {conta && (
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {contas.length > 1 && (
            <div className="flex rounded-xl border border-white/15 p-0.5 text-xs" title="Contas de anúncios deste projeto">
              {[{ ref: "todas", nome: "Todas" }, ...contas.map((c) => ({ ref: c.conta_ref, nome: c.nome ?? c.conta_ref }))].map((o) => (
                <button key={o.ref} type="button" onClick={() => escolherConta(o.ref)} className={cn("rounded-lg px-3 py-1.5", (contaSel === o.ref || (o.ref === "todas" && !contas.some((c) => c.conta_ref === contaSel))) ? "bg-sky-500 font-semibold text-white" : "text-white/70 hover:bg-white/10")}>{o.nome}</button>))}
            </div>)}
          <span className={cn("text-xs tabular-nums", minutosSem !== null && minutosSem >= 30 ? "text-amber-300" : "text-white/50")} title={sincronizadaEm ? `Última atualização da Meta: ${new Date(sincronizadaEm).toLocaleString("pt-BR")}` : undefined}>
            {sincronizando ? "atualizando…" : minutosSem === null ? "nunca atualizado" : minutosSem < 1 ? "atualizado agora" : minutosSem < 60 ? `há ${minutosSem} min sem atualizar` : `há ${Math.floor(minutosSem / 60)} h ${minutosSem % 60} min sem atualizar`}
          </span>
          <button type="button" onClick={() => void sincronizar(true)} disabled={sincronizando} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold hover:bg-sky-400 disabled:opacity-60">{sincronizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Atualizar</button>
          <button type="button" onClick={() => void abrirLinkExterno("https://adsmanager.facebook.com/adsmanager/manage/campaigns")} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm text-white/80 hover:bg-white/10"><ExternalLink className="h-4 w-4" />Gerenciador</button>
        </div>)}
    </div>
  );
  const aviso = (cor: "rose" | "amber", t: React.ReactNode) => <p className={cn("rounded-xl border p-3 text-sm", cor === "rose" ? "border-rose-400/40 bg-rose-500/10 text-rose-100" : "border-amber-400/40 bg-amber-500/10 text-amber-100")}><AlertTriangle className="mr-1.5 inline h-4 w-4" />{t}</p>;

  // Bloco que substitui as telas que dependem da Meta (tabela, criativos, funil) enquanto ela não está pronta.
  const conectado = !!status?.conectado;
  const metaPronta = conectado && !!conta;
  const blocoMeta = (() => {
    if (status === null && !erroStatus) return <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-white/50" />;
    if (erroStatus || !status) return <>{aviso("rose", <>Não consegui falar com o servidor do Facebook Ads: {erroStatus ?? "sem resposta"}. Confira se a função <b>facebook-ads</b> está no ar e se você entrou com a conta do dono do projeto (só ele vê os anúncios). As vendas continuam na aba Resultados.</>)}<button type="button" onClick={() => void lerContas()} className="rounded-xl border border-white/20 px-4 py-2 text-sm">Tentar de novo</button></>;
    if (!status.conectado) {
      return (
        <section className="space-y-3 rounded-3xl border border-sky-400/25 bg-gradient-to-br from-[#0d1a35] to-[#101c3f] p-6">
          <h3 className="text-lg font-bold">Conecte o Facebook Ads para ver o gasto e as vendas por anúncio</h3>
          <p className="text-sm text-white/65">Você autoriza uma vez (o login do Facebook que administra a conta de anúncios). O token fica só no servidor. Nada gasta dinheiro sem a sua confirmação e fora do teto diário da conta. Enquanto isso, a aba Resultados e o gerador de UTM já funcionam.</p>
          {!status.configurado && aviso("rose", <>Falta configurar o app da Meta no servidor: crie os segredos <b>FB_APP_ID</b> e <b>FB_APP_SECRET</b> (Supabase › Edge Functions › Secrets) com o ID e a chave secreta do app (Configurações › Básico no painel da Meta).</>)}
          {linkConexao ? (
            <div className="space-y-2">
              <input readOnly value={linkConexao} onFocus={(e) => e.currentTarget.select()} className={campo} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { void navigator.clipboard.writeText(linkConexao); toast.success("Link copiado"); }} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold"><Copy className="h-4 w-4" />Copiar link</button>
                <button type="button" onClick={() => void abrirLinkExterno(linkConexao)} className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm"><ExternalLink className="h-4 w-4" />Abrir neste computador</button>
              </div>
              <p className="flex items-center gap-2 text-xs text-white/50"><Loader2 className="h-3.5 w-3.5 animate-spin" />Esperando você aceitar no Facebook… esta tela atualiza sozinha.</p>
            </div>
          ) : <button type="button" onClick={() => void conectar()} disabled={!status.configurado} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold hover:bg-sky-400 disabled:opacity-50"><Megaphone className="h-4 w-4" />Conectar Facebook Ads</button>}
        </section>);
    }
    return (
      <section className={`${painel} space-y-3 p-5`}>
        <h3 className="text-base font-bold">Nenhuma conta de anúncios ligada a este projeto</h3>
        {todasContas.length === 0
          ? <p className="text-sm text-white/65">O Facebook está conectado, mas nenhuma conta de anúncios foi trazida. Se você não é o dono da conexão, peça para ele abrir esta aba.</p>
          : <>
            <p className="text-sm text-white/65">Escolha qual conta de anúncios pertence a este projeto:</p>
            <div className="flex flex-wrap gap-2">{todasContas.map((c) => <button key={c.id} type="button" onClick={() => void ligarContaAoProjeto(c.id)} className="rounded-xl border border-white/20 px-4 py-2 text-sm hover:bg-white/10">{c.nome ?? c.conta_ref}{c.empresa ? ` · ${c.empresa}` : ""}</button>)}</div>
          </>}
      </section>);
  })();

  const expiraEm = status?.expira_em ? Date.parse(status.expira_em) : null;
  const semDados = metaPronta && !!base && base.campanhas.length === 0 && base.anuncios.length === 0;
  const urlQuiz = base?.slugQuiz ? linkDoQuiz(base.slugQuiz) : null;
  const nomeCampanha = base?.campanhas[0]?.nome ?? "";

  return casca(<>
    {cabeca}
    {expiraEm && expiraEm - Date.now() < 7 * 86_400_000 && aviso("amber", <>A conexão com o Facebook vence em breve. Reconecte no dash do Kdu (aba Contas).</>)}
    <div className="flex flex-wrap items-center gap-2">
      {([["resultados", "Resultados"], ["painel", "Campanhas"], ["criativos", "Criativos"], ["funil", "Funil por anúncio"], ["utm", "Gerador de UTM"]] as [Visao, string][]).map(([id, r]) => (
        <button key={id} type="button" onClick={() => setVisao(id)} className={cn("rounded-xl px-4 py-2 text-sm font-semibold", visao === id ? "bg-sky-500 text-white" : "border border-white/15 text-white/70 hover:bg-white/10")}>{r}</button>))}
      {visao !== "utm" && (
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {PERIODOS.map((p) => <button key={p.id} type="button" onClick={() => setPeriodo(p.id)} className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold", periodo === p.id ? "bg-white text-black" : "border border-white/15 text-white/70 hover:bg-white/10")}>{p.r}</button>)}
          {periodo === "custom" && <>
            <input type="date" value={custom.de} max={custom.ate} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, de: e.target.value }))} className="rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-xs" />
            <span className="text-xs text-white/40">até</span>
            <input type="date" value={custom.ate} min={custom.de} max={hojeBrasilia()} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, ate: e.target.value }))} className="rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-xs" />
          </>}
        </div>)}
    </div>

    {visao !== "utm" && visao !== "criativos" && visao !== "funil" && regrasDaTela.length > 0 && <AutomacoesTrafego regras={regrasDaTela} situacoes={situacoes} mudancas={mudancasAuto} moeda={moeda} hoje={hoje} nomeConta={(ref) => contas.find((c) => c.conta_ref === ref)?.nome ?? ref} alterar={alterarRegra} />}
    {visao === "utm" ? <GeradorUtm urlQuiz={urlQuiz} nomeCampanha={nomeCampanha} />
      : !base ? <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-white/50" />
      : visao === "resultados" ? (<>
        {foraDaConta && aviso("amber", <>Esta conta mostra só as vendas que vieram dos anúncios dela. Ficaram de fora <b>{foraDaConta.n} venda{foraDaConta.n > 1 ? "s" : ""}</b> ({brl(foraDaConta.liquido, moeda)} líquido){foraDaConta.whats ? `, ${foraDaConta.whats} do WhatsApp/recuperação` : ""}, sem anúncio desta conta. Em <b>Todas</b> elas entram e o total bate com a Kiwify.</>)}
        <PainelResultados vendas={vendasBase} est={estrutura} insights={base.insights} temMeta={metaPronta && base.insights.campanha.length > 0} funil={tabela?.total.funil ?? funilZero()} funilAnterior={tabelaAnt?.total.funil ?? funilZero()}
          de={de} ate={ate} moeda={moeda} custos={custos} custosDisponivel={custosDisponivel} salvarCustos={salvarCustos} atualizadoEm={atualizadoEm} visao={visaoCaixa} escolherVisao={escolherVisaoCaixa} /></>)
      : !metaPronta ? blocoMeta
      : semDados ? (
        <section className={`${painel} space-y-3 p-6 text-center`}>
          <h3 className="text-base font-bold">Conta conectada, mas ainda sem campanhas aqui</h3>
          <p className="text-sm text-white/60">Clique em <b>Atualizar</b> para trazer campanhas, conjuntos, anúncios e o gasto dos últimos 30 dias da Meta.</p>
          <button type="button" onClick={() => void sincronizar(true)} disabled={sincronizando} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold hover:bg-sky-400 disabled:opacity-60">{sincronizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Sincronizar agora</button>
        </section>)
      : visao === "criativos" ? <RankingCriativos linhas={tabela?.linhas ?? []} custos={custos} ticketMedio={tabela && tabela.total.vendas > 0 ? tabela.total.faturamento / tabela.total.vendas : null} miniaturas={miniaturas} moeda={moeda} />
      : visao === "funil" ? <FunilAnuncios linhas={tabela?.linhas ?? []} extras={tabela?.extras ?? []} moeda={moeda} />
      : tabelaCamp && (<>
        <SeletorVisao visao={visaoCaixa} mudar={escolherVisaoCaixa} />
        {tabelaCamp.total.vendas === 0 && tabelaCamp.total.funil.visitas === 0 && aviso("amber", <>Nenhuma venda nem visita do quiz neste período. Se o anúncio já está rodando, confira se o link dele tem os parâmetros de UTM (aba Gerador de UTM).</>)}
        <CampanhasTabela tabela={tabelaCamp} moeda={moeda} miniaturas={miniaturas} statusDe={statusDe} mudarStatus={mudarStatus} mudarVerba={mudarVerba}
          produtos={produtos} produto={produto} setProduto={setProduto} sincronizadaEm={sincronizadaEm} historico={historico} vendasDaLinha={vendasDaLinha} mudancas={mudancas} historicoLongo={historicoLongo} automacaoDe={automacaoDe} copiasDe={copiasDe} mapaConjuntos={mapaConjuntos} />
      </>)}
  </>);
}
