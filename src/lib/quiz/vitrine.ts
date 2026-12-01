import type { VisualQuiz } from "./quiz";

/** Textos e imagens próprios da oferta em vitrine; o resto vem dos campos normais da oferta. */
export interface ConfigVitrine {
  selo?: string; /** Trecho do título que ganha o degradê. */ destaque?: string; chamada?: string; preco_titulo?: string; botao_curto?: string;
  telas: { url: string; legenda?: string }[];
  /** Quadro de campanha logo acima de cada cartão de preço, no formato do "cupom aplicado": frase, nome da oferta e selo. */
  faixa?: { titulo?: string; nome: string; selo?: string };
  /** Identidade visual só da oferta (ex.: oferta escura num quiz claro). */ visual?: VisualQuiz;
  /** Seção "por que funciona", entre o vídeo e os recursos. `abertura` e `fecho` aceitam **negrito**. */
  porque?: { titulo: string; abertura?: string; itens: { icone?: string; titulo: string; texto: string }[]; fecho?: string };
  /** `foco` = que altura da imagem mostrar no recorte, de 0 (topo) a 100. */
  recursos: { icone?: string; titulo: string; texto?: string; imagem?: string; foco?: number }[];
}
/** [antes, destaque, depois]; se o trecho não está no título, não há destaque. */
export function separarDestaque(titulo: string, destaque?: string): [string, string, string] {
  const i = destaque ? titulo.indexOf(destaque) : -1;
  return i < 0 ? [titulo, "", ""] : [titulo.slice(0, i), destaque!, titulo.slice(i + destaque!.length)];
}
/** "a **b** c" → pedaços, com o negrito marcado. */
export const negritoEmPartes = (s: string) => s.split("**").map((texto, i) => ({ texto, forte: i % 2 === 1 })).filter((p) => p.texto);
