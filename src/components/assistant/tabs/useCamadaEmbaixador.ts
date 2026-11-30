// A "camada" dos embaixadores na tela de WhatsApp do dono (30/11/2026): quais conversas são de quem.
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { foneBr } from "@/lib/whatsapp/ficha";

const db = supabase as unknown as SupabaseClient;

export function useCamadaEmbaixador(conta: string): (chatId: string) => string | null {
  const [mapa, setMapa] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    setMapa(new Map());
    if (conta === "principal" || conta === "pessoal") return;
    let vivo = true;
    const carregar = () => void db.rpc("whatsapp_contatos_de_embaixador", { p_conta: conta }).then(({ data }) => {
      if (vivo && data) setMapa(new Map((data as { chave: string; embaixador: string }[]).map((l) => [l.chave, l.embaixador])));
    });
    carregar();
    const t = setInterval(carregar, 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, [conta]);
  return useCallback((chatId: string) => (chatId.endsWith("@c.us") ? mapa.get(foneBr(chatId.split("@")[0]) ?? "") ?? null : null), [mapa]);
}
