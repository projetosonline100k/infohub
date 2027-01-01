import { useMemo, useState } from "react";
import { ImageOff, Pencil, Play } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { chamarFacebook } from "@/lib/empresa/adsApi";
import { cn } from "@/lib/utils";
import { familiasDeCopias } from "@/lib/trafego/copias";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Ultimos7, type Mudanca } from "./CampanhasTabela";
import type { DiaHistorico, LinhaTrafego } from "@/lib/trafego/atribuicao";
import { brl, painel } from "./formato";

interface Conjunto { ref: string; nome: string; conta: string }

/** Mapa de cópias (olho na linha da campanha): o criativo original à esquerda e as duplicações saindo dele, com gasto, lucro e vendas do período escolhido. */
export function MapaCopias({ conjuntos, anuncios, linhas, miniaturas, moeda, statusDe, mudarStatus, mudarVerba, historico, historicoLongo, mudancas, comSozinhos }: {
  conjuntos: Conjunto[]; anuncios: { ref: string; conjunto_ref: string; nome: string; conta: string }[]; linhas: LinhaTrafego[]; miniaturas: Record<string, string | null>; moeda: string;
  statusDe: (l: LinhaTrafego) => string | null | undefined; mudarStatus: (l: LinhaTrafego, ligar: boolean) => void;
  /** Mesma troca de verba da tabela: confirma antes e respeita o teto da conta. */
  mudarVerba: (l: LinhaTrafego, valor: string) => Promise<boolean>;
  /** Cartão de histórico ao passar o mouse no nome (o mesmo da tabela), por "conjunto:ref". */
  historico: Map<string, DiaHistorico[]>; historicoLongo: Map<string, DiaHistorico[]>; mudancas: Map<string, Mudanca[]>;
  /** Aba Conjuntos: mostra também quem não foi duplicado, embaixo das famílias. */
  comSozinhos?: boolean;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const salvar = async (l: LinhaTrafego) => { if (await mudarVerba(l, valor)) setEditando(null); };
  // Criativo aberto (clique na foto do cartão): a prévia vem da Meta na hora.
  const [previa, setPrevia] = useState<{ ref: string; titulo: string; url?: string; erro?: string } | null>(null);
  const verCriativo = async (conjuntoRef: string, titulo: string) => {
    const dele = anuncios.filter((a) => a.conjunto_ref === conjuntoRef);
    const a = dele.find((x) => miniaturas[x.ref]) ?? dele[0];
    if (!a) return;
    const aberto = { ref: a.ref, titulo: `${titulo} · ${a.nome}` };
    setPrevia(aberto);
    // só aplica a resposta se a janela ainda for a do mesmo anúncio
    const aplicar = (r: { url?: string; erro?: string }) => setPrevia((p) => (p?.ref === a.ref ? { ...aberto, ...r } : p));
    try { aplicar({ url: (await chamarFacebook<{ url: string }>("acao", { conta_ref: a.conta, tipo: "previa", ref: a.ref })).url }); }
    catch (e) { aplicar({ erro: (e as Error).message }); }
  };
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
          {img ? (
            <button type="button" aria-label={`Ver o criativo de ${titulo}`} title="Ver o criativo" onClick={() => void verCriativo(c.ref, titulo)} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg">
              <img src={img} alt="" className="h-full w-full object-cover" />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/45"><Play className="h-4 w-4 fill-white text-white" /></span>
            </button>) : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/5"><ImageOff className="h-4 w-4 text-white/30" /></span>}
          <div className="min-w-0 flex-1">
            <HoverCard openDelay={150} closeDelay={80}>
              <HoverCardTrigger asChild><p tabIndex={0} className="flex cursor-default items-center gap-1.5 text-sm font-bold decoration-white/30 underline-offset-4 hover:underline"><span className={cn("h-2 w-2 shrink-0 rounded-full bg-current", cor)} /><span className="line-clamp-3 break-words leading-tight">{c.nome}</span></p></HoverCardTrigger>
              <HoverCardContent side="right" align="start" collisionPadding={12} className="w-[460px] border-white/15 bg-[#0c1320] text-white"><Ultimos7 nome={c.nome} dias={historico.get(`conjunto:${c.ref}`)} longo={historicoLongo.get(`conjunto:${c.ref}`)} m={(v) => brl(v, moeda)} mudancas={mudancas.get(`conjunto:${c.ref}`)} /></HoverCardContent>
            </HoverCard>
            <p className="mt-0.5 text-[11px] text-white/45">{titulo !== c.nome && `${titulo} · `}{ligado ? "Ligado" : "Desligado"}</p>
          </div>
          {l && <button type="button" role="switch" aria-checked={ligado} aria-label={`${ligado ? "Desligar" : "Ligar"} ${titulo}`} onClick={() => mudarStatus(l, !ligado)}
            className={cn("relative h-5 w-9 shrink-0 self-start rounded-full transition-colors", ligado ? "bg-sky-500" : "bg-white/15")}><span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", ligado ? "left-[18px]" : "left-0.5")} /></button>}
        </div>
        <dl className="mt-2.5 grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div><dt className="text-white/40">Gasto</dt><dd className="font-semibold">{brl(gasto, moeda)}</dd></div>
          <div><dt className="text-white/40">Lucro</dt><dd className={cn("font-semibold", cor)}>{brl(lucro, moeda)}</dd></div>
          <div><dt className="text-white/40">Vendas</dt><dd className="font-semibold">{vendas}</dd></div>
        </dl>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-xs">
          <span className="text-white/40">Orçamento por dia</span>
          {!l || l.orcamento == null ? <span className="text-white/40">na campanha</span>
            : editando === c.ref ? (
              <span className="inline-flex items-center gap-1">
                <input autoFocus inputMode="decimal" aria-label={`Novo orçamento de ${titulo}`} value={valor} onChange={(e) => setValor(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void salvar(l); if (e.key === "Escape") setEditando(null); }} className="w-16 rounded border border-white/20 bg-black/40 px-1.5 py-1 text-right" />
                <button type="button" onClick={() => void salvar(l)} className="rounded bg-sky-500 px-2 py-1 font-semibold">OK</button>
                <button type="button" aria-label="Cancelar" onClick={() => setEditando(null)} className="px-1 text-white/50">✕</button>
              </span>)
            : <button type="button" onClick={() => { setValor(String(l.orcamento)); setEditando(c.ref); }} className="group inline-flex items-center gap-1.5 font-semibold tabular-nums">{brl(l.orcamento, moeda)}<Pencil className="h-3 w-3 text-white/35 group-hover:text-white" /></button>}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <Dialog open={!!previa} onOpenChange={(o) => { if (!o) setPrevia(null); }}>
        <DialogContent className="max-h-[92vh] w-[380px] max-w-[94vw] overflow-y-auto p-4">
          <DialogHeader><DialogTitle className="pr-6 text-sm">{previa?.titulo}</DialogTitle></DialogHeader>
          {previa?.url ? <iframe src={previa.url} title="Prévia do anúncio" className="mx-auto h-[min(640px,calc(92vh-110px))] w-full max-w-[340px] rounded-lg border-0 bg-white" allow="autoplay; encrypted-media; fullscreen" />
            : <p className={cn("py-10 text-center text-sm", previa?.erro ? "text-destructive" : "text-muted-foreground")}>{previa?.erro ?? "Buscando o criativo na Meta…"}</p>}
        </DialogContent>
      </Dialog>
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
