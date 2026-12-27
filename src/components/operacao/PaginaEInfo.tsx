import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Copy, ExternalLink, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { brl } from "@/components/trafego/formato";
import { etiqueta, limparSigla, temSigla } from "@/lib/operacao/sigla";
import type { ProjetoResumo } from "@/lib/operacao/resumo";

const db = supabase as unknown as SupabaseClient;

/** Ficha do projeto na Operação low ticket (clientes.operacao_info): página de venda, checkout, Pixel e preço. */
export interface FichaProjeto { pagina_url?: string; checkout_url?: string; pixel_id?: string; preco?: string; notas?: string; sigla?: string; contas?: string[]; campanhas?: string[] }
const CAMPOS: { k: "pagina_url" | "checkout_url" | "pixel_id" | "preco" | "notas"; r: string; ph: string }[] = [
  { k: "pagina_url", r: "Página de venda", ph: "https://…" },
  { k: "checkout_url", r: "Checkout", ph: "https://pay.cakto.com.br/…" },
  { k: "pixel_id", r: "Pixel da Meta", ph: "id do Pixel" },
  { k: "preco", r: "Preço", ph: "17,90" },
  { k: "notas", r: "Anotações", ph: "oferta, público, o que está testando…" },
];
const http = (u?: string) => !!u && /^https?:\/\//i.test(u);

