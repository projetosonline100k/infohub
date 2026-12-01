// Roteiro enviado ao Core Clone dentro da grade de vídeos do Danilo (30/11, Davi: "aparecer como os blocos ali embaixo, não precisa
// ter em dois lugares"). Sem React: testável.
export interface RoteiroClone { id: string; titulo: string; status: string; mensagem: string | null; criado_em: string; lote_id: string; video_url: string | null
  enviado_em?: string | null; baixado_em?: string | null; atualizado_em?: string | null; arquivo?: string | null; palavras?: number }

/** Em qual número do topo o roteiro conta: esperando (ou parado com erro) é "fila"; sendo gerado ou baixado é "edicao". */
export const grupoDoRoteiro = (status: string): "fila" | "edicao" => (["enviando", "gerando", "conferir", "baixando"].includes(status) ? "edicao" : "fila");

/** Os que viram bloco na grade. Quando o Danilo já abriu a edição do bruto (o título leva "clone-<8 primeiros do id>"), o bloco dela
 *  substitui o do roteiro, para o mesmo vídeo não aparecer duas vezes. */
export function roteirosNaGrade<T extends Pick<RoteiroClone, "id" | "status">>(linhas: T[], titulosDasEdicoes: string[]): T[] {
  const titulos = titulosDasEdicoes.map((t) => t.toLowerCase());
  return linhas.filter((l) => l.status !== "cancelado" && !(l.status === "baixado" && titulos.some((t) => t.includes(`clone-${l.id.slice(0, 8).toLowerCase()}`))));
}
