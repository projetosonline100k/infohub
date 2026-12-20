// Visual "plano" (30/11): quiz claro com foto no topo, opções em faixas, análise com medidor, carrossel e oferta longa em blocos.
// Só entra quando `visual.modelo === "plano"` (telas e perguntas) e `oferta.plano` (página de venda). Os outros quizzes não mudam.
import type { ElementType, ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, ShieldCheck } from "lucide-react";
import type { EstruturaQuiz, OpcaoQuiz, PerguntaQuiz, TelaQuiz } from "@/lib/quiz/quiz";
import { posicaoNaRegua, partesDoGrifo, type PlanoPagina } from "@/lib/quiz/modeloPlano";
import "./modeloPlano.css";

type Texto = (p: { caminho: string; valor?: string; mostrar?: string; as?: ElementType; className?: string }) => ReactNode;
type Base = { T: Texto; f: (s?: string) => string; editar: boolean };

const grifar = (s: string) => partesDoGrifo(s).map((p, i) => (p.grifo ? <em key={i}>{p.texto}</em> : <span key={i}>{p.texto}</span>));

export function TopoPlano({ foto, progresso, onVoltar }: { foto?: string; progresso: number; onVoltar?: () => void }) {
  return (
    <div className="qp-topo">
      {onVoltar && <button type="button" onClick={onVoltar} aria-label="Voltar" className="qp-voltar"><ArrowLeft /></button>}
      {foto && <img src={foto} alt="" draggable={false} />}
      <div className="qp-barra"><i style={{ width: `${Math.max(4, Math.min(100, progresso))}%` }} /></div>
    </div>
  );
}

/** Abertura com foto grande (`intro.capa`): título, frase, pílulas, foto com selos, botão e itens de apoio. Cabe numa tela só. */
export function CapaFoto({ intro, continuar, T, f, editar }: Base & { intro: NonNullable<EstruturaQuiz["intro"]>; continuar: ReactNode }) {
  const c = intro.capa!;
  return (
    <div className="qp-pergunta qp-capa-foto">
      <div className="qp-capa">
        <h1>{editar ? <T caminho="intro.titulo" valor={intro.titulo} /> : grifar(f(intro.titulo))}</h1>
        <T caminho="intro.subtitulo" valor={intro.subtitulo} as="p" />
      </div>
      {!!c.pilulas?.length && <div className="qp-pilulas">{c.pilulas.map((p, k) => <T key={k} caminho={`intro.capa.pilulas.${k}`} valor={p} />)}</div>}
      <div className="qp-retrato">
        <img src={c.foto} alt="" draggable={false} />
        {c.selo_titulo && <div className="qp-etiqueta"><T caminho="intro.capa.selo_titulo" valor={c.selo_titulo} as="b" /><T caminho="intro.capa.selo_texto" valor={c.selo_texto} as="small" /></div>}
        {c.balao && <T caminho="intro.capa.balao" valor={c.balao} className="qp-balao" />}
      </div>
      {c.completa && !!intro.chamada && <T caminho="intro.chamada" valor={intro.chamada} mostrar={f(intro.chamada)} as="h2" className="qp-chamada" />}
      {continuar}
      {c.completa && !!intro.rodape && <T caminho="intro.rodape" valor={intro.rodape} as="p" className="qp-sub" />}
      {!!c.checks?.length && <ul className="qp-apoio">{c.checks.map((t, k) => <li key={k}><Check strokeWidth={4} aria-hidden /><T caminho={`intro.capa.checks.${k}`} valor={t} as="em" /></li>)}</ul>}
    </div>
  );
}

/** Abertura com Reels lado a lado (`intro.reels`): título, três vídeos curtos e o botão. O do meio fica na frente. */
export function CapaReels({ intro, continuar, T, f, editar }: Base & { intro: NonNullable<EstruturaQuiz["intro"]>; continuar: ReactNode }) {
  return (
    <div className="qp-pergunta qp-reels-capa">
      <div className="qp-capa">
        <h1>{editar ? <T caminho="intro.titulo" valor={intro.titulo} /> : grifar(f(intro.titulo))}</h1>
        <T caminho="intro.subtitulo" valor={intro.subtitulo} as="p" />
      </div>
      <div className="qp-reels" aria-hidden>
        {(intro.reels ?? []).slice(0, 3).map((r, k) => (
          <figure key={k}>
            {r.video && !editar
              ? <video src={r.video} poster={r.imagem} autoPlay muted loop playsInline preload="metadata" />
              : <img src={r.imagem} alt="" draggable={false} />}
            {r.perfil && <figcaption>{r.perfil}</figcaption>}
          </figure>
        ))}
      </div>
      {(intro.chamada || editar) && <T caminho="intro.chamada" valor={intro.chamada} mostrar={f(intro.chamada)} as="h2" className="qp-chamada" />}
      {continuar}
      {(intro.rodape || editar) && <T caminho="intro.rodape" valor={intro.rodape} as="p" className="qp-sub" />}
    </div>
  );
}

