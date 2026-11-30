import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceTabs } from "@/components/workspace/WorkspaceTabs";
import { EVENTO_CHAMAR_CONTATO, EVENTO_SAIR_DA_FRENTE, EVENTO_SELECIONAR_CONVERSA, caminhoDoWhatsapp, type PedidoDeContato } from "@/lib/whatsapp/chamar";

// Clicou no telefone de um lead (30/11/2026, Davi: "caso não tenha uma guia com o WhatsApp, preciso que abra o WhatsApp do
// número da Mariah"): usa a guia WhatsApp do projeto (ou abre uma) já na conversa daquela pessoa.
interface Alvo { conta: string; chat_id: string; chat_nome: string | null; nova: boolean }

export function AbrirConversaDoContato() {
  const { openTab } = useWorkspaceTabs();
  const navigate = useNavigate();
  useEffect(() => {
    const abrir = async (e: Event) => {
      const { clienteId, telefone, nome } = (e as CustomEvent<PedidoDeContato>).detail;
      const db = supabase as unknown as SupabaseClient;
      const [{ data, error }, { data: c }] = await Promise.all([
        db.rpc("whatsapp_web_abrir", { p_cliente: clienteId, p_telefone: telefone }),
        db.from("clientes").select("nome_especialista").eq("id", clienteId).maybeSingle(),
      ]);
      const alvo = (data as Alvo[] | null)?.[0];
      if (error || !alvo) { toast.error(error ? "Não consegui abrir a conversa. Confira a internet." : "Esse telefone não está completo ou não é de um lead deste projeto."); return; }
      const conversa = { chat_id: alvo.chat_id, chat_nome: alvo.chat_nome ?? nome ?? null, eh_grupo: false, ultima_em: new Date().toISOString(), ultima_de_mim: false,
        ultima_tipo: "texto", ultima_texto: null, ultima_autor: null, total: alvo.nova ? 0 : 1 };
      try { localStorage.setItem(`jarvis:whatsapp-conversa-aberta:${alvo.conta}`, JSON.stringify(conversa)); } catch { /* sem storage */ }
      window.dispatchEvent(new CustomEvent(EVENTO_SAIR_DA_FRENTE));
      const caminho = caminhoDoWhatsapp(clienteId);
      openTab(caminho, `${(c as { nome_especialista?: string } | null)?.nome_especialista ?? "Projeto"} · WhatsApp`);
      navigate(caminho);
      // a guia que já estava aberta não relê o que foi guardado: recebe o aviso
      window.dispatchEvent(new CustomEvent(EVENTO_SELECIONAR_CONVERSA, { detail: { conta: alvo.conta, conversa } }));
    };
    const ouvir = (e: Event) => void abrir(e);
    window.addEventListener(EVENTO_CHAMAR_CONTATO, ouvir);
    return () => window.removeEventListener(EVENTO_CHAMAR_CONTATO, ouvir);
  }, [openTab, navigate]);
  return null;
}
