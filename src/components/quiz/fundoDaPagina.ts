import { createContext } from "react";
import type { VisualQuiz } from "@/lib/quiz/quiz";

// Quando uma tela do quiz tem visual próprio (hoje: a oferta em vitrine), o QuizPlayer avisa quem desenha o fundo
// (a página pública ou a moldura do celular no Hub) para o fundo trocar junto. `undefined` = volta ao visual do quiz.
export const FundoDaPagina = createContext<(v?: VisualQuiz) => void>(() => undefined);