export function PerguntaPlano({ q, base, marcada, marcadas, onEscolher, continuar, T, f, editar, avatar }: Base & {
  avatar?: string; q: PerguntaQuiz; base: string; marcada?: number; marcadas: number[]; onEscolher: (k: number) => void; continuar: ReactNode;
}) {
  const grade = q.estilo === "fotos";
  const abertura = !!q.cabecalho;
  const ativa = (k: number) => (q.multipla ? marcadas.includes(k) : marcada === k);
  const Marca = ({ k }: { k: number }) => q.multipla || q.botao
    ? <span className="qp-radio" data-on={ativa(k)}>{ativa(k) && <Check strokeWidth={4} />}</span>
    : <span className="qp-seta"><ChevronRight /></span>;
  const Opc = editar ? "div" : "button";
  const miolo = (o: OpcaoQuiz, k: number) => grade ? (
    <>
      {o.imagem ? <img src={o.imagem} alt="" draggable={false} /> : <span className="qp-grande" aria-hidden>{o.emoji}</span>}
      <span className="qp-legenda"><Marca k={k} /><T caminho={`${base}.opcoes.${k}.texto`} valor={o.texto} /></span>
    </>
  ) : abertura ? (
    <>
      <span className="qp-foto" aria-hidden>{o.imagem ? <img src={o.imagem} alt="" draggable={false} /> : o.emoji}</span>
      <T caminho={`${base}.opcoes.${k}.texto`} valor={o.texto} className="qp-rotulo" />
      <Marca k={k} />
    </>
  ) : (
    <>
      <Marca k={k} />
      {o.emoji && <span className="qp-emoji" aria-hidden>{o.emoji}</span>}
      <T caminho={`${base}.opcoes.${k}.texto`} valor={o.texto} className="qp-rotulo" />
    </>
  );
  return (
    <div className={q.cabecalho && grade ? "qp-pergunta qp-capa-fotos" : "qp-pergunta"}>
      {q.cabecalho && (
        <div className="qp-capa">
          <h1>{editar ? <T caminho={`${base}.cabecalho.titulo`} valor={q.cabecalho.titulo} /> : grifar(f(q.cabecalho.titulo))}</h1>
          <T caminho={`${base}.cabecalho.subtitulo`} valor={q.cabecalho.subtitulo} as="p" />
        </div>
      )}
      {avatar && !abertura ? (
        <div className="qp-fala">
          <img src={avatar} alt="" draggable={false} />
          <div className="qp-balao">
            <T caminho={`${base}.texto`} valor={q.texto} mostrar={f(q.texto)} as="h2" className="qp-titulo" />
            {(q.subtitulo || editar) && <T caminho={`${base}.subtitulo`} valor={q.subtitulo} as="p" className="qp-sub" />}
          </div>
        </div>
      ) : (<>
        <T caminho={`${base}.texto`} valor={q.texto} mostrar={f(q.texto)} as="h2" className={abertura ? "qp-chamada" : "qp-titulo"} />
        {(q.subtitulo || editar) && <T caminho={`${base}.subtitulo`} valor={q.subtitulo} as="p" className="qp-sub" />}
      </>)}
      <div className={grade ? "qp-grade" : abertura ? "qp-faixas qp-faixas-capa" : "qp-faixas"}>
        {q.opcoes.map((o, k) => (
          <Opc key={k} type={editar ? undefined : "button"} aria-pressed={editar ? undefined : ativa(k)} data-on={ativa(k)} onClick={editar ? undefined : () => onEscolher(k)}>{miolo(o, k)}</Opc>
        ))}
      </div>
      {continuar}
    </div>
  );
}

export function EspecialistaPlano({ t, base, T, f, continuar }: Base & { t: TelaQuiz; base: string; continuar: ReactNode }) {
  return (
    <div className="qp-pergunta">
      <T caminho={`${base}.titulo`} valor={t.titulo} mostrar={f(t.titulo)} as="h2" className="qp-titulo qp-rosa" />
      <div className="qp-especialista">
        {t.imagem && <img src={t.imagem} alt="" draggable={false} />}
        <T caminho={`${base}.fala`} valor={t.fala} as="h3" />
        <T caminho={`${base}.texto`} valor={t.texto} as="p" />
      </div>
      {continuar}
    </div>
  );
}

