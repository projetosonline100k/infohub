// Telas de resultado do estilo "claudia" (19/12/2026, Davi: "quero idêntico, só modelando para o nosso produto"):
// "em 2 semanas já dá pra notar", "você chega lá em tal data", "suas respostas anteciparam em N dias" e o plano semana a semana.
// A data é uma ESTIMATIVA por regra simples (nível + minutos por dia), não um dado medido. A regra fica aqui, num lugar só, para dar para ajustar.
import type { PerguntaQuiz } from "./quiz";

export interface ConfigPlanoCl {
  modo: "semanas2" | "data" | "antecipou" | "plano";
  /** Aceita {data}, {dias}, {minutos}, {semanas}, {nivel} e {resposta:id}. */
  titulo?: string; texto?: string;
  /** Etiquetas do gráfico e do plano. */
  rotulo?: string; alvo?: string; aviso?: string;
  passos?: { icone: string; titulo: string; texto: string }[];
}

export interface CalculoPlano { nota: number; minutos: number; semanas: number; diasAntes: number; data: string; dataSemBonus: string; nivel: string }

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const formatar = (d: Date, ano: number) => `${d.getDate()} de ${MESES[d.getMonth()]}${d.getFullYear() !== ano ? ` de ${d.getFullYear()}` : ""}`;

/** Semanas até "entender Reels sem legenda": 12 (começando), 8 (meio), 5 (já pega bastante), a 15 min por dia; menos minutos alongam, mais minutos encurtam (entre 3 e 26). */
export function calcularPlano(perguntas: PerguntaQuiz[], escolhas: Record<string, number>, marcadas: Record<string, number[]>, hoje = new Date()): CalculoPlano {
  const nota = perguntas.reduce((s, x) => s + (x.opcoes[escolhas[x.id]]?.nota ?? 0), 0);
  const qMin = perguntas.find((x) => x.id === "dedicacao");
  const textoMin = qMin?.opcoes[escolhas.dedicacao]?.resumo ?? qMin?.opcoes[escolhas.dedicacao]?.texto ?? "15";
  const minutos = Math.max(5, parseInt(textoMin.replace(/\D/g, ""), 10) || 15);
  const base = nota <= 2 ? 12 : nota <= 5 ? 8 : 5;
  const semanas = Math.min(26, Math.max(3, Math.round((base * 15) / minutos)));
  // "Suas respostas anteciparam…": 2 dias por assunto marcado (até 4) + 3 por ter escolhido um horário fixo para treinar.
  const diasAntes = Math.min(4, marcadas.temas?.length ?? 0) * 2 + (escolhas.momento !== undefined ? 3 : 0);
  const fim = new Date(hoje); fim.setDate(fim.getDate() + semanas * 7);
  const comBonus = new Date(fim); comBonus.setDate(comBonus.getDate() - diasAntes);
  const ano = hoje.getFullYear();
  return { nota, minutos, semanas, diasAntes, data: formatar(comBonus, ano), dataSemBonus: formatar(fim, ano), nivel: nota <= 2 ? "partindo do zero" : nota <= 5 ? "no meio do caminho" : "já pegando bastante" };
}

/** Troca {data}, {dias}, {minutos}, {semanas} e {nivel} nos textos da tela. */
export const comPlano = (s: string | undefined, c: CalculoPlano) => (s ?? "")
  .replace(/\{data\}/g, c.data).replace(/\{dias\}/g, String(c.diasAntes)).replace(/\{minutos\}/g, String(c.minutos))
  .replace(/\{semanas\}/g, String(c.semanas)).replace(/\{nivel\}/g, c.nivel);
