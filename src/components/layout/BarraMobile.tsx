import { ArrowLeft, Search, TrendingUp } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { AvisosEquipe } from "./AvisosEquipe";
import { useWorkspaceTabs } from "@/components/workspace/WorkspaceTabs";
import { cn } from "@/lib/utils";

/** Barra de cima no celular (27/12/2026): no lugar das guias do navegador (que só fazem sentido no computador). Menu, voltar, título da tela, atalho da Operação, busca e avisos. */
export function BarraMobile({ onAbrirBusca }: { onAbrirBusca: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { tabs, activeId, nomesPorEndereco } = useWorkspaceTabs();
  const ativa = tabs.find((t) => t.id === activeId);
  const titulo = (ativa && (nomesPorEndereco[ativa.path] || ativa.title)) || "Infopro Hub";
  const naOperacao = pathname.startsWith("/operacao");
  const raiz = pathname === "/" || naOperacao;
  const botao = "grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground active:bg-accent";

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border bg-background px-2 pt-[env(safe-area-inset-top)] md:hidden">
      <SidebarTrigger className="h-10 w-10 shrink-0" />
      {!raiz && <button type="button" onClick={() => navigate(-1)} className={botao} aria-label="Voltar"><ArrowLeft className="h-5 w-5" /></button>}
      <p className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{titulo}</p>
      <button type="button" onClick={() => navigate("/operacao")} className={cn(botao, naOperacao && "text-primary")} aria-label="Operação low ticket"><TrendingUp className="h-5 w-5" /></button>
      <button type="button" onClick={onAbrirBusca} className={botao} aria-label="Buscar"><Search className="h-5 w-5" /></button>
      <AvisosEquipe />
    </header>
  );
}