export function CarrosselPlano({ t, base, T, f, continuar }: Base & { t: TelaQuiz; base: string; continuar: ReactNode }) {
  return (
    <div className="qp-pergunta">
      <T caminho={`${base}.titulo`} valor={t.titulo} mostrar={f(t.titulo)} as="h2" className="qp-titulo" />
      <T caminho={`${base}.texto`} valor={t.texto} as="p" className="qp-sub" />
      <Galeria imagens={t.carrossel?.imagens ?? []} />
      {continuar}
    </div>
  );
}

export function Galeria({ imagens }: { imagens: { url: string; legenda?: string }[] }) {
  return (
    <div className="qp-galeria">
      {imagens.map((im, k) => (
        <figure key={k}>
          <img src={im.url} alt={im.legenda ?? "Tela do app"} loading={k ? "lazy" : undefined} draggable={false} />
          {im.legenda && <figcaption>{im.legenda}</figcaption>}
        </figure>
      ))}
    </div>
  );
}

export function AnalisePlano({ t, base, nota, teto, T, f, continuar, escolhas = {}, editar }: Base & { t: TelaQuiz; base: string; nota: number; teto: number; continuar: ReactNode; escolhas?: Record<string, number> }) {
  const a = t.analise!;
  const atual = a.niveis.findIndex((n) => nota <= n.ate);
  const i = atual < 0 ? a.niveis.length - 1 : atual;
  const pos = posicaoNaRegua(nota, teto);
  return (
    <div className="qp-pergunta">
      <T caminho={`${base}.titulo`} valor={t.titulo} mostrar={f(t.titulo)} as="h2" className="qp-titulo" />
      <div className="qp-caixa-rosa"><p>{a.rotulo_nota}</p><strong>{a.niveis[i]?.nome}</strong><small>{nota} de {teto} pontos no quiz</small></div>
      <T caminho={`${base}.analise.subtitulo`} valor={a.subtitulo} as="h3" className="qp-h3" />
      <div className="qp-niveis" style={{ gridTemplateColumns: `repeat(${a.niveis.length}, minmax(0, 1fr))` }}>
        {a.niveis.map((n, k) => <div key={k} data-on={k === i}><span aria-hidden>{n.icone}</span><b>{n.nome}</b><small>{n.descricao}</small></div>)}
      </div>
      <div className="qp-regua">
        <span className="qp-pino" style={{ left: `${pos}%` }}>Você está aqui</span>
        <div className="qp-trilho"><i style={{ left: `${pos}%` }} /></div>
        <div className="qp-pontas"><small>Começando</small><small>Avançando</small></div>
      </div>
      <T caminho={`${base}.texto`} valor={t.texto} mostrar={f(t.texto)} as="p" className="qp-texto" />
      {a.porque && (editar ? a.porque.opcoes.map((_, k) => k) : [escolhas[a.porque.pergunta]].filter((k): k is number => typeof k === "number" && !!a.porque!.opcoes[k])).map((k) => {
        const x = a.porque!.opcoes[k], c = `${base}.analise.porque.opcoes.${k}`;
        return (
          <section key={k} className="qp-porque">
            <T caminho={`${c}.titulo`} valor={x.titulo} as="h3" className="qp-h3" />
            {x.imagem && <img src={x.imagem} alt="" loading="lazy" draggable={false} />}
            <T caminho={`${c}.texto`} valor={x.texto} as="p" className="qp-texto" />
            {(x.fonte || editar) && <T caminho={`${c}.fonte`} valor={x.fonte} as="small" className="qp-fonte" />}
            <h3 className="qp-h3">{x.reforcos_titulo ?? "O que reforçar no seu treino"}</h3>
            <ul className="qp-reforcos">
              {x.reforcos.map((r, j) => (
                <li key={j}><span aria-hidden>{r.icone}</span><div><T caminho={`${c}.reforcos.${j}.titulo`} valor={r.titulo} as="b" />{(r.texto || editar) && <T caminho={`${c}.reforcos.${j}.texto`} valor={r.texto} as="small" />}</div></li>
              ))}
            </ul>
          </section>
        );
      })}
      {continuar}
    </div>
  );
}

