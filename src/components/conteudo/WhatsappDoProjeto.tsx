import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ConfigNumeroWhatsapp } from "./ConfigNumeroWhatsapp";
import { AssistantWhatsappTab } from "@/components/assistant/tabs/AssistantWhatsappTab";

// Guia "WhatsApp" do projeto (20/10, Davi): o número daquele projeto (clientes.whatsapp_conta;
// sem número próprio, o principal da Core/CS), igual ao que abre pela Shirley ou ⌘⌥W.
export function WhatsappDoProjeto({ clienteId }: { clienteId: string }) {
  const [conta, setConta] = useState<string | null>(null);
  const [config, setConfig] = useState(false);
  useEffect(() => {
    void (supabase as unknown as SupabaseClient).from("clientes").select("whatsapp_conta").eq("id", clienteId).maybeSingle()
      .then(({ data }) => setConta((data as { whatsapp_conta?: string | null } | null)?.whatsapp_conta || "principal"));
  }, [clienteId]);
  // Vai até o pé da janela (26/10, Davi: "tire essa parte de baixo, está ocupando espaço"): a altura é o que
  // sobra abaixo do topo da caixa, em vez de um valor fixo que deixava uma faixa vazia embaixo.
  const caixa = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState<number | null>(null);
  useLayoutEffect(() => {
    const medir = () => {
      const el = caixa.current;
      // Guia escondida (outra aba aberta) mede errado: espera ela aparecer.
      if (el && el.offsetParent) setAltura(Math.max(480, window.innerHeight - el.getBoundingClientRect().top - 12));
    };
    medir();
    window.addEventListener("resize", medir);
    const visivel = new IntersectionObserver(medir);
    if (caixa.current) visivel.observe(caixa.current);
    return () => { window.removeEventListener("resize", medir); visivel.disconnect(); };
  }, [conta]);
  if (!conta) return null;
  return (
    <div ref={caixa} style={altura ? { height: altura } : undefined}
      className="flex h-[calc(100vh-170px)] min-h-[480px] flex-col overflow-hidden rounded-xl border bg-card pt-2">
      <div className="flex justify-end px-3 pb-1">
        <button type="button" onClick={() => setConfig(true)} className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground">
          <Settings className="h-3.5 w-3.5" />Configurações do número
        </button>
      </div>
      <div className="min-h-0 flex-1"><AssistantWhatsappTab key={conta} conta={conta} tela /></div>
      {config && <ConfigNumeroWhatsapp aberto conta={conta} clienteId={clienteId} onFechar={() => setConfig(false)} />}
    </div>
  );
}
