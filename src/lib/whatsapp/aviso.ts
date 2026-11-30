// Quando uma mensagem do WhatsApp merece aviso no Hub e o que ele mostra (30/11/2026).
export interface MensagemParaAviso {
  id: string; conta?: string | null; chat_id: string; chat_nome: string | null; eh_grupo: boolean; de_mim: boolean;
  tipo: string; texto: string | null; enviada_em: string;
}
/** Os números do Davi ficam de fora: o principal já avisa pelo Atlas e o pessoal ele pediu para não avisar (20/10). */
export const CONTAS_SEM_AVISO = ["principal", "pessoal"];
const ATRASO_MAXIMO_MS = 10 * 60_000;
const ROTULO: Record<string, string> = { audio: "🎤 Áudio", imagem: "📷 Foto", video: "🎥 Vídeo", documento: "📄 Documento", figurinha: "Figurinha" };

/** Só o que a outra pessoa mandou, no particular, depois que o Hub abriu e há pouco tempo (reprocessamento antigo não toca). */
export function deveAvisar(m: MensagemParaAviso, abertoEm: number, agora: number): boolean {
  if (!m?.id || !m.chat_id || m.de_mim || m.eh_grupo || !m.conta || CONTAS_SEM_AVISO.includes(m.conta)) return false;
  if (m.chat_id.endsWith("@broadcast") || m.chat_id.endsWith("@newsletter")) return false;   // Status e canais
  const quando = Date.parse(m.enviada_em);
  return quando >= abertoEm - 60_000 && agora - quando <= ATRASO_MAXIMO_MS;
}

export function textoDoAviso(m: MensagemParaAviso): { quem: string; corpo: string } {
  const corpo = (m.texto ?? "").replace(/\s+/g, " ").trim();
  return { quem: m.chat_nome || `+${m.chat_id.split("@")[0]}`, corpo: (corpo || ROTULO[m.tipo] || "Mensagem nova").slice(0, 140) };
}
