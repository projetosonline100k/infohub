// Chamar um contato pelo número do projeto, dentro do Hub (30/11/2026): quem recebe o pedido é AbrirConversaDoContato.
export const EVENTO_CHAMAR_CONTATO = "hub:chamar-contato-whatsapp";
/** Quem cobre a tela (diálogo, tela cheia) fecha ao ouvir isto, para a guia do WhatsApp aparecer. */
export const EVENTO_SAIR_DA_FRENTE = "hub:sair-da-frente";
/** A guia de conversas já aberta troca para a conversa pedida. */
export const EVENTO_SELECIONAR_CONVERSA = "hub:selecionar-conversa-whatsapp";
export interface PedidoDeContato { clienteId: string; telefone: string; nome?: string | null }

export const chamarContato = (p: PedidoDeContato) => window.dispatchEvent(new CustomEvent<PedidoDeContato>(EVENTO_CHAMAR_CONTATO, { detail: p }));
/** O projeto tem número só dele? Os do Davi (principal e pessoal) seguem abrindo o WhatsApp do aparelho. */
export const temNumeroProprio = (conta: string | null | undefined) => !!conta && conta !== "principal" && conta !== "pessoal";
export const caminhoDoWhatsapp = (clienteId: string) => `/clientes/${clienteId}?secao=conteudo:whatsapp`;
