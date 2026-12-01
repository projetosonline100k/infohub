// Tela "Contatos" da land page (01/12/2026, Davi: "quero ver os dados que estão chegando"). Atualiza sozinha.
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, Copy, Loader2, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { linkWhatsapp } from "@/lib/quiz/whatsapp";
import { cn } from "@/lib/utils";
import { contatosParaPlanilha, filtrarContatos, numeroParaWhatsapp, origemDoContato, resumoDosContatos, type ContatoDaPagina, type FiltroContato } from "@/lib/landpage/contatos";

const db = supabase as unknown as SupabaseClient;   // tabelas ainda fora dos tipos gerados
export interface DadosContatos { contatos: ContatoDaPagina[]; visitas: number; cliques: number }

export function ContatosLandpage({ landpageId, nome, onVoltar }: { landpageId: string; nome: string; onVoltar: () => void }) {
  const [dados, setDados] = useState<DadosContatos | null>(null);
  const [atualizado, setAtualizado] = useState<Date | null>(null);
  const [falhou, setFalhou] = useState(false);

  const carregar = useCallback(async () => {
    const eventos = (tipo: string) => db.from("landpage_eventos").select("id", { count: "exact", head: true }).eq("landpage_id", landpageId).eq("tipo", tipo);
    const [lista, visitas, cliques] = await Promise.all([
      db.from("landpage_leads").select("id, nome, email, whatsapp, plano, utm, criado_em").eq("landpage_id", landpageId).order("criado_em", { ascending: false }).limit(1000),
      eventos("visita"), eventos("cta"),
    ]);
    if (lista.error || visitas.error || cliques.error) { setFalhou(true); return; }
    setFalhou(false);
    setDados({ contatos: (lista.data ?? []) as ContatoDaPagina[], visitas: visitas.count ?? 0, cliques: cliques.count ?? 0 });
    setAtualizado(new Date());
  }, [landpageId]);
  useEffect(() => {
    void carregar();
    const t = window.setInterval(() => void carregar(), 20000);
    return () => window.clearInterval(t);
  }, [carregar]);

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" className="gap-1" onClick={onVoltar}><ArrowLeft className="h-4 w-4" />Voltar</Button>
        <h2 className="mr-auto min-w-0 truncate text-lg font-bold">Contatos · {nome}</h2>
        {atualizado && <span className="text-xs text-muted-foreground">Atualizado às {atualizado.toLocaleTimeString("pt-BR")}</span>}
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void carregar()}><RefreshCw className="h-4 w-4" />Atualizar</Button>
      </header>
      {falhou && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm">Não consegui carregar os contatos agora. Tento de novo sozinho em instantes.</p>}
      {dados ? <PainelContatos {...dados} /> : !falhou && <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
    </div>
  );
}

export function PainelContatos({ contatos, visitas, cliques }: DadosContatos) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroContato>("todos");
  const r = resumoDosContatos(contatos);
  const visiveis = filtrarContatos(contatos, busca, filtro);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(contatosParaPlanilha(visiveis)); toast.success(`${visiveis.length} contatos copiados. É só colar na planilha.`); }
    catch { toast.error("Não consegui copiar"); }
  };
  const cartao = (rotulo: string, valor: number, apoio?: string) => (
    <div className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{rotulo}</p><p className="text-2xl font-bold">{valor}</p>{apoio && <p className="text-xs text-muted-foreground">{apoio}</p>}</div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cartao("Contatos", r.total, `${r.hoje} hoje`)}
        {cartao("Clicaram em um plano", r.comPlano, "ainda não é compra")}
        {cartao("Não clicaram em plano", r.semPlano, "vale chamar")}
        {cartao("Visitas na página", visitas, `${cliques} clicaram no botão`)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className="min-w-0 flex-1 rounded-md border bg-background px-2.5 py-1.5 text-sm" placeholder="Buscar por nome, e-mail ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar contato" />
        {([["todos", "Todos"], ["sem_plano", "Sem plano"], ["com_plano", "Clicaram em plano"]] as const).map(([id, rotulo]) => (
          <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", filtro === id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{rotulo}</button>
        ))}
        <Button variant="outline" size="sm" className="gap-1.5" disabled={!visiveis.length} onClick={() => void copiar()}><Copy className="h-4 w-4" />Copiar para planilha</Button>
      </div>
      {!visiveis.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{contatos.length ? "Nenhum contato com esse filtro." : "Ninguém preencheu ainda. Assim que alguém preencher, aparece aqui."}</p>
        : <ul className="divide-y rounded-xl border bg-card">
          {visiveis.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words font-semibold">{c.nome}</p>
                <p className="break-all text-sm text-muted-foreground">{c.email} · {c.whatsapp}</p>
                <p className="text-xs text-muted-foreground">{new Date(c.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {origemDoContato(c)}</p>
              </div>
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", c.plano ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300")}>{c.plano ? `Clicou no ${c.plano}` : "Não clicou em plano"}</span>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void abrirLinkExterno(linkWhatsapp(numeroParaWhatsapp(c.whatsapp)))}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
            </li>
          ))}
        </ul>}
    </div>
  );
}