export function OfertaPlano({ e, T, f, editar, botao, video, virada, whatsapp }: Base & {
  e: EstruturaQuiz; botao: ReactNode; video?: ReactNode; virada?: { hoje?: string; chegar?: string }; whatsapp?: ReactNode;
}) {
  const o = e.oferta!, p = o.plano as PlanoPagina, b = "oferta.plano";
  const linha = [o.preco, p.linha_preco].filter(Boolean).join(" · ");
  const Cta = () => (<div className="qp-cta">{botao}<p>{linha}</p></div>);
  const Preco = () => (
    <div className="qp-preco">
      <T caminho={`${b}.cartao.faixa`} valor={p.cartao.faixa} as="div" className="qp-preco-faixa" />
      <div className="qp-preco-corpo">
        <T caminho={`${b}.cartao.produto`} valor={p.cartao.produto} as="h4" />
        {(p.cartao.inclui ?? []).length > 0 && <ul>{p.cartao.inclui!.map((x, k) => <li key={k}><Check strokeWidth={3} /><T caminho={`${b}.cartao.inclui.${k}`} valor={x} /></li>)}</ul>}
        <div className="qp-preco-v"><T caminho="oferta.preco" valor={o.preco} as="span" /></div>
        {o.parcelas && <p className="qp-preco-p">à vista ou {o.parcelas.n}x de {o.parcelas.valor}</p>}
        <T caminho={`${b}.cartao.nota`} valor={p.cartao.nota} as="p" className="qp-preco-n" />
        {botao}
        <p className="qp-preco-l">{linha}</p>
      </div>
    </div>
  );
  const depoimentos = (o.prints ?? []).filter((x) => !!x?.imagem);
  return (
    <div className="qp-oferta">
      <T caminho={`${b}.selo`} valor={p.selo} className="qp-selo" />
      <h1>{editar ? <T caminho={`${b}.titulo`} valor={p.titulo} /> : grifar(f(p.titulo))}</h1>
      <T caminho={`${b}.subtitulo`} valor={p.subtitulo} mostrar={f(p.subtitulo ?? "")} as="p" className="qp-lead" />
      {virada?.hoje && virada.chegar && (
        <div className="qp-virada">
          <div><span aria-hidden>😕</span><p>{virada.hoje}</p><b>Antes</b></div>
          <div data-depois><span aria-hidden>🤩</span><p>{virada.chegar}</p><b>Depois</b></div>
        </div>
      )}
      <Cta />
      <T caminho={`${b}.como.titulo`} valor={p.como.titulo} as="h2" />
      <ol className="qp-passos">
        {p.como.passos.map((x, k) => <li key={k}><span aria-hidden>{k + 1}</span><div><T caminho={`${b}.como.passos.${k}.titulo`} valor={x.titulo} as="b" /><T caminho={`${b}.como.passos.${k}.texto`} valor={x.texto} as="p" /></div></li>)}
      </ol>
      <T caminho={`${b}.galeria.titulo`} valor={p.galeria?.titulo} as="p" className="qp-galeria-t" />
      <Galeria imagens={p.galeria?.imagens ?? []} />
      {video}
      <T caminho={`${b}.para_voce.titulo`} valor={p.para_voce.titulo} as="h2" />
      <ul className="qp-checks">{p.para_voce.itens.map((x, k) => <li key={k}><span aria-hidden><Check strokeWidth={4} /></span><T caminho={`${b}.para_voce.itens.${k}`} valor={x} /></li>)}</ul>
      {p.destaque && <p className="qp-destaque">{editar ? <T caminho={`${b}.destaque`} valor={p.destaque} /> : grifar(p.destaque)}</p>}
      <T caminho={`${b}.comece`} valor={p.comece} as="h2" />
      <Preco />
      {depoimentos.length > 0 && (
        <>
          <h2>{o.prints_titulo ?? "Quem fez, aprovou"}</h2>
          <Galeria imagens={depoimentos.map((x) => ({ url: x.imagem!, legenda: x.legenda }))} />
        </>
      )}
      <div className="qp-garantia"><ShieldCheck /><T caminho={`${b}.garantia_titulo`} valor={p.garantia_titulo} as="h3" /><T caminho="oferta.garantia" valor={o.garantia} as="p" /></div>
      {!!o.faq?.length && (
        <>
          <h2>Perguntas frequentes</h2>
          <div className="qp-faq">{o.faq.map((x, k) => <details key={k} open={editar || undefined}><summary><T caminho={`oferta.faq.${k}.pergunta`} valor={x.pergunta} /></summary><T caminho={`oferta.faq.${k}.resposta`} valor={x.resposta} as="p" /></details>)}</div>
        </>
      )}
      <T caminho={`${b}.garanta`} valor={p.garanta} as="h2" />
      <Preco />
      {p.fim && (
        <div className="qp-fim">
          <T caminho={`${b}.fim.titulo`} valor={p.fim.titulo} as="h2" />
          {p.fim.paragrafos.map((x, k) => <T key={k} caminho={`${b}.fim.paragrafos.${k}`} valor={x} as="p" />)}
        </div>
      )}
      <T caminho={`${b}.garanta`} valor={p.garanta} as="h2" />
      <Preco />
      {whatsapp}
    </div>
  );
}
