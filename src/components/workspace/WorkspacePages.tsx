import { memo, useContext, useMemo, useRef } from "react";
import { Route, Routes, UNSAFE_LocationContext, UNSAFE_RouteContext, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import DashGeral from "@/pages/DashGeral";
import Clientes from "@/pages/Clientes";
import ClienteDetalhe from "@/pages/ClienteDetalhe";
import Atividades from "@/pages/Atividades";
import Notas from "@/pages/Notas";
import Produtividade from "@/pages/Produtividade";
import Agenda from "@/pages/Agenda";
import Admin from "@/pages/Admin";
import AdminZapCut from "@/pages/AdminZapCut";
import Automacoes from "@/pages/Automacoes";
import OperacaoLowTicket from "@/pages/OperacaoLowTicket";
import Ponte from "@/pages/Ponte";
import Conversas from "@/pages/Conversas";
import Desenho from "@/pages/Desenho";
import ModoFoco from "@/pages/ModoFoco";
import Navegador from "@/pages/Navegador";
import NotFound from "@/pages/NotFound";
import { useWorkspaceTabs } from "./WorkspaceTabs";
import { AbaAtivaContext } from "@/lib/workspace/abaAtiva";

const isClienteDetalhePath = (path: string) => /^\/clientes\/[^/?]+/.test(path);

// Cada aba mantém sua própria página montada (keep-alive): trocar de aba
// só esconde/mostra, sem recarregar dados nem misturar estado entre abas.
// `<Routes location>` faz useLocation/useParams/useSearchParams dentro da
// aba enxergarem o caminho DELA, não o da barra de endereço.
//
// Visualização dividida: com a guia ativa num par dividido, as duas guias do
// par aparecem lado a lado (esquerda/direita fixas, divisória arrastável).
// Todas as guias ficam sempre como filhas do MESMO container — só muda o
// estilo — pra nenhuma página ser desmontada ao dividir ou desfazer.
export function WorkspacePages() {
  const { tabs, activeId, divisao, larguras, moverDivisoria, igualarLarguras, focarGuia } = useWorkspaceTabs();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  // A rota de fora ("*", pathnameBase "/") não muda; guardada uma vez, as guias não ouvem cada navegação.
  const rotaDeFora = useContext(UNSAFE_RouteContext);
  const rotaPai = useRef(rotaDeFora).current;
  const dividido = !!divisao && divisao.includes(activeId);

  const arrastarDivisoria = (indice: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const caixa = containerRef.current?.getBoundingClientRect();
    if (!caixa) return;
    const mover = (ev: PointerEvent) => moverDivisoria(indice, (ev.clientX - caixa.left) / caixa.width);
    const soltar = () => { window.removeEventListener("pointermove", mover); window.removeEventListener("pointerup", soltar); };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  };

  return (
    <div ref={containerRef} className="flex h-full min-h-0 w-full">
      {tabs.map((tab) => {
        const [pathname, search = ""] = tab.path.split("?");
        // Posição do painel na tela dividida (0, 1, 2) ou -1.
        const indice = dividido ? divisao!.indexOf(tab.id) : -1;
        const lado = indice >= 0;
        const visivel = dividido ? lado : tab.id === activeId;
        return <div
          key={tab.id}
          data-aba-moldura=""   // a moldura da guia: o editor de roteiro mede esta caixa para cobrir exatamente a área da guia (14/11)
          // Clicou dentro da outra metade: ela vira a guia ativa (e a
          // navegação passa a valer pra ela).
          onPointerDownCapture={() => { if (lado && tab.id !== activeId) { focarGuia(tab.id); navigate(tab.path); } }}
          style={lado ? { order: indice * 2, width: `${(larguras[indice] ?? 1 / divisao!.length) * 100}%` } : undefined}
          // translateZ(0): vira a "moldura" das camadas `fixed` da página
          // (ex.: o editor de documento, que cobre a tela). Sem isso, numa
          // tela dividida o documento de uma metade tampava a janela toda.
          className={cn(
            "relative h-full min-h-0 min-w-0 [transform:translateZ(0)]",
            !visivel && "hidden",
            visivel && !lado && "flex-1",
            lado && tab.id === activeId && "after:pointer-events-none after:absolute after:inset-0 after:z-[60] after:ring-2 after:ring-inset after:ring-primary/40",
          )}
        >
          <ConteudoDaGuia tabId={tab.id} pathname={pathname} search={search} visivel={visivel} rotaPai={rotaPai}
            largura={lado ? (divisao!.length >= 3 ? "min-w-[max(320px,100%)]" : "min-w-[max(420px,100%)]")
              // O Modo Foco cabe numa janela estreita (foco total encosta a janela no canto da tela). A Operação low ticket (26/12/2026) também: é a tela do celular.
              : pathname === "/foco" || pathname === "/navegar" || pathname === "/operacao" ? "min-w-[max(320px,100%)]" : "min-w-[max(720px,100%)]"} />
        </div>;
      })}
      {/* Uma divisória entre cada par de painéis vizinhos. */}
      {dividido && divisao!.slice(0, -1).map((_, i) => (
        <div
          key={`divisoria-${i}`}
          role="separator"
          aria-label="Arraste para mudar a largura das guias"
          onPointerDown={arrastarDivisoria(i)}
          onDoubleClick={igualarLarguras}
          title="Arraste para ajustar · clique duas vezes para deixar todas iguais"
          className="group relative z-10 w-1.5 shrink-0 cursor-col-resize bg-border transition-colors hover:bg-primary/50"
          style={{ order: i * 2 + 1 }}
        >
          <span className="absolute left-1/2 top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/40 group-hover:bg-primary" />
        </div>
      ))}
    </div>
  );
}

// Conteúdo de uma guia, memorizado (26/10, Davi: "trocar de guia demora bastante"): trocar de guia só
// redesenha as duas guias que mudaram de visível/escondida; antes TODAS as páginas abertas eram
// redesenhadas a cada troca.
// O <Routes> de cada guia também lia o endereço da barra (o do app) só para "assinar" a mudança — e aí
// toda navegação redesenhava todas as páginas. Aqui ele recebe o endereço da PRÓPRIA guia, que só muda
// quando ela navega (as páginas continuam vendo o caminho delas, como antes).
const ConteudoDaGuia = memo(function ConteudoDaGuia({ tabId, pathname, search, visivel, largura, rotaPai }: {
  tabId: string; pathname: string; search: string; visivel: boolean; largura: string;
  rotaPai: React.ContextType<typeof UNSAFE_RouteContext>;
}) {
  const local = useMemo(() => ({ pathname, search: search ? `?${search}` : "", hash: "", state: null, key: tabId }), [pathname, search, tabId]);
  const contextoLocal = useMemo(() => ({ location: local, navigationType: "POP" as const }), [local]);
  return (
    <UNSAFE_RouteContext.Provider value={rotaPai}>
    <UNSAFE_LocationContext.Provider value={contextoLocal as React.ContextType<typeof UNSAFE_LocationContext>}>
    <AbaAtivaContext.Provider value={visivel}>
    <div className="h-full overflow-auto">
    {/* A página ocupa a largura da janela (nunca menos que 720px, ou 420px numa
        metade dividida). 20/10: era "w-fit" (a página esticava até o item mais
        largo) e um texto comprido empurrava tudo pro lado — agora o conteúdo se
        ajusta à janela e só rola pro lado se a janela ficar menor que o mínimo. */}
    <div className={cn("w-full", largura, isClienteDetalhePath(pathname) ? "" : pathname.startsWith("/desenho/") || pathname === "/navegar" ? "h-full" : "p-3 sm:p-6")}>
      <Routes location={local}>
        <Route path="/" element={<DashGeral />} />
        <Route path="/clientes" element={<Clientes />} />
        <Route path="/clientes/:id" element={<ClienteDetalhe />} />
        <Route path="/atividades" element={<Atividades />} />
        <Route path="/notas" element={<Notas />} />
        <Route path="/produtividade" element={<Produtividade />} />
        <Route path="/agenda" element={<Agenda />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/zapcut" element={<AdminZapCut />} />
        <Route path="/automacoes" element={<Automacoes />} />
        <Route path="/operacao" element={<OperacaoLowTicket />} />
        <Route path="/ponte" element={<Ponte />} />
        <Route path="/conversas" element={<Conversas />} />
        <Route path="/desenho/:id" element={<Desenho />} />
        <Route path="/foco" element={<ModoFoco />} />
        <Route path="/navegar" element={<Navegador />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </div>
    </div>
    </AbaAtivaContext.Provider>
    </UNSAFE_LocationContext.Provider>
    </UNSAFE_RouteContext.Provider>
  );
});
