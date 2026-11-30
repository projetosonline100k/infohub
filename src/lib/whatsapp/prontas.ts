// Mensagens prontas (30/11/2026): o que muda de pessoa para pessoa é preenchido na hora e sempre aparece no campo antes de enviar.

const arrumar = (p: string) => (p === p.toLowerCase() || p === p.toUpperCase() ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p);

/** O primeiro nome usável entre os candidatos (o do quiz vem antes do apelido do WhatsApp). Emojis, bandeiras e números ficam de fora. */
export function primeiroNome(...candidatos: (string | null | undefined)[]): string | null {
  for (const c of candidatos) {
    const palavra = (c ?? "").replace(/[^\p{L}\p{M}'’ -]/gu, " ").split(/\s+/).find((p) => (p.match(/\p{L}/gu)?.length ?? 0) >= 2);
    if (palavra) return arrumar(palavra);
  }
  return null;
}

export function saudacao(quando: Date): string {
  const h = quando.getHours();
  return h >= 5 && h < 12 ? "Bom dia" : h >= 12 && h < 18 ? "Boa tarde" : "Boa noite";
}

/** Troca {nome} e {saudacao}. Sem nome, {nome} continua no texto, e o envio fica travado até ser preenchido. */
export function preencher(texto: string, nome: string | null, quando = new Date()): string {
  return texto.replace(/\{sauda[cç][aã]o\}/gi, saudacao(quando)).replace(/\{nome\}/gi, (marca) => nome ?? marca);
}
export const faltaPreencher = (texto: string) => /\{(nome|sauda[cç][aã]o)\}/i.test(texto);
