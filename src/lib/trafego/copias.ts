// Mapa de cópias (01/01/2027): junta cada conjunto original com as duplicações dele.
// A Meta mantém o nome e acrescenta " — Cópia" (ou " - Copy"); é por isso que a família é achada pelo nome.
const SUFIXO = /(\s*[—–-]\s*(c[óo]pia|copy)(\s*\d+)?)+\s*$/i;
export const nomeBase = (nome: string) => nome.replace(SUFIXO, "").trim();
export const ehCopia = (nome: string) => SUFIXO.test(nome);

export interface ConjuntoSimples { ref: string; nome: string; conta: string }
export interface Familia<T extends ConjuntoSimples> { chave: string; nome: string; original: T | null; copias: T[] }

// Os ids da Meta crescem com o tempo: menor = criado antes.
const porCriacao = (a: ConjuntoSimples, b: ConjuntoSimples) => a.ref.length - b.ref.length || a.ref.localeCompare(b.ref);

/** Só devolve famílias com pelo menos uma cópia, a mais recente primeiro. Se o original sumiu, as cópias continuam juntas. */
export function familiasDeCopias<T extends ConjuntoSimples>(conjuntos: T[]): Familia<T>[] {
  const mapa = new Map<string, T[]>();
  for (const c of conjuntos) {
    const k = `${c.conta}|${nomeBase(c.nome)}`;
    mapa.set(k, [...(mapa.get(k) ?? []), c]);
  }
  const saida: Familia<T>[] = [];
  for (const [chave, lista] of mapa) {
    if (!lista.some((c) => ehCopia(c.nome))) continue;
    const ordem = [...lista].sort(porCriacao);
    const original = ordem.find((c) => !ehCopia(c.nome)) ?? null;
    saida.push({ chave, nome: nomeBase(ordem[0].nome), original, copias: ordem.filter((c) => c !== original) });
  }
  return saida.sort((a, b) => porCriacao(b.copias[b.copias.length - 1], a.copias[a.copias.length - 1]));
}
