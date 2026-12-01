import { useCallback, useState } from "react";

// "Onde eu estava" dentro de uma tela (01/12, Davi: "quando eu atualizar, que a parte em que eu estava não suma").
// Fica no sessionStorage: vale para o ⌘R desta janela e some quando ela é fechada.
const PREFIXO = "lugar:";

export function lerLugar<T>(chave: string): T | null {
  try { return JSON.parse(sessionStorage.getItem(PREFIXO + chave) ?? "null") as T | null; } catch { return null; }
}

export function salvarLugar(chave: string, valor: unknown) {
  try {
    if (valor === null || valor === undefined) sessionStorage.removeItem(PREFIXO + chave);
    else sessionStorage.setItem(PREFIXO + chave, JSON.stringify(valor));
  } catch { /* sem storage */ }
}

/** useState que sobrevive à atualização da página. A `chave` precisa ser fixa enquanto o componente viver. */
export function useLugar<T>(chave: string, inicial: T): [T, (valor: T) => void] {
  const [valor, setValor] = useState<T>(() => lerLugar<T>(chave) ?? inicial);
  const mudar = useCallback((novo: T) => { setValor(novo); salvarLugar(chave, novo); }, [chave]);
  return [valor, mudar];
}
