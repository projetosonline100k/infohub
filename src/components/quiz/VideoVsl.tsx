import { useEffect, useRef, useState } from "react";
import { VolumeX } from "lucide-react";

/** Vídeo no estilo do vturb: começa mudo e em loop assim que aparece, com o aviso "Clique para ouvir";
 * ao clicar recomeça do zero com som, sem pausar nem avançar, e vai até o fim. */
export function VideoVsl({ url, poster, grande, cor = "rgba(224,98,63,.85)" }: { url: string; poster?: string; grande?: boolean; /** Cor do aviso "Clique para ouvir". */ cor?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ouvindo, setOuvindo] = useState(false);
  const [progresso, setProgresso] = useState(0);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !ouvindo) void v.play().catch(() => {}); }, { threshold: 0.4 });
    io.observe(v);
    return () => io.disconnect();
  }, [ouvindo]);
  const ouvir = () => {
    const v = ref.current;
    if (!v) return;
    v.loop = false;
    v.muted = false;
    v.currentTime = 0;
    setOuvindo(true);
    void v.play().catch(() => {});
  };
  return (
    <div className={"relative mx-auto aspect-[9/16] w-full select-none overflow-hidden rounded-2xl bg-black " + (grande ? "max-h-[64dvh] max-w-[380px]" : "max-h-[70dvh] max-w-[280px]")} onContextMenu={(e) => e.preventDefault()}>
      <video
        ref={ref}
        src={url}
        poster={poster}
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        controlsList="nodownload noplaybackrate noremoteplayback"
        onTimeUpdate={(e) => ouvindo && setProgresso(e.currentTarget.currentTime / (e.currentTarget.duration || 1))}
        className="pointer-events-none h-full w-full object-cover"
      />
      {!ouvindo && (
        <button type="button" onClick={ouvir} className="absolute inset-0 flex items-center justify-center p-4">
          <span className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-white/90 px-3 py-5 text-white" style={{ background: cor }}>
            <span className="text-base font-extrabold leading-tight">Seu vídeo já começou</span>
            <VolumeX className="h-14 w-14" strokeWidth={2.2} />
            <span className="text-base font-extrabold leading-tight">Clique para ouvir</span>
          </span>
        </button>
      )}
      {ouvindo && <div className="absolute inset-x-0 bottom-0 h-1 bg-white/25"><div className="h-full bg-white" style={{ width: `${progresso * 100}%` }} /></div>}
    </div>
  );
}
