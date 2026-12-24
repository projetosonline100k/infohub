import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Copy, ExternalLink, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { brl } from "@/components/trafego/formato";
import type { ProjetoResumo } from "@/lib/operacao/resumo";

const db = supabase as unknown as SupabaseClient;

/** Ficha do projeto na Operação low ticket (clientes.operacao_info): página de venda, checkout, Pixel e preço. */
export interface FichaProjeto { pagina_url?: string; checkout_url?: string; pixel_id?: string; preco?: string; notas?: string }
const CAMPOS: { k: keyof FichaProjeto; r: string; ph: string }[] = [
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
    const limpa: FichaProjeto = {};
    for (const c of CAMPOS) { const v = (rascunho[c.k] ?? "").trim(); if (v) limpa[c.k] = v; }
    const { error } = await db.from("clientes").update({ operacao_info: limpa }).eq("id", clienteId);
    if (error) { toast.error("Não consegui salvar a ficha"); return; }
    toast.success("Ficha salva"); setEditando(false); aoSalvar();
  };
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Copiado"); } catch { toast.error("Não consegui copiar"); } };
  const r = resumo?.r;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">{nome}</h3>
              <p className="text-sm text-muted-foreground">{produtos.length ? produtos.join(" · ") : "Sem produto ativo"}{ficha.preco ? ` · R$ ${ficha.preco}` : ""}</p>
            </div>
            {!editando && <Button variant="outline" size="sm" onClick={() => setEditando(true)}><Pencil className="mr-1 h-3.5 w-3.5" />Editar ficha</Button>}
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
                <div key={rot} className="flex items-center justify-between gap-3">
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
          <div className="rounded-xl border border-border bg-card p-5">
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
          ? <iframe key={ficha.pagina_url} src={ficha.pagina_url} title={`Página de ${nome}`} loading="lazy" className="h-[640px] w-full rounded-lg border border-border bg-white" />
          : <div className="flex h-60 items-center justify-center rounded-lg border border-dashed border-border px-6 text-center text-sm text-muted-foreground">Cole o endereço da página de venda em "Editar ficha" para ver ela aqui.</div>}
      </div>
    </div>
  );
}

interface ContaLinha { id: string; conta_ref: string; nome: string | null; empresa: string | null; cliente_id: string | null; sincronizada_em: string | null }

/** Contas de anúncios do projeto (Gerenciador da Meta): ligar uma conta a um projeto faz o gasto, os anúncios e os criativos que venderam aparecerem em Tráfego. */
export function GerenciadorDoProjeto({ clienteId, nomes, aoMudar }: { clienteId: string; nomes: Map<string, string>; aoMudar: () => void }) {
  const [contas, setContas] = useState<ContaLinha[]>([]);
  const ler = async () => {
    const { data } = await db.from("ads_contas").select("id, conta_ref, nome, empresa, cliente_id, sincronizada_em").order("nome");
    setContas((data ?? []) as ContaLinha[]);
  };
  useEffect(() => { void ler(); }, [clienteId]);
  const ligar = async (id: string, para: string | null) => {
    const { error } = await db.from("ads_contas").update({ cliente_id: para }).eq("id", id);
    if (error) { toast.error("Não consegui mudar a ligação da conta"); return; }
    toast.success(para ? "Conta ligada ao projeto. Abra Tráfego e criativos para puxar os dados." : "Conta desligada do projeto"); await ler(); aoMudar();
  };
  const minhas = contas.filter((c) => c.cliente_id === clienteId);
  const outras = contas.filter((c) => c.cliente_id !== clienteId);
  const rotulo = (c: ContaLinha) => `${c.nome ?? c.conta_ref}${c.empresa ? ` · ${c.empresa}` : ""}`;
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Gerenciador de anúncios</h4>
      <p className="mb-3 text-xs text-muted-foreground">Com a conta ligada, o gasto, o lucro e os criativos que venderam aparecem em "Tráfego e criativos".</p>
      {minhas.length === 0 && <p className="mb-3 text-sm">Nenhuma conta ligada a este projeto.</p>}
      <ul className="mb-3 space-y-1.5">
        {minhas.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <span>{rotulo(c)}<span className="ml-2 text-xs text-muted-foreground">{c.sincronizada_em ? `atualizada ${new Date(c.sincronizada_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "ainda não puxou dados"}</span></span>
            <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => void ligar(c.id, null)}>Desligar</button>
          </li>
        ))}
      </ul>
      {outras.length > 0 && (
        <label className="block text-sm">
          <span className="mb-1 block text-muted-foreground">Ligar outra conta a este projeto</span>
          <select className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" value="" onChange={(e) => { if (e.target.value) void ligar(e.target.value, clienteId); }}>
            <option value="">Escolher conta…</option>
            {outras.map((c) => <option key={c.id} value={c.id}>{rotulo(c)}{c.cliente_id ? ` (hoje em ${nomes.get(c.cliente_id) ?? "outro projeto"})` : ""}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
