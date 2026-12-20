import { useEffect, useState } from "react";
import { LandpageRender } from "@/components/landpage/LandpageRender";
import type { ConfigLandpage } from "@/lib/landpage/landpage";

// /landpage-previa — só serve de janela (iframe) para a prévia do editor de land pages: recebe o rascunho por postMessage e o desenha
// com a largura real da janela, então as regras de celular/computador valem igual ao /p/<slug>. Não lê nada do banco.
export default function LandpagePrevia() {
  const [msg, setMsg] = useState<{ config: ConfigLandpage; mostrarTudo: boolean } | null>(null);
  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.tipo !== "lp-previa" || !e.data.config) return;
      setMsg({ config: e.data.config as ConfigLandpage, mostrarTudo: !!e.data.mostrarTudo });
    };
    window.addEventListener("message", ouvir);
    window.parent?.postMessage({ tipo: "lp-previa-pronta" }, window.location.origin);
    return () => window.removeEventListener("message", ouvir);
  }, []);
  if (!msg) return null;
  return <LandpageRender config={msg.config} mostrarTudo={msg.mostrarTudo} />;
}
