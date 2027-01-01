// Retenção da VSL (01/01/2027): quantas pessoas ainda assistiam em cada ponto do vídeo.
// Passos gravados pelas páginas: livros_d<s> (abriu a página com vídeo; botões no segundo s) e livros_s<s> (assistiu até s, de 5 em 5).
export interface LinhaPasso { sessao: string; passo: string }
export interface Retencao {
  abriram: number; ligaramSom: number; viramOferta: number; sim: number; nao: number;
  /** Segundo em que os botões aparecem (o último publicado). */
  oferta: number | null;
  curva: { s: number; pessoas: number; pct: number }[];
}

export function retencao(linhas: LinhaPasso[]): Retencao {
  const paginas = new Set<string>(), ate = new Map<string, number>();
  let oferta: number | null = null;
  for (const l of linhas) {
    const m = /^livros_([sd])(\d+)$/.exec(l.passo);
    if (!m) continue;
    const n = Number(m[2]);
    if (m[1] === "d") { paginas.add(l.sessao); oferta = n; }
    else ate.set(l.sessao, Math.max(n, ate.get(l.sessao) ?? 0));
  }
  // só conta quem passou pela página com vídeo (a página só de texto usa os mesmos nomes de passo)
  for (const s of ate.keys()) paginas.add(s);
  const dela = (passo: string) => new Set(linhas.filter((l) => l.passo === passo && paginas.has(l.sessao)).map((l) => l.sessao)).size;
  const maximos = [...ate.values()], fim = maximos.length ? Math.max(...maximos) : -1;
  const curva: Retencao["curva"] = [];
  for (let s = 0; s <= fim; s += 5) {
    const pessoas = maximos.filter((v) => v >= s).length;
    curva.push({ s, pessoas, pct: pessoas / maximos.length });
  }
  return { abriram: paginas.size, ligaramSom: ate.size, viramOferta: dela("livros_oferta"), sim: dela("livros_sim"), nao: dela("livros_nao"), oferta, curva };
}
