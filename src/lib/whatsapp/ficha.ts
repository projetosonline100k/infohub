// Ficha do contato (30/11/2026): achar no quiz a pessoa daquela conversa, e o estado real da mensagem enviada.

/** DDD + 8 últimos dígitos (igual a public.fone_br): ignora +55 e o nono dígito, sem confundir DDDs. null se não der. */
export function foneBr(telefone: string | null | undefined): string | null {
  let d = (telefone ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d.slice(0, 2) + d.slice(-8) : null;
}
export const mesmoTelefone = (a: string | null | undefined, b: string | null | undefined) => !!foneBr(a) && foneBr(a) === foneBr(b);

/** Sem confirmação e já antiga: não se sabe nada, então não se desenha risco (um risco só pareceria "não chegou"). */
export function semInformacao(ack: number | null | undefined, enviadaEm: string | null | undefined, agora = Date.now()): boolean {
  return ack == null && !!enviadaEm && agora - Date.parse(enviadaEm) > 10 * 60_000;
}

export type Entrega = "falhou" | "enviada" | "entregue" | "lida";
/** O que o WhatsApp confirmou. Sem confirmação (null) vale só "enviada": azul nunca é suposição. */
export function estadoDaEntrega(ack: number | null | undefined): Entrega {
  if (ack === -1) return "falhou";
  return (ack ?? 0) >= 3 ? "lida" : ack === 2 ? "entregue" : "enviada";
}
