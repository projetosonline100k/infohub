import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { paginar } from "@/lib/quiz/paginar";
import { retencao, type LinhaPasso } from "@/lib/operacao/retencao";

const db = supabase as unknown as SupabaseClient;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const pc = (n: number, de: number) => (de > 0 ? `${Math.round((n / de) * 100)}%` : "—");
const L = 800, A = 220;

/** Gráfico de retenção da VSL do upsell (aba Funil), no estilo da VTurb. */
export function RetencaoVideo({ clienteId, de, ate }: { clienteId: string; de: string; ate: string }) {
  const [linhas, setLinhas] = useState<LinhaPasso[] | null>(null);
  const [erro, setErro] = useState(false);
  const [ponto, setPonto] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    setLinhas(null); setErro(false);
    paginar<LinhaPasso>((a, b) => db.from("funil_eventos").select("sessao, passo").eq("cliente_id", clienteId).like("passo", "livros%")
      .gte("criado_em", `${de}T00:00:00-03:00`).lte("criado_em", `${ate}T23:59:59-03:00`).order("id").range(a, b))
      .then((r: any) => { if (!vivo) return; if (r.error) setErro(true); else setLinhas(r.data ?? []); })
      .catch(() => vivo && setErro(true));
    return () => { vivo = false; };
  }, [clienteId, de, ate]);
  const r = useMemo(() => retencao(linhas ?? []), [linhas]);

  const fim = r.curva.length ? r.curva[r.curva.length - 1].s : 0;
  const x = (s: number) => (fim > 0 ? (s / fim) * L : 0), y = (p: number) => A - p * A;
  const traco = r.curva.map((p, i) => `${i ? "L" : "M"}${x(p.s).toFixed(1)} ${y(p.pct).toFixed(1)}`).join(" ");
  const sel = ponto != null ? r.curva[ponto] : null;
  const numeros: [string, string, string][] = [
    ["Abriram a página", String(r.abriram), ""], ["Ligaram o som", String(r.ligaramSom), pc(r.ligaramSom, r.abriram)],
    ["Chegaram na oferta", String(r.viramOferta), pc(r.viramOferta, r.ligaramSom)], ["Clicaram no Quero", String(r.sim), pc(r.sim, r.viramOferta)], ["Não quero", String(r.nao), pc(r.nao, r.viramOferta)],
  ];

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h3 className="text-sm font-bold">Retenção do vídeo do upsell</h3>
      {erro ? <p className="text-sm text-destructive">Não consegui ler os dados do vídeo.</p>
        : linhas === null ? <p className="text-sm text-muted-foreground">Carregando…</p>
        : !r.abriram ? <p className="text-sm text-muted-foreground">Ninguém passou pela página com vídeo neste período.</p>
        : <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {numeros.map(([rot, v, p]) => (
              <div key={rot} className="rounded-lg border border-border px-3 py-2"><p className="text-xs text-muted-foreground">{rot}</p><p className="text-lg font-bold tabular-nums">{v} {p && <span className="text-xs font-medium text-muted-foreground">{p}</span>}</p></div>))}
          </div>
          {r.curva.length < 2 ? <p className="text-sm text-muted-foreground">Ainda não há tempo assistido suficiente para desenhar a curva.</p> : (
            <div>
              <p className="min-h-5 text-xs tabular-nums text-muted-foreground">{sel ? <><b className="text-foreground">{mmss(sel.s)}</b> · {Math.round(sel.pct * 100)}% assistindo ({sel.pessoas} pessoa{sel.pessoas === 1 ? "" : "s"})</> : "Passe o mouse no gráfico para ver cada ponto. 100% = quem ligou o som."}</p>
              <div className="relative">
                <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" className="h-56 w-full touch-none text-primary" role="img" aria-label="Curva de retenção do vídeo"
                  onPointerLeave={() => setPonto(null)}
                  onPointerMove={(e) => { const c = e.currentTarget.getBoundingClientRect(); setPonto(Math.max(0, Math.min(r.curva.length - 1, Math.round(((e.clientX - c.left) / c.width) * (r.curva.length - 1))))); }}>
                  {[0.25, 0.5, 0.75, 1].map((p) => <line key={p} x1="0" x2={L} y1={y(p)} y2={y(p)} stroke="currentColor" strokeOpacity="0.12" vectorEffect="non-scaling-stroke" />)}
                  <path d={`${traco} L${L} ${A} L0 ${A} Z`} fill="currentColor" fillOpacity="0.14" />
                  <path d={traco} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  {r.oferta != null && r.oferta <= fim && <line x1={x(r.oferta)} x2={x(r.oferta)} y1="0" y2={A} stroke="#f59e0b" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
                  {sel && <line x1={x(sel.s)} x2={x(sel.s)} y1="0" y2={A} stroke="currentColor" vectorEffect="non-scaling-stroke" />}
                </svg>
              </div>
              <div className="flex justify-between text-xs tabular-nums text-muted-foreground"><span>0:00</span>{r.oferta != null && r.oferta <= fim && <span className="text-amber-500">tracejado: botões em {mmss(r.oferta)}</span>}<span>{mmss(fim)}</span></div>
            </div>)}
        </>}
    </section>
  );
}
