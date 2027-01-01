import { useMemo } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { familiasDeCopias } from "@/lib/trafego/copias";
import type { LinhaTrafego } from "@/lib/trafego/atribuicao";
import { brl, painel } from "./formato";

interface Conjunto { ref: string; nome: string; conta: string }

/** Mapa de cópias (olho na linha da campanha): o criativo original à esquerda e as duplicações saindo dele, com gasto, lucro e vendas do período escolhido. */
export function MapaCopias({ conjuntos, anuncios, linhas, miniaturas, moeda, statusDe, mudarStatus, comSozinhos }: {
  conjuntos: Conjunto[]; anuncios: { ref: string; conjunto_ref: string }[]; linhas: LinhaTrafego[]; miniaturas: Record<string, string | null>; moeda: string;
  statusDe: (l: LinhaTrafego) => string | null | undefined; mudarStatus: (l: LinhaTrafego, ligar: boolean) => void;
  /** Aba Conjuntos: mostra também quem não foi duplicado, embaixo das famílias. */
  comSozinhos?: boolean;
}) {
  const familias = useMemo(() => familiasDeCopias(conjuntos), [conjuntos]);
  const porRef = useMemo(() => new Map(linhas.filter((l) => l.nivel === "conjunto").map((l) => [l.ref, l])), [linhas]);
  const imagem = (ref: string) => anuncios.filter((a) => a.conjunto_ref === ref).map((a) => miniaturas[a.ref]).find(Boolean) ?? null;
  // Só entra o que gastou ou vendeu no período, ou está ligado: família antiga e parada não polui a tela.
  const vivo = (ref: string) => { const l = porRef.get(ref); return !!l && (l.gasto > 0 || l.vendas > 0 || statusDe(l) === "ACTIVE"); };
  const visiveis = familias.filter((f) => [f.original, ...f.copias].some((c) => c && vivo(c.ref)));

  const emFamilia = new Set(familias.flatMap((f) => [f.original, ...f.copias]).map((c) => c?.ref));
  const sozinhos = comSozinhos ? conjuntos.filter((c) => !emFamilia.has(c.ref) && vivo(c.ref)) : [];

  if (!visiveis.length && !sozinhos.length) return <section className={`${painel} p-6 text-center text-sm text-white/60`}>Nenhum conjunto duplicado com gasto neste período.</section>;

  const cartao = (c: Conjunto, titulo: string, destaque = false) => {
    const l = porRef.get(c.ref);
    const ligado = l ? statusDe(l) === "ACTIVE" : false;
    const gasto = l?.gasto ?? 0, lucro = l?.lucro ?? 0, vendas = l?.vendas ?? 0;
    const cor = gasto === 0 && vendas === 0 ? "text-white/40" : lucro >= 0 ? "text-emerald-400" : "text-rose-400";
    const img = imagem(c.ref);
    return (
      <div className={cn("w-[300px] rounded-2xl border p-3", destaque ? "border-sky-400/40 bg-[#101c3f]" : "border-white/10 bg-[#0c1320]", !ligado && "opacity-60")}>
        <div className="flex items-center gap-3">
          {img ? <img src={img} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/5"><ImageOff className="h-4 w-4 text-white/30" /></span>}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-bold" title={c.nome}><span className={cn("h-2 w-2 shrink-0 rounded-full bg-current", cor)} /><span className="truncate">{titulo}</span></p>
            <p className="text-[11px] text-white/45">{ligado ? "Ligado" : "Desligado"}</p>
          </div>
          {l && <button type="button" role="switch" aria-checked={ligado} aria-label={`${ligado ? "Desligar" : "Ligar"} ${titulo}`} onClick={() => mudarStatus(l, !ligado)}
            className={cn("relative h-5 w-9 shrink-0 self-start rounded-full transition-colors", ligado ? "bg-sky-500" : "bg-white/15")}><span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", ligado ? "left-[18px]" : "left-0.5")} /></button>}
        </div>
        <dl className="mt-2.5 grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div><dt className="text-white/40">Gasto</dt><dd className="font-semibold">{brl(gasto, moeda)}</dd></div>
          <div><dt className="text-white/40">Lucro</dt><dd className={cn("font-semibold", cor)}>{brl(lucro, moeda)}</dd></div>
          <div><dt className="text-white/40">Vendas</dt><dd className="font-semibold">{vendas}</dd></div>
        </dl>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {visiveis.map((f) => {
        const membros = [f.original, ...f.copias].filter((c): c is Conjunto => !!c);
        const soma = membros.reduce((t, c) => { const l = porRef.get(c.ref); return { gasto: t.gasto + (l?.gasto ?? 0), lucro: t.lucro + (l?.lucro ?? 0), vendas: t.vendas + (l?.vendas ?? 0) }; }, { gasto: 0, lucro: 0, vendas: 0 });
        return (
          <section key={f.chave} className={`${painel} p-4`}>
            <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h3 className="text-sm font-bold">{f.nome}</h3>
              <p className="text-xs tabular-nums text-white/60">Família inteira: gasto {brl(soma.gasto, moeda)} · lucro <b className={soma.lucro >= 0 ? "text-emerald-400" : "text-rose-400"}>{brl(soma.lucro, moeda)}</b> · {soma.vendas} venda{soma.vendas === 1 ? "" : "s"}{soma.vendas > 0 && ` · ${brl(soma.gasto / soma.vendas, moeda)} por venda`}</p>
            </div>
            <div className="overflow-x-auto pb-1">
              <div className="flex w-max items-center">
                {f.original ? cartao(f.original, "Original", true) : <div className="w-[300px] rounded-2xl border border-dashed border-white/15 p-4 text-xs text-white/45">O conjunto original não está mais na conta.</div>}
                <span className="h-px w-8 bg-white/25" />
                <ul>
                  {f.copias.map((c, i) => (
                    <li key={c.ref} className="relative py-1.5 pl-8">
                      <span className={cn("absolute left-0 w-px bg-white/25", i === 0 ? "top-1/2" : "top-0", i === f.copias.length - 1 ? "bottom-1/2" : "bottom-0")} />
                      <span className="absolute left-0 top-1/2 h-px w-8 bg-white/25" />
                      {cartao(c, `Cópia ${String(i + 1).padStart(2, "0")}`)}
                    </li>))}
                </ul>
              </div>
            </div>
          </section>);
      })}
      {sozinhos.length > 0 && (
        <section className={`${painel} p-4`}>
          <h3 className="mb-3 text-sm font-bold">Ainda sem cópias</h3>
          <div className="flex flex-wrap gap-3">{sozinhos.map((c) => <div key={c.ref}>{cartao(c, c.nome)}</div>)}</div>
        </section>)}
    </div>
  );
}
