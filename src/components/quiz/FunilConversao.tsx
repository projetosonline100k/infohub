import type { Eye } from "lucide-react";
import { porcento } from "@/lib/quiz/painel";
import { cn } from "@/lib/utils";

export interface EtapaDesenho { rotulo: string; n: number; Icone: typeof Eye; /** Quantos pararam nesta etapa. */ saiu?: number; saiuPct?: number; /** O maior furo: destacado em vermelho. */ furo?: boolean }

// Funil na horizontal, como o do UTMify: a faixa afina de uma etapa para a outra, azul → roxo.
// Com muitas etapas (o quiz inteiro, 29/11) cada uma mantém uma largura legível e o funil rola para o lado.
const COL = 104;
export function Funil({ etapas }: { etapas: EtapaDesenho[] }) {
  const topo = Math.max(1, etapas[0]?.n ?? 1);
  const W = Math.max(560, etapas.length * COL), H = 150, col = W / etapas.length;
  const alt = etapas.map((e) => Math.max(e.n ? 6 : 2, Math.min(1, e.n / topo) * (H - 20)));
  const pontos = etapas.map((_, i) => ({ x: i * col + col / 2, h: alt[i] }));
  const cima = [`M 0 ${H / 2 - alt[0] / 2}`, ...pontos.map((p, i) => { const prev = i ? pontos[i - 1] : { x: 0, h: alt[0] }; const mx = (prev.x + p.x) / 2; return `C ${mx} ${H / 2 - prev.h / 2} ${mx} ${H / 2 - p.h / 2} ${p.x} ${H / 2 - p.h / 2}`; }), `L ${W} ${H / 2 - alt[alt.length - 1] / 2}`];
  const baixo = [`L ${W} ${H / 2 + alt[alt.length - 1] / 2}`, ...[...pontos].reverse().map((p, k, arr) => { const next = k < arr.length - 1 ? arr[k + 1] : { x: 0, h: alt[0] }; const mx = (p.x + next.x) / 2; return `C ${mx} ${H / 2 + p.h / 2} ${mx} ${H / 2 + next.h / 2} ${next.x} ${H / 2 + next.h / 2}`; }), "Z"];
  const colunas = { gridTemplateColumns: `repeat(${etapas.length}, minmax(0, 1fr))` };
  const temSaida = etapas.some((e) => e.saiu !== undefined);
  return (
    <div className="mt-2 overflow-x-auto pb-2 [color-scheme:dark] [scrollbar-width:thin]">
      <div style={W > 560 ? { minWidth: W } : undefined}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
          <defs><linearGradient id="funil-grad" x1="0" x2="1"><stop offset="0%" stopColor="#1d4ed8" /><stop offset="60%" stopColor="#6d28d9" /><stop offset="100%" stopColor="#db2777" /></linearGradient></defs>
          {etapas.map((e, i) => e.furo ? <rect key={i} x={i * col} y="0" width={col} height={H} fill="rgba(244,63,94,0.22)" /> : null)}
          <path d={`${cima.join(" ")} ${baixo.join(" ")}`} fill="url(#funil-grad)" opacity="0.9" />
          {pontos.slice(1).map((p, i) => <line key={i} x1={i * col + col} x2={i * col + col} y1="0" y2={H} stroke="rgba(255,255,255,0.12)" />)}
          {pontos.map((p, i) => <text key={i} x={p.x} y={H / 2 + 4} textAnchor="middle" className="fill-white" fontSize="13" fontWeight="700" style={{ paintOrder: "stroke", stroke: "rgba(6,10,18,0.65)", strokeWidth: 3 }}>{porcento(etapas[i].n, topo)}%</text>)}
        </svg>
        <div className="mt-1 grid" style={colunas}>
          {etapas.map((e, i) => (
            <div key={i} className={cn("flex min-w-0 flex-col items-center rounded-lg px-1 py-1 text-center", e.furo && "bg-rose-500/15")} title={`${e.rotulo}: ${e.n} (${porcento(e.n, topo)}% do começo)`}>
              <p className={cn("line-clamp-3 min-h-[42px] break-words text-[11px] leading-[14px]", e.furo ? "text-rose-200" : "text-white/55")}><e.Icone className="mr-1 inline h-3 w-3 align-[-2px]" />{e.rotulo}</p>
              <p className="text-base font-bold tabular-nums text-white">{e.n}</p>
              {temSaida && (
                <p className={cn("text-[11px] leading-[14px] tabular-nums", e.furo ? "font-semibold text-rose-300" : e.saiu ? "text-rose-300/75" : "text-white/25")}>
                  {e.saiu ? <>saíram {e.saiuPct}%<br />(−{e.saiu})</> : "—"}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
