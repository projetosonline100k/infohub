// Mensagens automáticas de um número: o que cada fluxo manda, na ordem, e o que muda ao ligar (Configurações do número, 30/11/2026).
import type { GrafoFluxo } from "../../../supabase/functions/_shared/fluxo";

/** Andamento que ainda pode mandar mensagem. */
export const EXECUCOES_NO_MEIO = ["iniciar", "rodando", "aguardando_resposta", "aguardando_tempo", "pausado"];

/** Os textos (e legendas de mídia) do fluxo, andando a partir do início; blocos soltos ficam de fora, porque nunca são enviados. */
export function mensagensDoFluxo(g: GrafoFluxo | null | undefined): string[] {
  const nos = new Map((g?.nos ?? []).map((n) => [n.id, n]));
  const inicio = (g?.nos ?? []).find((n) => n.tipo === "inicio");
  const fila = inicio ? [inicio.id] : [];
  const vistos = new Set(fila);
  const textos: string[] = [];
  while (fila.length) {
    const id = fila.shift() as string;
    const no = nos.get(id);
    if (!no) continue;
    if (no.tipo === "mensagem" || no.tipo === "midia") {
      const texto = (no.dados?.texto ?? "").trim();
      const midia = no.tipo === "midia" ? `[${no.dados?.midia_tipo ?? "arquivo"}]` : "";
      const tudo = [midia, texto].filter(Boolean).join(" ");
      if (tudo) textos.push(tudo);
    }
    for (const l of g?.ligacoes ?? []) if (l.de === id && !vistos.has(l.para)) { vistos.add(l.para); fila.push(l.para); }
  }
  return textos;
}

/** O que a confirmação precisa avisar antes de ligar. O gatilho de tag pega a base inteira; os outros, só quem chega depois. */
export function avisoAoLigar(gatilho: string, tag?: string | null): string {
  if (gatilho === "manual") return "Ele não começa sozinho: só quando você clica em “Iniciar fluxo” no chat de um lead.";
  if (gatilho === "tag") return `Atenção: entram TODAS as pessoas com a tag “${tag ?? ""}”, inclusive quem já está na base. Cada uma entra uma vez só.`;
  return "Vale só para quem cumprir a condição a partir de agora. Quem passou enquanto estava desligado não recebe.";
}
