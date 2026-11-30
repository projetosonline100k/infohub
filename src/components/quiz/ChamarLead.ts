import { createContext } from "react";
import { abrirLinkExterno } from "@/lib/abrirLink";

/** O WhatsApp do aparelho (de quem está usando): vale para projeto sem número próprio. */
export const abrirNoAparelho = (telefone: string) => {
  const zap = telefone.replace(/\D/g, "");
  void abrirLinkExterno(`https://wa.me/${zap.length <= 11 ? `55${zap}` : zap}`);
};
/** O que o telefone de um lead faz ao ser clicado. O painel do quiz troca quando o projeto tem número só dele. */
export const ChamarLead = createContext<(telefone: string, nome?: string | null) => void>(abrirNoAparelho);
