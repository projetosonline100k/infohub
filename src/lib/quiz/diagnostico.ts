// Tela de diagnóstico em cartões (Davi, 20/12): nível, "o que descobrimos sobre você" e "seu plano para começar".
// Tudo vem das respostas: `pergunta` é o id da pergunta e `valores[i]` o texto mostrado para a opção i.
export interface ConfigDiag {
  selo?: string;                       // "Diagnóstico concluído"
  rotulo?: string;                     // "SEU PONTO DE PARTIDA"
  nivel_rotulo?: string;               // "Seu nível atual"
  descobertas_titulo?: string;         // "O que descobrimos sobre você"
  linhas: { rotulo: string; pergunta: string; icone: "livro" | "som" | "alvo"; valores: string[]; destaque?: string }[];
  plano: {
    titulo: string;                    // "Seu plano para começar"
    tempo?: string;                    // "15 min/dia"
    pergunta: string;                  // pergunta que escolhe a versão do plano
    versoes: { passos: { icone: "cena" | "ouvido" | "revisar"; titulo: string; texto: string }[] }[];
    avisos: string[];                  // um por perfil (mesma ordem de `perfis`); **negrito** permitido
    botao?: string;
  };
}
