export const ESTILOS: [string, string][] = [["destaque", "Destaque"], ["limpo", "Limpo"], ["impacto", "Impacto"], ["cortes", "Só cortes"]];

export type Campo = { chave: string; rotulo: string; opcoes: [string, string][] };

// A primeira opção (valor vazio) é o comportamento padrão do ZapCut.
export const CAMPOS: Campo[] = [
  { chave: "fundo", rotulo: "Fundo", opcoes: [["", "O do vídeo"], ["sem", "Sem fundo, com cenas (1.1)"]] },
  { chave: "velocidade", rotulo: "Velocidade", opcoes: [["", "Normal (1x)"], ["1.1", "1.1x"], ["1.2", "1.2x"], ["1.3", "1.3x"]] },
  { chave: "musica", rotulo: "Música de fundo", opcoes: [["", "Sem música"], ["gymnopedie-1", "Satie · Gymnopédie nº 1"], ["gymnopedie-3", "Satie · Gymnopédie nº 3"], ["gnossienne-1", "Satie · Gnossienne nº 1"], ["gnossienne-3", "Satie · Gnossienne nº 3"], ["clair-de-lune", "Debussy · Clair de lune"], ["air-bach", "Bach · Air"]] },
  { chave: "volume", rotulo: "Volume da música", opcoes: [["", "Baixo"], ["medio", "Médio"], ["alto", "Alto"]] },
  { chave: "ritmo", rotulo: "Ritmo dos cortes", opcoes: [["", "Normal"], ["apertado", "Apertado (quase sem pausa)"], ["solto", "Solto (com respiro)"]] },
  { chave: "zoom", rotulo: "Zoom", opcoes: [["", "Só quando pedir"], ["alternado", "Alternado, para dar dinamismo"]] },
  { chave: "cor", rotulo: "Cor do vídeo", opcoes: [["", "Original"], ["viva", "Mais viva"], ["quente", "Quente"], ["fria", "Fria"], ["pb", "Preto e branco"]] },
  { chave: "legenda_cor", rotulo: "Cor da legenda", opcoes: [["", "A do estilo"], ["amarelo", "Amarelo"], ["branco", "Branco"], ["verde", "Verde"], ["azul", "Azul"], ["rosa", "Rosa"]] },
  { chave: "legenda_tamanho", rotulo: "Tamanho da legenda", opcoes: [["", "O do estilo"], ["pequena", "Menor"], ["grande", "Maior"]] },
  { chave: "legenda_posicao", rotulo: "Posição da legenda", opcoes: [["", "A do estilo"], ["meio", "No meio"], ["baixo", "Mais embaixo"]] },
];

export function Selecao({ campo, valor, aoMudar }: { campo: Campo; valor: string; aoMudar: (v: string) => void }) {
  return (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{campo.rotulo}</span>
      <select value={valor} onChange={(e) => aoMudar(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground">
        {campo.opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}