export function PaginaEInfo({ clienteId, nome, produtos, ficha, resumo, aoSalvar }: {
  clienteId: string; nome: string; produtos: string[]; ficha: FichaProjeto; resumo?: ProjetoResumo; aoSalvar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<FichaProjeto>(ficha);
  const fichaTxt = JSON.stringify(ficha);   // a tela relê a cada minuto: só reinicia a edição se a ficha mudou de fato
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setRascunho(ficha); setEditando(false); }, [clienteId, fichaTxt]);

  const salvar = async () => {
    const limpa: FichaProjeto = { ...(ficha.sigla ? { sigla: ficha.sigla } : {}), ...(ficha.contas ? { contas: ficha.contas } : {}), ...(ficha.campanhas ? { campanhas: ficha.campanhas } : {}) };
    for (const c of CAMPOS) { const v = String(rascunho[c.k] ?? "").trim(); if (v) (limpa as Record<string, unknown>)[c.k] = v; }
    const { error } = await db.from("clientes").update({ operacao_info: limpa }).eq("id", clienteId);
    if (error) { toast.error("Não consegui salvar a ficha"); return; }
    toast.success("Ficha salva"); setEditando(false); aoSalvar();
  };
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Copiado"); } catch { toast.error("Não consegui copiar"); } };
  const r = resumo?.r;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-card p-4 md:p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold">{nome}</h3>
              <p className="text-sm text-muted-foreground">{produtos.length ? produtos.join(" · ") : "Sem produto ativo"}{ficha.preco ? ` · R$ ${ficha.preco}` : ""}</p>
            </div>
            {!editando && <Button variant="outline" size="sm" className="shrink-0" onClick={() => setEditando(true)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>}
          </div>

          {editando ? (
            <div className="space-y-3">
              {CAMPOS.map((c) => (
                <label key={c.k} className="block text-sm">
                  <span className="mb-1 block text-muted-foreground">{c.r}</span>
                  <Input value={rascunho[c.k] ?? ""} placeholder={c.ph} onChange={(e) => setRascunho({ ...rascunho, [c.k]: e.target.value })} />
                </label>
              ))}
              <div className="flex gap-2"><Button onClick={() => void salvar()}>Salvar</Button><Button variant="ghost" onClick={() => { setRascunho(ficha); setEditando(false); }}>Cancelar</Button></div>
            </div>
          ) : (
            <dl className="space-y-3 text-sm">
              {([["Página de venda", ficha.pagina_url], ["Checkout", ficha.checkout_url]] as const).map(([rot, url]) => (
                <div key={rot} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <dt className="text-muted-foreground">{rot}</dt>
                  <dd className="flex min-w-0 items-center gap-1">
                    {url ? <>
                      <span className="truncate text-foreground" title={url}>{url.replace(/^https?:\/\//, "")}</span>
                      <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" title="Copiar" onClick={() => void copiar(url)}><Copy className="h-4 w-4" /></button>
                      {http(url) && <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" title="Abrir" onClick={() => abrirLinkExterno(url)}><ExternalLink className="h-4 w-4" /></button>}
                    </> : <span className="text-muted-foreground">—</span>}
                  </dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Pixel da Meta</dt><dd>{ficha.pixel_id ?? "—"}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Preço</dt><dd>{ficha.preco ? `R$ ${ficha.preco}` : "—"}</dd></div>
              {ficha.notas && <div><dt className="mb-1 text-muted-foreground">Anotações</dt><dd className="whitespace-pre-wrap">{ficha.notas}</dd></div>}
            </dl>
          )}
        </div>

        {r && (
          <div className="rounded-xl border border-border bg-card p-4 md:p-5">
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">No período escolhido</h4>
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              {([["Vendas aprovadas", String(r.aprovadas)], ["Faturamento", brl(r.faturamento)], ["Ticket médio", brl(r.ticketMedio)], ["Pendentes", String(r.pendentes)], ["Canceladas", String(r.canceladas)], ["Taxa de aprovação", r.taxaAprovacao === null ? "—" : `${Math.round(r.taxaAprovacao * 100)}%`]] as const).map(([rot, v]) => (
                <div key={rot}><div className="text-xs text-muted-foreground">{rot}</div><div className="text-base font-semibold tabular-nums">{v}</div></div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border bg-card p-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-sm font-medium">Página no ar</span>
          {http(ficha.pagina_url) && <button className="flex items-center gap-1 text-xs text-primary hover:underline" onClick={() => abrirLinkExterno(ficha.pagina_url!)}>Abrir<ExternalLink className="h-3 w-3" /></button>}
        </div>
        {http(ficha.pagina_url)
          ? <iframe key={ficha.pagina_url} src={ficha.pagina_url} title={`Página de ${nome}`} loading="lazy" className="h-[480px] w-full rounded-lg md:h-[640px] border border-border bg-white" />
          : <div className="flex h-60 items-center justify-center rounded-lg border border-dashed border-border px-6 text-center text-sm text-muted-foreground">Cole o endereço da página de venda em "Editar ficha" para ver ela aqui.</div>}
      </div>
    </div>
  );
}

interface ContaLinha { id: string; conta_ref: string; nome: string | null; empresa: string | null; sincronizada_em: string | null }

/** Gerenciador do projeto (24/12/2026): várias ofertas usam a MESMA conta de anúncios; a campanha diz de qual projeto é pela sigla entre colchetes no nome
 *  (ex.: "[croche] Vestidos BR - 13,90"). Sigla e contas ficam na ficha (clientes.operacao_info). */
export function GerenciadorDoProjeto({ clienteId, ficha, aoMudar }: { clienteId: string; ficha: FichaProjeto; aoMudar: () => void }) {
  const [contas, setContas] = useState<ContaLinha[]>([]);
  const [sigla, setSigla] = useState(ficha.sigla ?? "");
  useEffect(() => { setSigla(ficha.sigla ?? ""); }, [clienteId, ficha.sigla]);
  useEffect(() => {
    void db.from("ads_contas").select("id, conta_ref, nome, empresa, sincronizada_em").order("nome").then(({ data }) => setContas((data ?? []) as ContaLinha[]));
  }, [clienteId]);
  const gravar = async (parcial: Partial<FichaProjeto>) => {
    const nova = { ...ficha, ...parcial };
    if (!nova.sigla) delete nova.sigla;
    if (!nova.contas?.length) delete nova.contas;
    if (!nova.campanhas?.length) delete nova.campanhas;
    const { error } = await db.from("clientes").update({ operacao_info: nova }).eq("id", clienteId);
    if (error) { toast.error("Não consegui salvar"); return false; }
    aoMudar(); return true;
  };
  const marcadas = ficha.contas ?? [];
  // campanhas das contas do projeto, para ligar à mão as que ainda não têm a [sigla] no nome
  const [campanhas, setCampanhas] = useState<{ campanha_ref: string; nome: string; conta: string; status: string | null }[]>([]);
  const chaveContas = marcadas.join(",");
  useEffect(() => {
    if (!chaveContas) { setCampanhas([]); return; }
    void db.from("ads_campanhas").select("campanha_ref, nome, conta, status").in("conta", chaveContas.split(",")).order("nome").then(({ data }) => setCampanhas((data ?? []) as typeof campanhas));
  }, [chaveContas]);
  const ligadas = ficha.campanhas ?? [];
  const alternarCampanha = async (ref: string) => {
    const novas = ligadas.includes(ref) ? ligadas.filter((x) => x !== ref) : [...ligadas, ref];
    if (await gravar({ campanhas: novas })) toast.success(ligadas.includes(ref) ? "Campanha desligada deste projeto" : "Campanha ligada a este projeto");
  };
  const alternar = async (ref: string) => {
    const novas = marcadas.includes(ref) ? marcadas.filter((x) => x !== ref) : [...marcadas, ref];
    if (await gravar({ contas: novas })) toast.success(marcadas.includes(ref) ? "Conta desligada deste projeto" : "Conta ligada. Abra Tráfego e criativos para puxar os dados.");
  };
  const salvarSigla = async () => {
    const limpa = limparSigla(sigla);
    if (limpa === (ficha.sigla ?? "")) return;
    if (await gravar({ sigla: limpa || undefined })) toast.success(limpa ? `Sigla ${etiqueta(limpa)} salva` : "Sigla removida");
  };
  const rotulo = (c: ContaLinha) => `${c.nome ?? c.conta_ref}${c.empresa ? ` · ${c.empresa}` : ""}`;
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Gerenciador de anúncios e sigla</h4>
      <p className="mb-4 text-xs text-muted-foreground">Vários projetos podem usar a mesma conta. O que separa um do outro é a sigla no nome da campanha: o gasto e os criativos deste projeto são só das campanhas com a sigla entre colchetes.</p>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          <span className="mb-1 block text-muted-foreground">Sigla do projeto</span>
          <Input className="w-44" value={sigla} placeholder="ex.: croche" onChange={(e) => setSigla(e.target.value)} onBlur={() => void salvarSigla()} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        </label>
        <p className="pb-2 text-sm text-muted-foreground">{limparSigla(sigla) ? <>Nomeie as campanhas assim: <b className="text-foreground">{etiqueta(sigla)} nome da campanha</b></> : "Sem sigla, o projeto não separa o gasto da conta."}</p>
      </div>
      <div className="text-sm">
        <span className="mb-1 block text-muted-foreground">Contas de anúncios deste projeto</span>
        <ul className="space-y-1.5">
          {contas.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 hover:bg-muted/40">
                <input type="checkbox" checked={marcadas.includes(c.conta_ref)} onChange={() => void alternar(c.conta_ref)} />
                <span className="flex-1">{rotulo(c)}</span>
                <span className="text-xs text-muted-foreground">{c.sincronizada_em ? `atualizada ${new Date(c.sincronizada_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "nunca puxou dados"}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      {campanhas.length > 0 && (
        <div className="mt-4 text-sm">
          <span className="mb-1 block text-muted-foreground">Campanhas deste projeto</span>
          <p className="mb-2 text-xs text-muted-foreground">As que têm a sigla no nome entram sozinhas. As outras você pode ligar à mão, sem mudar o nome na Meta.</p>
          <ul className="space-y-1.5">
            {campanhas.map((c) => {
              const auto = temSigla(c.nome, ficha.sigla);
              return (
                <li key={c.campanha_ref}>
                  <label className={`flex items-center gap-2 rounded-lg border border-border px-3 py-2 ${auto ? "opacity-70" : "cursor-pointer hover:bg-muted/40"}`}>
                    <input type="checkbox" checked={auto || ligadas.includes(c.campanha_ref)} disabled={auto} onChange={() => void alternarCampanha(c.campanha_ref)} />
                    <span className="flex-1">{c.nome}</span>
                    <span className="text-xs text-muted-foreground">{auto ? `pela sigla ${etiqueta(ficha.sigla!)}` : ligadas.includes(c.campanha_ref) ? "ligada à mão" : c.status === "ativa" ? "ativa" : (c.status ?? "")}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
