/** Textos da página de venda do visual "plano". Preço, parcelas, link, garantia e perguntas vêm da própria oferta. */
export interface PlanoPagina {
  selo?: string; titulo: string; subtitulo?: string; botao: string; linha_preco?: string;
  como: { titulo: string; passos: { titulo: string; texto: string }[] };
  galeria?: { titulo?: string; imagens: { url: string; legenda?: string }[] };
  para_voce: { titulo: string; itens: string[] };
  destaque?: string; comece?: string; garanta?: string; garantia_titulo?: string;
  cartao: { faixa: string; produto: string; inclui?: string[]; nota?: string };
  fim?: { titulo: string; paragrafos: string[] };
}
export interface ConfigCarrossel { imagens: { url: string; legenda?: string }[] }
/** Análise com medidor: a nota é a soma das notas das respostas; `niveis` em ordem crescente de `ate`. */
/** Parte de baixo da análise: por que a dificuldade acontece e o que reforçar. `opcoes` segue a ordem das opções da pergunta `pergunta`. */
export interface PorqueAnalise { pergunta: string; titulo?: string; opcoes: { titulo: string; texto: string; /** Fonte da pesquisa, em linha pequena. */ fonte?: string; /** Imagem de prova (ex.: notícia), opcional. */ imagem?: string; reforcos_titulo?: string; reforcos: { icone?: string; titulo: string; texto?: string }[] }[]; fecho?: string }
export interface ConfigAnalise { rotulo_nota: string; subtitulo?: string; niveis: { ate: number; nome: string; descricao?: string; icone?: string }[]; porque?: PorqueAnalise }

/** Onde o marcador fica na régua, de 6% a 94% (nunca colado na ponta). */
export function posicaoNaRegua(nota: number, teto: number): number {
  const frac = teto > 0 ? Math.max(0, Math.min(1, nota / teto)) : 0;
  return Math.round(6 + frac * 88);
}
/** "a ==b== c" → pedaços, com o do meio grifado. */
export function partesDoGrifo(s: string): { texto: string; grifo: boolean }[] {
  return (s ?? "").split("==").map((texto, i) => ({ texto, grifo: i % 2 === 1 })).filter((p) => p.texto);
}
