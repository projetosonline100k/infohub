import { useCallback, useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Mic, Video } from "lucide-react";
import { midiaPelaWeb } from "@/lib/whatsapp/web";
import { cn } from "@/lib/utils";
import { AudioMensagem } from "./AudioMensagem";

// Foto, figurinha, vídeo e áudio no navegador (03/12/2026, Davi: "preciso conseguir ver imagens"). O arquivo vem do
// servidor por link temporário. Foto que o WhatsApp já baixou aparece sozinha quando chega na tela; o resto, no clique.

const ROTULO: Record<string, string> = { imagem: "Foto", figurinha: "Figurinha", video: "Vídeo", audio: "Áudio" };

export function MidiaWeb({ id, tipo, guardada, deMim, onAmpliar }: { id: string; tipo: string; guardada: boolean; deMim: boolean; onAmpliar: (url: string) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [estado, setEstado] = useState<"parado" | "baixando" | "erro">("parado");
  const [erro, setErro] = useState("");
  const botao = useRef<HTMLButtonElement>(null);
  const ehFoto = tipo === "imagem" || tipo === "figurinha";

  const buscar = useCallback(async () => {
    setEstado("baixando");
    try {
      setUrl(await midiaPelaWeb(id));
    } catch (e) {
      setErro(typeof e === "string" ? e : "Não consegui buscar o arquivo");
      setEstado("erro");
    }
  }, [id]);

  useEffect(() => {
    const el = botao.current;
    if (!ehFoto || !guardada || url || !el) return;
    const olho = new IntersectionObserver((vistos) => {
      if (vistos.some((v) => v.isIntersecting)) { olho.disconnect(); void buscar(); }
    });
    olho.observe(el);
    return () => olho.disconnect();
  }, [ehFoto, guardada, url, buscar]);

  if (url && ehFoto) return (
    <button type="button" onClick={() => onAmpliar(url)} className="block overflow-hidden rounded-md" aria-label="Ver foto">
      <img src={url} alt="" className={cn("object-cover", tipo === "figurinha" ? "h-24 w-24" : "max-h-64 w-56 max-w-full")} />
    </button>
  );
  if (url && tipo === "video") return <video controls autoPlay src={url} className="max-h-64 w-56 max-w-full rounded-md bg-black" />;
  if (url) return <AudioMensagem url={url} deMim={deMim} />;

  const Icone = tipo === "video" ? Video : tipo === "audio" ? Mic : ImageIcon;
  return (
    <button ref={botao} type="button" onClick={() => void buscar()} disabled={estado === "baixando"}
      className="flex w-56 max-w-full items-center gap-2 rounded-md bg-black/5 px-2 py-2 text-left hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10">
      <Icone className="h-6 w-6 shrink-0 text-sky-500" />
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-medium">{ROTULO[tipo] ?? "Arquivo"}</span>
        <span className="block text-[10.5px] opacity-70">
          {estado === "baixando" ? "baixando…" : estado === "erro" ? `${erro} · tentar de novo` : tipo === "audio" ? "clique para ouvir" : "clique para ver"}
        </span>
      </span>
      {estado === "baixando" && <Loader2 className="h-4 w-4 animate-spin" />}
    </button>
  );
}
