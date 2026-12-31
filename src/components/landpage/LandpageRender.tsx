import { createElement, useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import { isDesktop } from "@/lib/platform";
import { abrirLinkExterno } from "@/lib/abrirLink";
import { cn } from "@/lib/utils";
import { comUtm, type Utm } from "@/lib/quiz/utm";
import { BlocoVitrine } from "./BlocoVitrine";
import type { LeadLandpage } from "./PopupPlanos";
import { formatar } from "@/lib/landpage/formato";
import { linkSeguro, videoEmbutido, type Bloco, type ConfigLandpage } from "@/lib/landpage/landpage";

export type EventoLandpage = "play" | "metade" | "fim_video" | "cta";

interface Props { mostrarTudo?: boolean; config: ConfigLandpage; utm?: Utm; onEvento?: (tipo: EventoLandpage) => void; onLead?: (l: LeadLandpage) => void; /** Clique que leva ao checkout (o "Ver planos", que só abre o pop-up, não conta). */ onCheckout?: () => void; className?: string }

// A mesma página serve o editor (prévia) e o link público (/p/<slug>). No editor `onEvento` não existe: nada é gravado.
export function LandpageRender({ config, utm = {}, onEvento, onLead, onCheckout, className, mostrarTudo }: Props) {
  const escuro = config.escuro !== false;
  const cor = config.cor || "#16a34a";
  return (
    <div className={cn("mx-auto w-full space-y-10 px-5 py-8", config.blocos[0]?.tipo === "vitrine" && "pt-5", !config.fundo && (escuro ? "bg-[#0b0b0f]" : "bg-white"), escuro ? "text-white" : "text-neutral-900", className)} style={{ ["--lp-cor" as string]: cor, ...(config.fundo ? { background: config.fundo } : {}) }}>
      {config.blocos.map((b) => <Temporizado key={b.id} b={b} mostrarTudo={mostrarTudo}><BlocoView b={b} escuro={escuro} cor={cor} corBotao={config.cor_botao} grifo={config.grifo} utm={utm} onEvento={onEvento} onLead={onLead} onCheckout={onCheckout} /></Temporizado>)}
    </div>
  );
}

/** Bloco com hora marcada (`aparecer_apos`): fica escondido até passar esse tempo desde que a página abriu. No editor (`mostrarTudo`) aparece sempre, com a etiqueta. */
function Temporizado({ b, mostrarTudo, children }: { b: Bloco; mostrarTudo?: boolean; children: React.ReactNode }) {
  const apos = Math.max(0, b.aparecer_apos ?? 0);
  const [passou, setPassou] = useState(apos === 0);
  useEffect(() => {
    if (apos === 0) { setPassou(true); return; }
    setPassou(false);
    const t = window.setTimeout(() => setPassou(true), apos * 1000);
    return () => window.clearTimeout(t);
  }, [apos]);
  if (!mostrarTudo && !passou) return null;
  return (
    <div id={`lp-${b.id}`} className={cn("scroll-mt-4", passou || apos === 0 ? "animate-in fade-in duration-500" : "", b.fundo && "-mx-5 px-5 py-8")} style={b.fundo ? { background: b.fundo } : undefined}>
      {mostrarTudo && apos > 0 && <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-amber-500">Aparece depois de {Math.round((apos / 60) * 100) / 100} min</p>}
      {children}
    </div>
  );
}

function Botao({ texto, url, cor, utm, onEvento, onCheckout, ancora }: { texto?: string; url?: string; cor: string; utm: Utm; onEvento?: Props["onEvento"]; onCheckout?: Props["onCheckout"]; ancora?: string }) {
  const href = linkSeguro(url);
  // Botão de rolagem: leva até o bloco `ancora` (sem checkout e sem contar como ida à compra).
  if (ancora) return (
    <a href={`#${ancora}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(`lp-${ancora}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className="mx-auto block w-full max-w-md rounded-xl px-6 py-4 text-center text-lg font-bold text-white shadow-lg transition-transform hover:scale-[1.02]" style={{ background: cor, boxShadow: `0 8px 24px -8px ${cor}` }}>
      {texto || "Quero começar"}
    </a>
  );
  return (
    <a href={href === "#" ? href : comUtm(href, utm)} onClick={(ev) => { onEvento?.("cta"); if (href !== "#") onCheckout?.(); if (isDesktop() && href !== "#") { ev.preventDefault(); void abrirLinkExterno(comUtm(href, utm)); } }} className="mx-auto block w-full max-w-md rounded-xl px-6 py-4 text-center text-lg font-bold text-white shadow-lg transition-transform hover:scale-[1.02]" style={{ background: cor, boxShadow: `0 8px 28px -10px ${cor}` }}>
      {texto || "Quero começar"}
    </a>
  );
}

function Paragrafos({ texto, className, grifo }: { texto?: string; className?: string; grifo?: string }) {
  return <div className={cn("space-y-3 text-base leading-relaxed", className)}>{(texto ?? "").split(/\n\s*\n/).map((p, i) => <p key={i} className="whitespace-pre-line">{formatar(p, grifo)}</p>)}</div>;
}

/** Player da Vturb: o elemento <vturb-smartplayer id="vid-…"> mais o player.js da conta dela, carregado uma vez por vídeo. */
function VturbPlayer({ conta, id }: { conta: string; id: string }) {
  useEffect(() => {
    const src = `https://scripts.converteai.net/${conta}/players/${id}/v4/player.js`;
    if (document.querySelector(`script[src="${src}"]`)) return;
    const sc = document.createElement("script");
    sc.src = src; sc.async = true;
    document.head.appendChild(sc);
  }, [conta, id]);
  return createElement("vturb-smartplayer", { id: `vid-${id}`, style: { display: "block", margin: "0 auto", width: "100%" } },
    createElement("div", { style: { position: "relative", width: "100%", padding: "56.25% 0 0", zIndex: 0, backgroundColor: "black" } }));
}

function Vsl({ b, cor, grifoVsl, utm, onEvento, onCheckout }: { b: Bloco; cor: string; grifoVsl?: string; utm: Utm; onEvento?: Props["onEvento"]; onCheckout?: Props["onCheckout"] }) {
  const v = b.video ? videoEmbutido(b.video) : null;
  const apos = Math.max(0, b.botao_apos ?? 0);
  const [mostrar, setMostrar] = useState(apos === 0);
  const [metade, fimMarcado] = [useRef(false), useRef(false)];
  // YouTube/Vimeo não avisam o tempo: o botão sai depois de `apos` segundos na página.
  useEffect(() => {
    if (apos === 0 || (v && v.tipo === "arquivo")) return;
    const t = window.setTimeout(() => setMostrar(true), apos * 1000);
    return () => window.clearTimeout(t);
  }, [apos, v?.tipo]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="space-y-5">
      {b.titulo && <h2 className="text-center text-2xl font-extrabold leading-tight">{formatar(b.titulo, grifoVsl)}</h2>}
      <div className={cn("mx-auto w-full max-w-3xl overflow-hidden rounded-2xl bg-black", v?.tipo !== "vturb" && "aspect-video")}>
        {!v ? <div className="flex h-full items-center justify-center text-sm text-white/50">Cole o link do vídeo no editor</div>
          : v.tipo === "vturb" ? <VturbPlayer key={v.id} conta={v.conta} id={v.id} />
          : v.tipo === "iframe" ? <iframe src={v.src} title="Vídeo" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="h-full w-full border-0" onLoad={() => undefined} />
          : (
            <video src={v.src} poster={b.poster || undefined} controls playsInline preload="metadata" className="h-full w-full"
              onPlay={() => onEvento?.("play")}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                if (apos > 0 && el.currentTime >= apos) setMostrar(true);
                if (!metade.current && el.duration && el.currentTime / el.duration >= 0.5) { metade.current = true; onEvento?.("metade"); }
              }}
              onEnded={() => { setMostrar(true); if (!fimMarcado.current) { fimMarcado.current = true; onEvento?.("fim_video"); } }} />
          )}
      </div>
      {mostrar && b.botao_texto && <Botao texto={b.botao_texto} url={b.botao_url} cor={cor} utm={utm} onEvento={onEvento} onCheckout={onCheckout} />}
    </section>
  );
}

function BlocoView({ b, escuro, cor, corBotao, grifo, utm, onEvento, onLead, onCheckout }: { b: Bloco; escuro: boolean; cor: string; corBotao?: string; grifo?: string; utm: Utm; onEvento?: Props["onEvento"]; onLead?: Props["onLead"]; onCheckout?: Props["onCheckout"] }) {
  const F = (t?: string) => formatar(t, grifo);
  const suave = escuro ? "text-white/70" : "text-neutral-600";
  const cartao = escuro ? "border-white/15 bg-white/5" : "border-neutral-200 bg-neutral-50";
  switch (b.tipo) {
    case "vsl": return <Vsl b={b} cor={cor} grifoVsl={grifo} utm={utm} onEvento={onEvento} onCheckout={onCheckout} />;
    case "titulo": return (
      <header className={cn("mx-auto max-w-3xl space-y-3 text-center", b.animar && "animate-in fade-in slide-in-from-bottom-4 duration-700")}>
        {b.faixa && <p className="-mx-5 -mt-5 mb-1 px-3 py-2 text-center text-[11px] font-extrabold uppercase tracking-wider text-white" style={{ background: cor }}>{b.faixa}</p>}
        {b.prova && <p className="text-sm font-bold"><span className="mr-1.5 text-amber-400">★★★★★</span>{b.prova}</p>}
        {b.etiqueta && <p className="mx-auto w-fit rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider" style={{ borderColor: cor, color: cor, background: `${cor}1f` }}>{b.etiqueta}</p>}
        {b.titulo && <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{F(b.titulo)}</h1>}
        {b.subtitulo && <p className={cn("text-lg", suave)}>{F(b.subtitulo)}</p>}
      </header>
    );
    case "texto": return <Paragrafos texto={b.texto} grifo={grifo} className="mx-auto max-w-2xl" />;
    case "imagem": return b.url ? <figure className={cn("mx-auto max-w-3xl", b.animar && "animate-in fade-in zoom-in-95 slide-in-from-bottom-6 duration-1000")}><img src={b.url} alt={b.titulo ?? ""} width={b.w} height={b.h} draggable={false} className="h-auto w-full rounded-2xl" /></figure> : <div className={cn("mx-auto max-w-3xl rounded-2xl border border-dashed p-8 text-center text-sm", suave)}>Cole o link da imagem no editor</div>;
    case "lista": return (
      <section className="mx-auto max-w-2xl space-y-4">
        {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
        <ul className="space-y-3">{(b.itens ?? []).map((it, i) => <li key={i} className={cn("flex items-start gap-3 rounded-xl border p-3", cartao)}><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white" style={{ background: cor }}><Check className="h-4 w-4" /></span><span>{F(it)}</span></li>)}</ul>
      </section>
    );
    case "depoimentos": return (
      <section className="mx-auto max-w-3xl space-y-4">
        {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
        <div className={b.carrossel ? "-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "grid gap-3 sm:grid-cols-2"}>
          {(b.depoimentos ?? []).map((d, i) => (
            <figure key={i} className={cn("space-y-3 rounded-2xl border p-4", cartao, b.carrossel && "w-[78%] max-w-[320px] shrink-0 snap-center")}>
              {d.estrelas ? <p className="text-amber-400" aria-label={`${d.estrelas} estrelas`}>{"★".repeat(Math.min(5, d.estrelas))}</p> : null}
              <blockquote className="text-sm leading-relaxed">“{F(d.texto)}”</blockquote>
              <figcaption className="flex items-center gap-2 text-sm font-semibold">{d.foto && <img src={d.foto} alt="" draggable={false} className="h-9 w-9 rounded-full object-cover" />}{d.nome}</figcaption>
            </figure>
          ))}
        </div>
      </section>
    );
    case "apresentacao": return (
      <section className={cn("mx-auto max-w-2xl space-y-3 rounded-2xl border p-5", cartao)}>
        <div className="flex items-center gap-4">
          {b.foto && <img src={b.foto} alt={b.nome ?? ""} draggable={false} className="h-20 w-20 shrink-0 rounded-full object-cover" />}
          <div><p className={cn("text-xs font-semibold uppercase tracking-wider", suave)}>{b.titulo}</p>{b.nome && <h3 className="text-xl font-extrabold">{b.nome}</h3>}</div>
        </div>
        <Paragrafos texto={b.texto} grifo={grifo} className={cn("text-sm", suave)} />
      </section>
    );
    case "preco": return (
      <section className={cn("relative mx-auto max-w-md space-y-4 rounded-3xl border p-6 text-center", cartao, b.destaque && "mt-3 border-2")} style={b.destaque ? { borderColor: cor, boxShadow: `0 0 0 4px ${cor}22` } : undefined}>
        {b.destaque && <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white" style={{ background: cor }}>{b.destaque}</span>}
        {b.cupom && (
          <div className="space-y-2 text-left">
            <p className="text-sm font-bold text-[#3ddc97]">{b.cupom.titulo}</p>
            <div className="flex items-center gap-2 rounded-xl border border-[#3ddc97]/45 bg-[#3ddc97]/10 px-3 py-2.5">
              <Check className="h-4 w-4 shrink-0 text-[#3ddc97]" strokeWidth={3} />
              <b className="min-w-0 flex-1 text-[12.5px] font-extrabold uppercase leading-tight">{b.cupom.nome}</b>
              {b.cupom.selo && <span className="shrink-0 rounded-md bg-[#3ddc97] px-2 py-1 text-[11px] font-extrabold uppercase text-[#06210f]">{b.cupom.selo}</span>}
            </div>
          </div>
        )}
        {b.titulo && <h2 className="text-2xl font-extrabold">{F(b.titulo)}</h2>}
        {b.recebe?.length ? (
          <div className="space-y-3 text-left">
            <p className="text-xs font-extrabold uppercase tracking-wider">{b.recebe_titulo || "Tudo o que você recebe"}</p>
            <ul className={cn("divide-y", escuro ? "divide-white/15" : "divide-neutral-200")}>
              {b.recebe.map((r, i) => <li key={i} className="flex items-start justify-between gap-3 py-3 text-sm"><span className={b.vivo ? "font-bold leading-snug" : suave}>{F(r.nome)}</span>{r.valor && <span className="shrink-0 font-extrabold line-through">{r.valor}</span>}</li>)}
            </ul>
            {b.valor_total && <p className="flex items-baseline justify-between pt-1 text-base font-bold"><span className={suave}>Valor total:</span><span className="line-through opacity-80">{b.valor_total}</span></p>}
            <p className="flex items-end justify-between gap-3"><span className="pb-1.5 text-base font-extrabold uppercase">Hoje:</span><span className="text-5xl font-extrabold leading-none" style={{ color: cor }}>{b.por}</span></p>
            {b.detalhe && (() => {
              const [conf, ...resto] = b.detalhe.split("\n");
              return <div className="space-y-2 pt-1 text-center">
                <p className={cn("flex flex-wrap justify-center gap-x-2 gap-y-1 text-[11.5px] font-semibold", suave)}>{conf.split(" · ").map((t, i) => <span key={i} className="inline-flex items-center gap-1"><Check className="h-3 w-3" style={{ color: cor }} strokeWidth={3} />{t}</span>)}</p>
                {resto.filter(Boolean).map((l, i) => <p key={i} className="text-base font-extrabold">{F(l)}</p>)}
              </div>;
            })()}
          </div>
        ) : null}
        <div className={b.recebe?.length ? "hidden" : undefined}>
          {b.de && <p className={cn("text-sm line-through", suave)}>de {b.de}</p>}
          <p className="text-4xl font-extrabold" style={{ color: cor }}>{b.por}</p>
          {b.detalhe && <p className={cn("text-sm", suave)}>{F(b.detalhe)}</p>}
        </div>
        <Botao texto={b.botao_texto} url={b.botao_url} cor={corBotao || cor} utm={utm} onEvento={onEvento} onCheckout={onCheckout} />
        {b.garantia && <p className={cn("flex items-center justify-center gap-2 text-xs", suave)}>{b.garantia_imagem && <img src={b.garantia_imagem} alt="" aria-hidden width={44} height={44} loading="lazy" draggable={false} className="h-11 w-11 shrink-0 object-contain" />}{F(b.garantia)}</p>}
      </section>
    );
    case "faq": return (
      <section className="mx-auto max-w-2xl space-y-3">
        {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
        {(b.faq ?? []).map((f, i) => (
          <details key={i} className={cn("group rounded-xl border p-4", cartao)}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold">{f.p}<ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" /></summary>
            <Paragrafos texto={f.r} grifo={grifo} className={cn("mt-2 text-sm", suave)} />
          </details>
        ))}
      </section>
    );
    case "galeria": {
      const imgs = b.imagens ?? [];
      if (b.modo === "inclinado") return <GaleriaInclinada imgs={imgs} titulo={b.titulo ? F(b.titulo) : null} subtitulo={b.subtitulo ? F(b.subtitulo) : null} suave={suave} />;
      if (b.modo === "leque") return (
        <section className="mx-auto max-w-2xl space-y-3">
          {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
          <div className="flex items-end justify-center pt-4 pb-2">
            {imgs.map((im, i) => {
              const meio = (imgs.length - 1) / 2;
              const giro = (i - meio) * 9;
              return <img key={i} src={im.url} alt={im.legenda ?? ""} loading="lazy" draggable={false} className="-mx-3 w-[34%] max-w-[170px] rounded-xl border border-white/20 shadow-2xl" style={{ transform: `rotate(${giro}deg) translateY(${Math.abs(i - meio) * 8}px)`, zIndex: 10 - Math.round(Math.abs(i - meio)), animation: `lp-leque-entra 700ms ${i * 120}ms backwards ease-out` }} />;
            })}
          </div>
        </section>
      );
      const item = (im: { url: string; legenda?: string }, k: string) => (
        <figure key={k} className={cn("shrink-0 space-y-2", b.linhas === 2 ? "w-[132px] sm:w-[156px]" : b.celular ? "w-[226px] sm:w-[260px]" : "w-[200px] sm:w-[240px]")}>
          {b.celular ? (
            <div className="relative rounded-[2.4rem] bg-neutral-900 p-[7px] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9),inset_0_0_0_2px_rgba(255,255,255,0.18)] ring-1 ring-white/10">
              <span aria-hidden className="absolute left-1/2 top-[13px] z-10 h-[15px] w-[60px] -translate-x-1/2 rounded-full bg-black" />
              <img src={im.url} alt={im.legenda ?? ""} loading="lazy" width={430} height={932} draggable={false} className="w-full rounded-[2rem]" />
            </div>
          ) : <img src={im.url} alt={im.legenda ?? ""} loading="lazy" draggable={false} className={cn("w-full rounded-2xl border", escuro ? "border-white/15" : "border-neutral-200")} />}
          {im.legenda && <figcaption className={cn("text-center text-xs font-semibold", suave)}>{im.legenda}</figcaption>}
        </figure>
      );
      return (
        <section className="mx-auto max-w-3xl space-y-4">
          {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
          {b.subtitulo && <p className={cn("-mt-2 text-center text-sm", suave)}>{F(b.subtitulo)}</p>}
          {b.linhas === 2 ? (
            <div className="-mx-5 space-y-3 overflow-hidden">
              {[imgs.filter((_, i) => i % 2 === 0), imgs.filter((_, i) => i % 2 === 1)].map((linha, l) => (
                <div key={l} className={cn("lp-faixa-corre px-3", (l === 0 ? b.auto !== "direita" : b.auto === "direita") ? "" : "dir")} style={l === 1 ? { animationDuration: "46s" } : undefined}>{[...linha, ...linha].map((im, i) => item(im, `l${l}-${i}`))}</div>
              ))}
            </div>
          ) : b.auto ? (
            <div className="-mx-5 overflow-hidden"><div className={cn("lp-faixa-corre px-3", b.auto === "direita" && "dir")}>{[...imgs, ...imgs].map((im, i) => item(im, `a${i}`))}</div></div>
          ) : (
            <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {imgs.map((im, i) => <div key={i} className="snap-center">{item(im, `m${i}`)}</div>)}
            </div>
          )}
        </section>
      );
    }
    case "cartoes": return b.colunas === 4 ? (
      <section className="mx-auto max-w-4xl space-y-6">
        {b.titulo && <h2 className="text-center text-3xl font-extrabold leading-tight sm:text-4xl">{F(b.titulo)}</h2>}
        {b.subtitulo && <p className={cn("-mt-3 text-center text-sm font-bold uppercase tracking-wide", suave)}>{F(b.subtitulo)}</p>}
        <div className={cn("grid grid-cols-2 gap-x-4 gap-y-7", (b.cartoes?.length ?? 0) === 3 ? "sm:grid-cols-3 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1" : "sm:grid-cols-4")}>
          {(b.cartoes ?? []).map((c, i) => (
            <div key={i} className="flex flex-col items-center gap-2.5 text-center">
              {c.imagem && <img src={c.imagem} alt="" aria-hidden width={96} height={96} loading="lazy" draggable={false} className="h-20 w-20 object-contain sm:h-24 sm:w-24" />}
              <h3 className="text-base font-extrabold leading-snug sm:text-lg">{F(c.titulo)}</h3>
              <p className={cn("text-[13px] leading-relaxed sm:text-sm", suave)}>{F(c.texto)}</p>
            </div>
          ))}
        </div>
      </section>
    ) : (
      <section className={cn("mx-auto space-y-4", b.colunas === 2 ? "max-w-3xl" : "max-w-2xl")}>
        {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
        {b.subtitulo && <p className={cn("-mt-2 text-center text-sm", suave)}>{F(b.subtitulo)}</p>}
        <div className={b.colunas === 2 ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}>
          {(b.cartoes ?? []).map((c, i) => (
            <div key={i} className={cn("flex items-start gap-4 rounded-2xl border p-4", cartao)}>
              {c.imagem ? <img src={c.imagem} alt="" aria-hidden width={56} height={56} loading="lazy" draggable={false} className="h-14 w-14 shrink-0 object-contain" /> : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: `${cor}26` }} aria-hidden>{c.icone}</span>}
              <div className="space-y-1"><h3 className="text-lg font-extrabold leading-snug">{F(c.titulo)}</h3><p className={cn("text-sm leading-relaxed", suave)}>{F(c.texto)}</p></div>
            </div>
          ))}
        </div>
      </section>
    );
    case "bonus": return b.modo === "cartoes" ? (
      <section className="mx-auto max-w-3xl space-y-5">
        {b.titulo && <h2 className="text-center text-3xl font-extrabold leading-tight sm:text-4xl">{F(b.titulo)}</h2>}
        {b.subtitulo && <p className="text-center text-lg font-semibold italic">{F(b.subtitulo)}</p>}
        {b.etiqueta && <p className="mx-auto w-fit rounded-full px-6 py-2 text-base font-extrabold uppercase tracking-wide text-white sm:text-lg" style={{ background: cor }}>{b.etiqueta}</p>}
        <div className="grid gap-4 pt-1 sm:grid-cols-2">
          {(b.bonus ?? []).map((x, i) => (
            <article key={i} className={cn("flex flex-col gap-3 rounded-2xl border p-3", cartao)}>
              {x.capa && <div className="flex h-64 items-center justify-center rounded-xl" style={{ background: `${cor}1f` }}><img src={x.capa} alt={`Capa: ${x.titulo}`} loading="lazy" draggable={false} className="h-full w-auto max-w-full object-contain py-2 drop-shadow-xl" /></div>}
              <div className="flex flex-1 flex-col gap-2 px-1.5 pb-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: cor }}>Bônus {i + 1}</p>
                <h3 className="text-xl font-extrabold leading-snug">{F(x.titulo)}</h3>
                {x.texto && <p className={cn("text-sm leading-relaxed", suave)}>{F(x.texto)}</p>}
                {x.itens && x.itens.length > 0 && <ul className="space-y-1.5 pt-1">{x.itens.map((it, k) => <li key={k} className="flex items-start gap-2 text-[15px] leading-snug"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" strokeWidth={3} />{F(it)}</li>)}</ul>}
                {(x.valor || x.selo) && <p className="mt-auto rounded-xl border bg-black/60 px-3 py-2.5 text-center text-sm font-bold text-white" style={{ borderColor: `${cor}99` }}>{x.valor && <>Valor: <span className="line-through opacity-80">{x.valor}</span> </>}<span className="font-extrabold">GRÁTIS</span></p>}
              </div>
            </article>
          ))}
        </div>
      </section>
    ) : (
      <section className="mx-auto max-w-2xl space-y-4">
        {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
        <div className="space-y-3">
          {(b.bonus ?? []).map((x, i) => (
            <article key={i} className={cn("flex items-center gap-4 rounded-2xl border p-3", cartao)}>
              {x.capa && <img src={x.capa} alt={`Capa: ${x.titulo}`} loading="lazy" draggable={false} className="h-28 w-20 shrink-0 rounded-xl object-cover shadow-lg" />}
              <div className="min-w-0 space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: cor }}>Bônus {i + 1}</p>
                <h3 className="text-base font-extrabold leading-snug">{F(x.titulo)}</h3>
                {x.texto && <p className={cn("text-[13px] leading-snug", suave)}>{F(x.texto)}</p>}
                {(x.valor || x.selo) && <p className="flex items-center gap-2 pt-0.5">{x.valor && <span className={cn("text-sm font-bold line-through", suave)}>{x.valor}</span>}{x.selo && <span className="rounded-full px-2.5 py-0.5 text-xs font-extrabold" style={{ background: `${cor}2b`, color: cor }}>{x.selo}</span>}</p>}
              </div>
            </article>
          ))}
        </div>
        {b.total && <p className="text-center text-sm font-bold">Valor total dos bônus: <span className="line-through opacity-70">{b.total}</span> <span className="ml-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold" style={{ background: `${cor}2b`, color: cor }}>GRÁTIS</span></p>}
      </section>
    );
    case "abas": return <AbasBloco b={b} cor={cor} escuro={escuro} F={F} suave={suave} />;
    case "aviso": return (
      <section className={cn("mx-auto flex max-w-2xl items-center gap-4 rounded-2xl border p-5", cartao)}>
        {b.selo && <img src={b.selo} alt="" aria-hidden width={96} height={96} loading="lazy" draggable={false} className="h-24 w-24 shrink-0 object-contain" />}
        <div className="min-w-0 flex-1 space-y-2">
          {b.titulo && <h2 className="text-lg font-extrabold">{F(b.titulo)}</h2>}
          <Paragrafos texto={b.texto} grifo={grifo} className={cn("text-sm", suave)} />
        </div>
      </section>
    );
    case "botao": return <Botao texto={b.botao_texto} url={b.botao_url} cor={corBotao || cor} utm={utm} onEvento={onEvento} onCheckout={onCheckout} ancora={b.ancora} />;
    case "vitrine": return b.vitrine ? <BlocoVitrine pagina={b.vitrine} utm={utm} onEvento={onEvento} onLead={onLead} onCheckout={onCheckout} /> : null;
  }
}

/** Abas ("o que você aprende"): uma aba por etapa, com o objetivo e as listas dela. */
/** Galeria "inclinada": faixa de celulares que corre sozinha para o lado; cada um se inclina conforme a posição (os das pontas viram e escurecem, o do meio fica reto). Dá para arrastar. */
function GaleriaInclinada({ imgs, titulo, subtitulo, suave }: { imgs: { url: string; legenda?: string }[]; titulo: React.ReactNode; subtitulo: React.ReactNode; suave: string }) {
  const n = imgs.length;
  const caixa = useRef<HTMLDivElement>(null);
  const off = useRef(0);
  const [, atualizar] = useState(0);
  const [larg, setLarg] = useState(380);
  const arrasto = useRef<{ x: number; off: number } | null>(null);
  const pausaAte = useRef(0);
  const visivel = useRef(true);
  const w = Math.min(larg * 0.36, 190);
  const passo = w * 0.8;
  const total = Math.max(n, 1) * passo;

  useEffect(() => {
    const el = caixa.current; if (!el) return;
    const ro = new ResizeObserver(() => setLarg(el.clientWidth || 380)); ro.observe(el); setLarg(el.clientWidth || 380);
    const io = new IntersectionObserver(([e]) => { visivel.current = e.isIntersecting; }); io.observe(el);
    const reduz = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, ant = performance.now();
    const quadro = (t: number) => {
      const dt = Math.min(0.05, (t - ant) / 1000); ant = t;
      if (visivel.current && !reduz && !arrasto.current && t > pausaAte.current) { off.current += 30 * dt; atualizar((v) => v + 1); }
      raf = requestAnimationFrame(quadro);
    };
    raf = requestAnimationFrame(quadro);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, []);

  const itens: React.ReactNode[] = [];
  const metade = total / 2;
  for (let i = 0; i < n; i++) {
    let x = (i * passo - off.current) % total; if (x < 0) x += total; if (x > metade) x -= total;
    if (Math.abs(x) > larg / 2 + w * 1.6) continue;
    const r = Math.max(-1, Math.min(1, x / (larg * 0.55)));
    itens.push(
      <div key={i} className="absolute top-3" style={{ width: w, left: larg / 2 + x - w / 2, zIndex: 100 - Math.round(Math.abs(x) / 4), opacity: 1 - 0.45 * Math.abs(r), transform: `translateY(${Math.abs(r) * 26}px) rotateY(${-r * 36}deg) rotateZ(${-r * 5}deg) scale(${1 - Math.abs(r) * 0.07})`, willChange: "transform" }}>
        <div className="relative rounded-[1.7rem] bg-neutral-900 p-[5px] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9),inset_0_0_0_2px_rgba(255,255,255,0.18)] ring-1 ring-white/10">
          <span aria-hidden className="absolute left-1/2 top-[9px] z-10 h-[10px] w-[38px] -translate-x-1/2 rounded-full bg-black" />
          <img src={imgs[i].url} alt={imgs[i].legenda ?? "Tela do Instalingo"} width={330} height={714} loading="lazy" draggable={false} className="h-auto w-full rounded-[1.4rem]" />
        </div>
      </div>,
    );
  }
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      {titulo && <h2 className="text-center text-2xl font-extrabold">{titulo}</h2>}
      {subtitulo && <p className={cn("-mt-2 text-center text-sm", suave)}>{subtitulo}</p>}
      <div
        ref={caixa}
        className="relative -mx-5 cursor-grab touch-pan-y select-none overflow-hidden active:cursor-grabbing"
        style={{ height: w * 2.16 + 56, perspective: "1100px" }}
        onPointerDown={(e) => { arrasto.current = { x: e.clientX, off: off.current }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (arrasto.current) { off.current = arrasto.current.off - (e.clientX - arrasto.current.x); atualizar((v) => v + 1); } }}
        onPointerUp={() => { arrasto.current = null; pausaAte.current = performance.now() + 1500; }}
        onPointerCancel={() => { arrasto.current = null; pausaAte.current = performance.now() + 1500; }}
      >
        {itens}
      </div>
    </section>
  );
}

function AbasBloco({ b, cor, escuro, F, suave }: { b: Bloco; cor: string; escuro: boolean; F: (t?: string) => React.ReactNode; suave: string }) {
  const [i, setI] = useState(0);
  const abas = b.abas ?? [];
  const a = abas[Math.min(i, Math.max(0, abas.length - 1))];
  if (!a) return null;
  return (
    <section className="mx-auto max-w-2xl space-y-4">
      {b.titulo && <h2 className="text-center text-2xl font-extrabold">{F(b.titulo)}</h2>}
      {b.subtitulo && <p className={cn("-mt-2 text-center text-sm", suave)}>{F(b.subtitulo)}</p>}
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {abas.map((x, k) => (
          <button key={k} type="button" onClick={() => setI(k)} className={cn("flex min-w-[112px] shrink-0 flex-col items-center gap-0.5 rounded-2xl border px-3 py-3 text-center transition", k === i ? "border-transparent bg-white text-neutral-900 shadow-lg" : "border-white/15 bg-white/5 text-white/80")}>
            <span className="text-base font-extrabold" style={k === i ? { color: cor } : undefined}>{x.rotulo}</span>
            {x.sub && <span className="text-[11px] font-semibold opacity-80">{x.sub}</span>}
          </button>
        ))}
      </div>
      <div className="space-y-3 rounded-3xl bg-white p-4 text-neutral-900 shadow-xl">
        <h3 className="text-lg font-extrabold leading-snug">{F(a.titulo)}</h3>
        {a.objetivo && <p className="rounded-xl bg-neutral-100 p-3 text-sm leading-relaxed text-neutral-700"><strong>Objetivo:</strong> {F(a.objetivo)}</p>}
        {a.grupos.map((g, k) => (
          <div key={k} className="rounded-2xl border border-neutral-200 p-3">
            <p className="mb-2 text-sm font-extrabold">{g.titulo}</p>
            <ul className="space-y-1.5">{g.itens.map((it, j) => <li key={j} className="flex items-start gap-2 text-sm text-neutral-700"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: cor }} strokeWidth={3} />{F(it)}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}
