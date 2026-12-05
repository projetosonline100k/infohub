/** Demonstração do app dentro do quiz: um trecho de Reel treinado nas mesmas etapas do aplicativo. Tempos em segundos do vídeo. */
export interface LinhaDemo { en: string; pt: string; ini: number }
export interface FraseDemo { en: string; pt: string; ini: number; fim: number; linhas: LinhaDemo[] }
export interface ConfigDemoApp {
  video: string; poster?: string;
  criador: { arroba: string; titulo: string };
  /** Total de frases do Reel inteiro no app (a demonstração usa só as primeiras). */
  total_frases: number;
  frases: FraseDemo[];
  /** `imagem` (foto) ou `icone` (emoji) aparece ao lado da palavra em inglês no "Conectar". */
  pares: { en: string; pt: string; imagem?: string; icone?: string }[];
  montar: { frase: number; pecas: string[]; /** Menos peças, mais longas, para o modo fácil. */ pecas_facil?: string[]; /** Peças que não entram na resposta, só no modo difícil. */ extras?: string[]; glossario: Record<string, string> };
  /** Duração do Reel inteiro, em segundos (a demonstração usa só o começo). */
  duracao_total: number;
  fim: { titulo: string; texto: string; botao: string };
  jornada: JornadaDemo;
  /** Texto do selo no alto, que também sai da demonstração (padrão "Demonstração · pular"). */
  selo?: string;
  /** Modos que a pessoa pode escolher; os outros aparecem com cadeado. Sem isso, todos. O primeiro já vem marcado. */
  modos_liberados?: Modo[];
  /** Aviso do próximo nível, mostrado depois do primeiro bloco. */
  proximo_nivel?: { titulo: string; selo: string };
  /** O quiz acaba na trilha concluída: sem botão de sair, sem botão final e sem oferta depois. */
  termina_aqui?: boolean;
}

/** Linha de legenda que está sendo falada no instante `t` (a última que já começou). */
export function linhaNoTempo(frases: FraseDemo[], t: number): LinhaDemo | null {
  let atual: LinhaDemo | null = null;
  for (const f of frases) for (const l of f.linhas) if (t >= l.ini - 0.05) atual = l;
  return atual;
}
/** Ordem embaralhada sempre igual para as mesmas peças e nunca igual à certa (com 2+ peças diferentes). */
export function embaralhar<T>(itens: T[]): T[] {
  const n = itens.length;
  if (n < 2) return [...itens];
  const saida = itens.map((_, i) => itens[(i * 2 + 1) % n]);
  const unicas = new Set(saida).size === n ? saida : [...itens.slice(1), itens[0]];
  return unicas.every((x, i) => x === itens[i]) ? [...itens.slice(1), itens[0]] : unicas;
}
/** A próxima peça tocada é a certa? */
export const pecaCerta = (pecas: string[], jaPostas: number, tocada: string) => pecas[jaPostas] === tocada;

/** Diagnóstico e trilha mostrados antes do Reel. Os textos aceitam {resposta:id} e {perfil}; `focos` segue a ordem das opções da pergunta `foco_de`. */
export interface JornadaDemo {
  /** Teste direto (sem quiz antes): começa na trilha, sem a tela de diagnóstico. */
  sem_diagnostico?: boolean;
  foco_de?: string; focos?: string[];
  diagnostico: { titulo: string; nivel_rotulo?: string; nivel?: string; linhas: { icone: string; rotulo: string; texto: string }[]; foco?: string; botao: string };
  trilha: { titulo: string; texto: string; titulo_feito: string; texto_feito: string; botao: string; nos: { titulo: string; texto?: string; chegada?: boolean }[] };
}
/** Estado de cada bolinha: as primeiras `feitas` concluídas, a seguinte é a atual e o resto fica trancado. */
export const noDaTrilha = (indice: number, feitas: number): "feito" | "atual" | "trancado" => (indice < feitas ? "feito" : indice === feitas ? "atual" : "trancado");
/** Preenche os textos com as respostas. Resposta ausente some da lista em vez de deixar frase pela metade. */
export function preencherJornada(j: JornadaDemo, escolhas: Record<string, number>, texto: (t: string) => string): JornadaDemo {
  const completo = (t: string) => [...t.matchAll(/\{resposta:([\w-]+)\}/g)].every((m) => escolhas[m[1]] !== undefined);
  const por = (t: string) => (completo(t) ? texto(t).replace(/^./, (c) => c.toUpperCase()) : "");
  const foco = j.foco_de !== undefined ? j.focos?.[escolhas[j.foco_de]] : undefined;
  return { ...j, diagnostico: { ...j.diagnostico, nivel: j.diagnostico.nivel ? texto(j.diagnostico.nivel) : "", linhas: j.diagnostico.linhas.map((l) => ({ ...l, texto: por(l.texto) })), foco: foco ?? "" } };
}

export type Modo = "facil" | "normal" | "dificil";
/** O que muda em cada modo: apoio na legenda, figuras, ajuda e tamanho do desafio. */
export const MODOS: Record<Modo, { nome: string; cor: string; resumo: string; legendaPt: "sempre" | "ao_tocar" | "nunca"; figuras: boolean; ajuda: boolean }> = {
  facil: { nome: "Fácil", cor: "#22a853", resumo: "Legenda em português junto e menos peças", legendaPt: "sempre", figuras: true, ajuda: true },
  normal: { nome: "Normal", cor: "#2f6bff", resumo: "Tradução quando você tocar", legendaPt: "ao_tocar", figuras: true, ajuda: true },
  dificil: { nome: "Difícil", cor: "#7c3aed", resumo: "Sem tradução, sem figuras e com peças a mais", legendaPt: "nunca", figuras: false, ajuda: false },
};
/** Peças certas (em ordem) e todas as que aparecem na tela, conforme o modo. */
export function pecasDoModo(m: ConfigDemoApp["montar"], modo: Modo): { certas: string[]; todas: string[] } {
  const certas = modo === "facil" && m.pecas_facil?.length ? m.pecas_facil : m.pecas;
  return { certas, todas: modo === "dificil" ? [...certas, ...(m.extras ?? [])] : certas };
}
export const ENTENDEU = ["Quase nada", "Uma parte", "Quase tudo"];
/** Frase da conquista a partir do que a própria pessoa marcou; só fala em evolução quando ela marcou mais depois. */
export function evolucao(antes: number, depois: number): string {
  if (depois > antes) return "Você mesmo marcou que entendeu mais.";
  if (depois === antes && depois === ENTENDEU.length - 1) return "Você já entendia bem esse trecho.";
  return "Ouvido se acostuma com repetição. Vale ouvir esse trecho mais uma vez.";
}
export const emMinutos = (seg: number) => { const s = Math.round(seg); return s < 60 ? `${s} segundos` : `${Math.floor(s / 60)}min${String(s % 60).padStart(2, "0")}`; };
