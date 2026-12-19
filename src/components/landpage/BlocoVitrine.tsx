// Oferta em vitrine dentro da land page: o mesmo componente (e CSS) da oferta do quiz, sem o quiz em volta.
import { useEffect, useState, type CSSProperties, type ElementType } from "react";
import { MessageCircle } from "lucide-react";
import { PopupPlanos, type LeadLandpage, type PassoPlanos } from "./PopupPlanos";
import { OfertaVitrine } from "@/components/quiz/OfertaVitrine";
import { VideoVsl } from "@/components/quiz/VideoVsl";
import { isDesktop } from "@/lib/platform";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { comUtm, type Utm } from "@/lib/quiz/utm";
import { linkWhatsapp } from "@/lib/quiz/whatsapp";
import { linkSeguro, type PaginaVitrine } from "@/lib/landpage/landpage";
import type { EstruturaQuiz, VisualQuiz } from "@/lib/quiz/quiz";

const variaveis = (v: VisualQuiz) => ({
  "--qv-texto": v.texto ?? "#FFFFFF", "--qv-texto-2": v.texto_2 ?? "#AAB6D0",
  "--qv-card": v.card, "--qv-borda": v.borda_card,
  "--qv-fonte-texto": v.fonte_texto ?? "inherit", "--qv-fonte-titulo": v.fonte_titulo ?? v.fonte_texto ?? "inherit",
  "--qv-destaque": v.destaque, "--qv-ok": v.ok, "--qv-base": v.base,
  fontFamily: v.fonte_texto, color: v.texto,
} as CSSProperties);

function Texto({ valor, mostrar, as: Tag = "span", className }: { caminho: string; valor?: string; mostrar?: string; as?: ElementType; className?: string }) {
  const t = mostrar ?? valor;
  return t ? <Tag className={className}>{t}</Tag> : null;
}

export function BlocoVitrine({ pagina, utm, onEvento, onLead, onCheckout }: { pagina: PaginaVitrine; utm: Utm; onEvento?: (tipo: "cta") => void; onLead?: (l: LeadLandpage) => void; onCheckout?: () => void }) {
  const { visual: v, oferta: o } = pagina;
  const temPlanos = !!o.vitrine?.planos?.length;
  const produto = `${v.marca?.antes ?? ""}${v.marca?.destaque ?? ""}` || "produto";
  const [aberto, setAberto] = useState(false);
  const [passo, setPasso] = useState<PassoPlanos>("contato");
  const [contato, setContato] = useState({ nome: "", email: "", whatsapp: "" });
  useEffect(() => {
    const url = v.fontes_url;
    if (!url || !/^https:\/\/fonts\.googleapis\.com\//.test(url) || document.head.querySelector(`link[href="${url}"]`)) return;
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = url; document.head.appendChild(l);
  }, [v.fontes_url]);
  const compra = linkSeguro(o.cta_url);
  const abrir = (url: string) => (ev: React.MouseEvent) => { if (isDesktop()) { ev.preventDefault(); void abrirLinkExterno(url); } };
  const linkDoPlano = (url?: string) => { const u = linkSeguro(url); return u === "#" ? u : comUtm(u, utm); };
  const botao = (rotulo?: string) => {
    // Quem já deixou o contato e reabre vai direto para os planos (o passo fica guardado).
    if (temPlanos) return <button type="button" className="qs-cta flex w-full items-center justify-center border-0 text-center" onClick={() => { onEvento?.("cta"); if (passo === "boas_vindas") setPasso("planos"); setAberto(true); }}>{rotulo || o.vitrine?.botao_planos || "Ver planos"}</button>;
    const href = compra === "#" ? compra : comUtm(compra, utm);
    return <a className="qs-cta flex w-full items-center justify-center text-center" href={href} target="_blank" rel="noreferrer" onClick={(ev) => { onEvento?.("cta"); if (href !== "#") onCheckout?.(); abrir(href)(ev); }}>{rotulo || o.cta_texto}</a>;
  };
  const w = o.whatsapp;
  return (
    <div className="quiz-skin quiz-visual quiz-escuro mx-auto w-full max-w-[480px]" style={variaveis(v)}>
      {v.marca && (v.marca.imagem
        ? <img src={v.marca.imagem} alt={`${v.marca.antes ?? ""}${v.marca.destaque ?? ""}`} draggable={false} className="mx-auto mb-5 h-9 w-auto" />
        : <p className="mb-5 text-center text-2xl font-extrabold">{v.marca.antes}<span style={{ color: v.destaque }}>{v.marca.destaque}</span></p>)}
      {temPlanos && <PopupPlanos aberto={aberto} fechar={() => setAberto(false)} produto={produto} vitrine={o.vitrine!} estilo={variaveis(v)} rotulo={o.preco_rotulo} chamada={o.preco_sub} selos={o.selos}
        contato={contato} mudarContato={setContato} passo={passo} irPara={setPasso} onLead={onLead} link={linkDoPlano}
        aoEscolher={(ev, plano, href) => { onLead?.({ ...contato, plano: plano.nome }); onCheckout?.(); abrir(href)(ev); }} />}
      <OfertaVitrine e={{ oferta: o } as EstruturaQuiz} T={Texto} editar={false} botao={botao}
        video={o.video?.url ? <VideoVsl url={o.video.url} poster={o.video.poster} cor="rgba(0,102,230,.88)" /> : undefined}
        depoimentos={o.prints?.some((p) => p?.imagem) ? (
          <section>
            <h2>{o.prints_titulo || o.depoimentos_titulo}</h2>
            <div className="grid gap-3">
              {o.prints.filter((p) => p?.imagem).map((p, i) => (
                <figure key={i} className="space-y-1.5">
                  <img src={p.imagem!} alt={p.legenda || "Print de depoimento"} draggable={false} className="w-full overflow-hidden rounded-2xl" />
                  {p.legenda && <figcaption className="text-center text-xs font-semibold opacity-70">{p.legenda}</figcaption>}
                </figure>
              ))}
            </div>
          </section>
        ) : o.depoimentos?.length ? (
          <section>
            <h2>{o.depoimentos_titulo}</h2>
            <div className="grid gap-3 text-left">
              {o.depoimentos.map((d, i) => (
                <figure key={i} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <blockquote className="text-[15px] leading-relaxed">“{d.texto}”</blockquote>
                  <figcaption className="mt-2 text-[12.5px] font-bold" style={{ color: v.destaque }}>{d.nome}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        ) : undefined}
        whatsapp={w ? <div className="qs-zap"><p>{w.titulo}</p><a href={linkWhatsapp(w.numero, w.mensagem)} target="_blank" rel="noreferrer" onClick={abrir(linkWhatsapp(w.numero, w.mensagem))}><MessageCircle className="h-5 w-5 shrink-0" aria-hidden />{w.botao}</a></div> : undefined} />
      {v.marca?.rodape && <p className="mt-8 text-center text-[12.5px]" style={{ color: v.texto_2 }}>{v.marca.rodape}</p>}
    </div>
  );
}
