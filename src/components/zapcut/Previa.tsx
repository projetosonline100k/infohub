import { useQuery } from "@tanstack/react-query";
import { User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { EXEMPLOS, type Formato } from "./api";

const CORES: Record<string, string> = { amarelo: "#FFD700", branco: "#FFFFFF", verde: "#5CF266", azul: "#4DC8FF", rosa: "#FF69B4" };
const FILTROS: Record<string, string> = { viva: "saturate(1.4) contrast(1.05)", quente: "sepia(0.25) saturate(1.2)", fria: "hue-rotate(15deg) saturate(1.05)", pb: "grayscale(1) contrast(1.1)" };
const CONTORNO = "-1.5px -1.5px 0 #101010, 1.5px -1.5px 0 #101010, -1.5px 1.5px 0 #101010, 1.5px 1.5px 0 #101010, 0 3px 6px rgba(0,0,0,.6)";

/** Sem vídeo de exemplo, um desenho de como a legenda do formato fica. */
function Simulada({ formato: f }: { formato: Formato }) {
  const p = f.preferencias;
  const escolhida = CORES[p.legenda_cor];
  const forte = escolhida ?? CORES.amarelo;
  const escala = p.legenda_tamanho === "grande" ? 1.22 : p.legenda_tamanho === "pequena" ? 0.8 : 1;
  const topo = p.legenda_posicao === "meio" ? "52%" : p.legenda_posicao === "baixo" ? "78%" : "68%";
  return (
    <div className="relative h-full w-full overflow-hidden" role="img" aria-label={`Prévia simulada do formato ${f.nome}`}>
      <div className="absolute inset-0 bg-gradient-to-b from-[#5a3a28] via-[#2b1d22] to-[#0d0b12]" style={{ filter: FILTROS[p.cor] }}>
        <User className="absolute -bottom-4 left-1/2 h-4/5 w-4/5 -translate-x-1/2 text-white/15" strokeWidth={0.8} />
      </div>
      {f.estilo === "cortes" ? (
        <>{[33, 66].map((y) => <span key={y} className="absolute -inset-x-2 h-0.5 -rotate-6 bg-violet-400 shadow-[0_0_10px_#a78bfa]" style={{ top: `${y}%` }} />)}</>
      ) : (
        <div className="absolute inset-x-3 -translate-y-1/2 text-center font-bold leading-tight" style={{ top: topo }}>
          {f.estilo === "destaque" && <p style={{ color: escolhida ?? CORES.amarelo, fontSize: 19 * escala, textShadow: CONTORNO }}>isso muda o seu foco</p>}
          {f.estilo === "limpo" && <p><span className="rounded bg-black/55 box-decoration-clone px-1.5 py-0.5" style={{ color: escolhida ?? "#fff", fontSize: 13 * escala }}>Uma ideia simples, mas poderosa.</span></p>}
          {f.estilo === "impacto" && <p className="uppercase" style={{ color: "#fff", fontSize: 27 * escala, textShadow: CONTORNO }}>3 <span style={{ color: forte }}>hábitos</span></p>}
        </div>
      )}
      <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white/80">simulação</span>
    </div>
  );
}

export default function Previa({ formato, className }: { formato: Formato; className?: string }) {
  const url = useQuery({
    queryKey: ["zapcut-exemplo", formato.exemplo], enabled: !!formato.exemplo, staleTime: 50 * 60000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(EXEMPLOS).createSignedUrl(formato.exemplo!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  return (
    <div className={cn("aspect-[9/16] w-full overflow-hidden bg-black", className)}>
      {formato.exemplo && url.data
        ? <video src={url.data} controls playsInline preload="metadata" className="h-full w-full object-cover" aria-label={`Exemplo do formato ${formato.nome}`} />
        : <Simulada formato={formato} />}
    </div>
  );
}
