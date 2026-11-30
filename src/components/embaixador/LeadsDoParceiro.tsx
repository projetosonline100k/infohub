// Aba "Leads" do embaixador (30/11/2026): os leads que ele trouxe, com contato e respostas do quiz.
import { Fragment, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronDown, Loader2, MessageCircle, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { foneBr } from "@/lib/whatsapp/ficha";

const db = supabase as unknown as SupabaseClient;
interface Lead { id: string; nome: string; email: string | null; whatsapp: string | null; instagram: string | null; etapa: string; em: string; respostas: { pergunta: string; resposta: string | null }[] | null; pode_chamar: boolean }

export function LeadsDoParceiro({ onChamar }: { onChamar?: (chave: string) => void }) {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const carregar = () => void db.rpc("embaixador_leads_contatos").then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setErro("Não consegui carregar os leads."); return; }
      setErro(""); setLeads((data ?? []) as Lead[]);
    });
    carregar();
    const t = setInterval(carregar, 30_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  if (!leads) return <div className="py-10 text-center text-sm text-muted-foreground">{erro || <Loader2 className="mx-auto h-5 w-5 animate-spin" />}</div>;
  const q = busca.trim().toLowerCase();
  const lista = leads.filter((l) => !q || [l.nome, l.email, l.whatsapp, l.instagram].some((v) => (v ?? "").toLowerCase().includes(q)));

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input className="pl-9" placeholder={`Buscar nos ${leads.length} leads`} value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      {!lista.length ? <p className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">{leads.length ? "Ninguém com esse nome." : "Quando alguém entrar pelo seu link e se cadastrar, aparece aqui."}</p> : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2 font-medium">Lead</th><th className="px-4 py-2 font-medium">Contato</th><th className="px-4 py-2 font-medium">Etapa</th><th className="px-4 py-2 font-medium">Chegou em</th><th className="px-4 py-2" /></tr></thead>
            <tbody>{lista.map((l) => (
              <Fragment key={l.id}>
                <tr className="cursor-pointer border-t border-border hover:bg-muted/40" onClick={() => setAberto(aberto === l.id ? null : l.id)}>
                  <td className="px-4 py-2"><span className="flex items-center gap-1.5 font-medium"><ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", aberto !== l.id && "-rotate-90")} />{l.nome}</span></td>
                  <td className="px-4 py-2 text-xs"><div>{l.whatsapp ?? "—"}</div><div className="text-muted-foreground">{[l.email, l.instagram && `@${l.instagram}`].filter(Boolean).join(" · ")}</div></td>
                  <td className="px-4 py-2"><span className={cn("rounded-full px-2 py-0.5 text-xs", l.etapa === "Comprou" ? "bg-emerald-500/15 text-emerald-600" : "bg-muted")}>{l.etapa}</span></td>
                  <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">{new Date(l.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="px-4 py-2 text-right">{onChamar && (l.pode_chamar && foneBr(l.whatsapp)
                    ? <Button size="sm" variant="outline" onClick={(ev) => { ev.stopPropagation(); onChamar(foneBr(l.whatsapp)!); }}><MessageCircle className="mr-1.5 h-4 w-4" />Chamar</Button>
                    : <span className="text-xs text-muted-foreground" title="Esse número já tinha falado com o projeto, comprado ou se cadastrado antes">{l.whatsapp ? "Já era do projeto" : "Sem WhatsApp"}</span>)}</td>
                </tr>
                {aberto === l.id && <tr className="border-t border-border bg-muted/30"><td colSpan={5} className="px-4 py-3">
                  {!l.respostas?.length ? <span className="text-xs text-muted-foreground">Sem respostas guardadas.</span>
                    : <dl className="grid gap-2 sm:grid-cols-2">{l.respostas.map((r, i) => <div key={i}><dt className="text-xs text-muted-foreground">{r.pergunta}</dt><dd className="text-sm">{r.resposta ?? "—"}</dd></div>)}</dl>}
                </td></tr>}
              </Fragment>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
