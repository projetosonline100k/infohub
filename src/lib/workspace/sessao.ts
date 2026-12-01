import { isDesktop } from "@/lib/platform";
import type { WorkspaceTab } from "@/components/workspace/WorkspaceTabs";

// Reabrir o app do jeito que estava (pedido do Davi): as guias de cima, a
// ativa, a tela dividida e em que página cada guia estava. No app do Mac só a
// janela principal guarda e restaura — guias destacadas e o Atlas têm a própria
// árvore e não podem sobrescrever a sessão dela.
// No navegador (01/12, Davi: "quando eu atualizar, que as guias não sumam"): cada
// aba do navegador guarda a sua (sessionStorage, vale para o ⌘R). O Hub instalado
// como app também guarda uma cópia que vale depois de fechar e abrir.
export interface SessaoWorkspace { tabs: WorkspaceTab[]; activeId: string; divisao: string[] | null; larguras: number[] }
const CHAVE = "workspace:sessao";

// Rótulo da janela no Tauri; sem ele, decide pelo caminho com que a janela nasceu
// (a principal nasce em "/", as destacadas na rota da guia, o Atlas em /jarvis).
const caminhoDeNascimento = typeof window !== "undefined" ? window.location.pathname : "";
export function ehJanelaPrincipal(): boolean {
  if (!isDesktop()) return false;
  const rotulo = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } })
    .__TAURI_INTERNALS__?.metadata?.currentWindow?.label;
  return rotulo ? rotulo === "main" : caminhoDeNascimento === "/";
}

/** Nome dado à janela aberta por "abrir guia numa janela nova" no navegador: ela nasce com a cópia da sessão de quem abriu. */
export const JANELA_DESTACADA = "guia-destacada";

const instalado = () => { try { return window.matchMedia("(display-mode: standalone)").matches; } catch { return false; } };

/** Onde a sessão fica guardada nesta janela, na ordem de leitura. */
function guardas(): Storage[] {
  if (typeof window === "undefined") return [];
  try {
    if (isDesktop()) return ehJanelaPrincipal() ? [localStorage] : [];
    if (window.name.startsWith(JANELA_DESTACADA)) return [];
    return instalado() ? [sessionStorage, localStorage] : [sessionStorage];
  } catch {
    return [];
  }
}

function ler(guarda: Storage): SessaoWorkspace | null {
  try {
    const s = JSON.parse(guarda.getItem(CHAVE) || "null") as SessaoWorkspace | null;
    if (!s || !Array.isArray(s.tabs) || !s.tabs.length || !s.tabs.some((t) => t.id === s.activeId)) return null;
    return s;
  } catch {
    return null;
  }
}

export function lerSessao(): SessaoWorkspace | null {
  for (const guarda of guardas()) {
    const s = ler(guarda);
    if (s) return s;
  }
  return null;
}

export function salvarSessao(s: SessaoWorkspace) {
  for (const guarda of guardas()) {
    try { guarda.setItem(CHAVE, JSON.stringify(s)); } catch { /* sem storage */ }
  }
}

// Chamado antes do React montar: a janela principal nasce em "/" e aqui já
// pula pro endereço da guia que estava ativa (o roteador lê o endereço ao criar).
export function restaurarRotaInicial() {
  if (window.location.pathname !== "/" || window.location.search) return;
  const s = lerSessao();
  const ativa = s?.tabs.find((t) => t.id === s.activeId);
  if (ativa && ativa.path !== "/") window.history.replaceState(null, "", ativa.path);
}
