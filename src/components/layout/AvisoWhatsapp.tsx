import { useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/auth/AuthProvider";
import { carregarToqueDoWhatsapp, destravarSom, playMensagemWhatsappSound } from "@/lib/assistant/sound";
import { mostrarAviso, onAvisoClicado } from "@/lib/desktop/notificacao";
import { CONTAS_SEM_AVISO, deveAvisar, textoDoAviso, type MensagemParaAviso } from "@/lib/whatsapp/aviso";
import { isDesktop } from "@/lib/platform";
import { CartaoAvisoWhatsapp } from "@/components/layout/CartaoAvisoWhatsapp";

// Aviso de mensagem nova no WhatsApp dos projetos (30/11/2026, Davi: "preciso receber uma notificação de mensagem quando eu
// receber"). Em qualquer tela do Hub: som, cartão e a notificação do computador. Clicar abre a conversa (AtalhoWhatsapp).
const db = supabase as unknown as SupabaseClient;
const CAMPOS = "id, conta, chat_id, chat_nome, eh_grupo, de_mim, tipo, texto, enviada_em";
export const EVENTO_ABRIR_CONVERSA = "hub:abrir-conversa-whatsapp";
export interface PedidoDeConversa { conta: string; clienteId?: string }

export function AvisoWhatsapp() {
  const { user } = useAuth();
  const meuId = user?.id;
  useEffect(() => {
    if (!meuId) return;
    let vivo = true;
    const abertoEm = Date.now();
    const vistas = new Set<string>();
    const porAviso = new Map<string, MensagemParaAviso>();

    const abrir = async (m: MensagemParaAviso) => {
      const conta = m.conta as string;
      try {   // a guia de conversas abre direto na que está guardada aqui
        localStorage.setItem(`jarvis:whatsapp-conversa-aberta:${conta}`, JSON.stringify({ chat_id: m.chat_id, chat_nome: m.chat_nome, eh_grupo: false,
          ultima_em: m.enviada_em, ultima_de_mim: false, ultima_tipo: m.tipo, ultima_texto: m.texto, ultima_autor: null, total: 1 }));
      } catch { /* sem storage: abre na lista */ }
      const { data } = await db.from("clientes").select("id").eq("whatsapp_conta", conta).limit(1);
      window.dispatchEvent(new CustomEvent<PedidoDeConversa>(EVENTO_ABRIR_CONVERSA, { detail: { conta, clienteId: (data as { id: string }[] | null)?.[0]?.id } }));
    };

    const avisar = (novas: MensagemParaAviso[]) => {
      const valem = novas.filter((m) => !vistas.has(m.id) && deveAvisar(m, abertoEm, Date.now()));
      if (!vivo || !valem.length) return;
      for (const m of valem) vistas.add(m.id);
      const tocou = playMensagemWhatsappSound();
      // várias da mesma pessoa de uma vez viram um aviso só, com a última
      const porConversa = new Map(valem.sort((a, b) => a.enviada_em.localeCompare(b.enviada_em)).map((m) => [`${m.conta}|${m.chat_id}`, m]));
      for (const [chave, m] of porConversa) {
        const { quem, corpo } = textoDoAviso(m);
        // No alto, como notificação: embaixo o cartão cobria as mensagens e o campo de digitar (01/12/2026, Davi).
        toast.custom((id) => (
          <CartaoAvisoWhatsapp quem={quem} corpo={corpo} aoFechar={() => toast.dismiss(id)} aoAbrir={() => { toast.dismiss(id); void abrir(m); }} />
        ), { id: `wa-${chave}`, position: "top-right", duration: 8_000, classNames: { toast: "!border-0 !bg-transparent !p-0 !shadow-none" } });
        if (isDesktop()) {
          porAviso.set(`wa-hub-${m.id}`, m);
          void mostrarAviso({ id: `wa-hub-${m.id}`, titulo: "WhatsApp", quem, corpo, tipo: "whatsapp" });
        } else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {   // o mesmo `tag` substitui o aviso anterior da conversa, inclusive se houver duas abas
            // com o nosso toque no ar, a notificação vai muda: senão sai junto o som padrão do computador, igual ao dos outros avisos
            const n = new Notification(`WhatsApp: ${quem}`, { body: corpo, tag: chave, icon: "/favicon.ico", silent: tocou });
            n.onclick = () => { window.focus(); n.close(); void abrir(m); };
          } catch { /* navegador sem esse tipo de notificação (celular) */ }
        }
      }
    };

    // O navegador só toca som e pede permissão depois de um clique na página.
    const destravar = () => { destravarSom(); void carregarToqueDoWhatsapp(); };
    void carregarToqueDoWhatsapp();
    window.addEventListener("pointerdown", destravar, { once: true });
    window.addEventListener("keydown", destravar, { once: true });

    let desligarClique = () => {};
    void onAvisoClicado((id) => { const m = porAviso.get(id); if (m) void abrir(m); }).then((f) => { if (vivo) desligarClique = f; else f(); });

    const canal = supabase.channel(`aviso-whatsapp-hub-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "whatsapp_mensagens", filter: `user_id=eq.${meuId}` }, (ev) => avisar([ev.new as MensagemParaAviso]))
      .subscribe();
    // reserva, caso o ao vivo caia
    const conferir = async () => {
      const { data } = await db.from("whatsapp_mensagens").select(CAMPOS).eq("user_id", meuId).eq("de_mim", false).eq("eh_grupo", false)
        .not("conta", "in", `(${CONTAS_SEM_AVISO.join(",")})`).gte("enviada_em", new Date(Math.max(abertoEm - 60_000, Date.now() - 5 * 60_000)).toISOString())
        .order("enviada_em", { ascending: false }).limit(20);
      avisar((data ?? []) as MensagemParaAviso[]);
    };
    const t = window.setInterval(() => void conferir(), 15_000);

    // Quem tem número de projeto e ainda não decidiu sobre as notificações do navegador ganha o botão de ativar.
    if (!isDesktop() && typeof Notification !== "undefined" && Notification.permission === "default") {
      void db.from("clientes").select("id").eq("user_id", meuId).not("whatsapp_conta", "is", null).not("whatsapp_conta", "in", `(${CONTAS_SEM_AVISO.join(",")})`).limit(1)
        .then(({ data }) => {
          if (!vivo || !data?.length) return;
          toast.info("Quer ser avisado no computador quando chegar WhatsApp?", { id: "wa-permissao", position: "top-right", duration: Infinity,
            action: { label: "Ativar avisos", onClick: () => void Notification.requestPermission().then((r) => {
              if (r === "granted") { playMensagemWhatsappSound(); toast.success("Avisos ativados"); } else toast.error("O navegador não liberou os avisos");
            }) },
            cancel: { label: "Agora não", onClick: () => {} } });
        });
    }

    return () => {
      vivo = false; window.clearInterval(t); desligarClique(); void supabase.removeChannel(canal);
      window.removeEventListener("pointerdown", destravar); window.removeEventListener("keydown", destravar);
    };
  }, [meuId]);
  return null;
}
