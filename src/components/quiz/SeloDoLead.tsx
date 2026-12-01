import { createContext, useContext } from "react";
import { codigoDaMarca } from "@/lib/quiz/afiliados";
import { cn } from "@/lib/utils";
import type { LeadQuiz } from "@/lib/quiz/painel";

// De quem é o lead (30/11/2026, Davi: "caso estiver mostrando no meu, que esteja marcado que o lead é dele; no dele, que
// apareça tudo certinho e bem bonito"). No painel do dono: "🤝 Lead do Eduardo". No do embaixador: "✨ Seu lead".
export interface DonosDosLeads { nomes: Map<string, string>; souEu?: boolean }
export const DonoDoLead = createContext<DonosDosLeads>({ nomes: new Map() });
const NOVO_POR = 30 * 60_000;

export function SeloDoLead({ lead, className }: { lead: Pick<LeadQuiz, "utm" | "criada_em">; className?: string }) {
  const { nomes, souEu } = useContext(DonoDoLead);
  const codigo = codigoDaMarca(lead.utm?.utm_content);
  const nome = codigo ? nomes.get(codigo) : undefined;
  if (!nome) return null;
  const novo = Date.now() - Date.parse(lead.criada_em) < NOVO_POR;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1 align-middle", className)}>
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-violet-300/50 bg-gradient-to-r from-violet-500/30 to-fuchsia-500/25 px-2 py-0.5 text-[11px] font-semibold text-violet-100 shadow-[0_0_14px_rgba(167,139,250,0.25)]">
        {souEu ? "✨ Seu lead" : `🤝 Lead do ${nome.split(" ")[0]}`}
      </span>
      {novo && <span className="animate-pulse whitespace-nowrap rounded-full bg-emerald-400 px-1.5 py-0.5 text-[10px] font-bold text-emerald-950">Novo</span>}
    </span>
  );
}
