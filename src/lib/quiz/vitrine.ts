import type { VisualQuiz } from "./quiz";

/** Textos e imagens próprios da oferta em vitrine; o resto vem dos campos normais da oferta. */
export interface ConfigVitrine {
  selo?: string; /** Trecho do título que ganha o degradê. */ destaque?: string; chamada?: string; preco_titulo?: string; botao_curto?: string;
  telas: { url: string; legenda?: string }[];
  /** Cores de outra marca. `a`, `b` e `claro` são "r,g,b". Sem isso, vale o degradê do Instagram. */
  cores?: { degrade?: string; a?: string; b?: string; claro?: string; forte?: string; painel?: string; barra?: string };
  /** Linha pequena da barra de compra, acima do preço. */ barra_rotulo?: string;
  /** Quadro de campanha logo acima de cada cartão de preço, no formato do "cupom aplicado": frase, nome da oferta e selo. */
  faixa?: { titulo?: string; nome: string; selo?: string };
  /** Identidade visual só da oferta (ex.: oferta escura num quiz claro). */ visual?: VisualQuiz;
  /** Seção "por que funciona", entre o vídeo e os recursos. `abertura` e `fecho` aceitam **negrito**. */
  porque?: { titulo: string; abertura?: string; itens: { icone?: string; titulo: string; texto: string }[]; fecho?: string };
  /** `foco` = que altura da imagem mostrar no recorte, de 0 (topo) a 100. */
  recursos: { icone?: string; titulo: string; texto?: string; imagem?: string; foco?: number }[];
}
/** `cores` → variáveis CSS da vitrine; só entra o que foi informado. */
export const variaveisDaVitrine = (c: ConfigVitrine["cores"] = {}) => Object.fromEntries(
  ([["--ig", c.degrade], ["--ov-a", c.a], ["--ov-b", c.b], ["--ov-c", c.claro], ["--ov-forte", c.forte], ["--ov-painel", c.painel], ["--ov-barra-fundo", c.barra]] as const).filter(([, v]) => !!v),
) as Record<string, string>;
/** [antes, destaque, depois]; se o trecho não está no título, não há destaque. */
export function separarDestaque(titulo: string, destaque?: string): [string, string, string] {
  const i = destaque ? titulo.indexOf(destaque) : -1;
  return i < 0 ? [titulo, "", ""] : [titulo.slice(0, i), destaque!, titulo.slice(i + destaque!.length)];
}
/** "a **b** c" → pedaços, com o negrito marcado. */
export const negritoEmPartes = (s: string) => s.split("**").map((texto, i) => ({ texto, forte: i % 2 === 1 })).filter((p) => p.texto);
