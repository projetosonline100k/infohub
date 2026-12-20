// Oferta em "vitrine" (30/11): o app no celular com telas reais, recursos em cartões com imagem, preço em destaque
// e botão de compra que acompanha a rolagem. Lê os mesmos campos da oferta; só entra quando existe `oferta.vitrine`.
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import { Check, ChevronDown, ShieldCheck, Users, X } from "lucide-react";
import type { EstruturaQuiz } from "@/lib/quiz/quiz";
import { negritoEmPartes, separarDestaque, variaveisDaVitrine } from "@/lib/quiz/vitrine";
import { Galeria } from "./ModeloPlano";
import "./ofertaVitrine.css";

type Texto = (p: { caminho: string; valor?: string; mostrar?: string; as?: ElementType; className?: string }) => ReactNode;

export function OfertaVitrine({ e, T, editar, botao, video, depoimentos, whatsapp, escolhas = {} }: { escolhas?: Record<string, number>; e: EstruturaQuiz; T: Texto; editar: boolean; botao: (rotulo?: string) => ReactNode; video?: ReactNode; depoimentos?: ReactNode; whatsapp?: ReactNode }) {
  const o = e.oferta!, v = o.vitrine!, b = "oferta.vitrine";
  const rico = (s?: string) => negritoEmPartes(s ?? "").map((p, i) => (p.forte ? <strong key={i}>{p.texto}</strong> : <span key={i}>{p.texto}</span>));
  const [antes, destaque, depois] = separarDestaque(o.titulo ?? "", v.destaque);
  const [tela, setTela] = useState(0);
  useEffect(() => {
    if (v.telas.length < 2) return;
    const t = window.setInterval(() => setTela((i) => (i + 1) % v.telas.length), 2600);
    return () => window.clearInterval(t);
  }, [v.telas.length]);
  // A barra de compra só aparece depois que o topo sai da tela. O observador precisa ser o da janela onde a página está (no Hub é um iframe).
  const topo = useRef<HTMLElement>(null);
  const [barra, setBarra] = useState(false);
  useEffect(() => {
    const el = topo.current;
    const Observador = (el?.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.IntersectionObserver;
    if (!el || !Observador) return;
    let passouDoTopo = false;
    const precosNaTela = new Set<Element>();
    const decidir = () => setBarra(passouDoTopo && precosNaTela.size === 0);   // com um preço (e o botão dele) à vista, a barra some
    const doTopo = new Observador(([x]) => { passouDoTopo = !x.isIntersecting && x.boundingClientRect.top < 0; decidir(); }, { threshold: 0.05 });
    const doPreco = new Observador((lista) => { for (const x of lista) { if (x.isIntersecting) precosNaTela.add(x.target); else precosNaTela.delete(x.target); } decidir(); }, { threshold: 0.35 });
    doTopo.observe(el);
    el.parentElement?.querySelectorAll(".ov-preco").forEach((n) => doPreco.observe(n));
    return () => { doTopo.disconnect(); doPreco.disconnect(); };
  }, []);
  const semPreco = !!v.planos?.length;
  const parcela = o.parcelas ? `${o.parcelas.n}x de ${o.parcelas.valor}` : o.preco;
  const rotuloPlanos = v.botao_planos ?? "Ver planos";
  const preco = () => semPreco ? <div className="ov-preco ov-so-botao">{botao(rotuloPlanos)}</div> : (
    <>
    {v.faixa && (
      <div className="ov-faixa">
        <T caminho={`${b}.faixa.titulo`} valor={v.faixa.titulo} as="p" />
        <div><Check strokeWidth={3} /><T caminho={`${b}.faixa.nome`} valor={v.faixa.nome} as="b" /><T caminho={`${b}.faixa.selo`} valor={v.faixa.selo} className="ov-faixa-selo" /></div>
      </div>
    )}
    <div className="ov-preco">
      <T caminho="oferta.preco_rotulo" valor={o.preco_rotulo} as="span" className="ov-preco-selo" />
      {o.parcelas && <small>{o.parcelas.n}x de</small>}
      <div className="ov-preco-v"><T caminho={o.parcelas ? "oferta.parcelas.valor" : "oferta.preco"} valor={o.parcelas?.valor ?? o.preco} /></div>
      <T caminho="oferta.preco_sub" valor={o.preco_sub} as="p" />
      {botao()}
      {!!o.selos?.length && <ul>{o.selos.map((s, k) => <li key={k}><Check strokeWidth={3} /><T caminho={`oferta.selos.${k}`} valor={s} /></li>)}</ul>}
    </div>
    </>
  );
  const secaoVideo = video && (
    <section className="ov-video">
      <T caminho="oferta.video.titulo" valor={o.video?.titulo ?? "Veja o app por dentro"} as="h2" />
      {video}
    </section>
  );
  return (
    <div className={cn("ov", e.visual?.skin === "claudia" && "ov-claro")} style={variaveisDaVitrine(v.cores)}>
      <header ref={topo} className="ov-topo">
        <T caminho={`${b}.selo`} valor={v.selo} className="ov-selo" />
        {v.usuarios && <p className="ov-usuarios"><Users aria-hidden /><T caminho={`${b}.usuarios`} valor={v.usuarios} /></p>}
        <h1>{editar ? <T caminho="oferta.titulo" valor={o.titulo} /> : <>{antes}<em>{destaque}</em>{depois}</>}</h1>
        <T caminho="oferta.prova_social" valor={o.prova_social} as="p" className="ov-sub" />
        {!!v.telas.length && (
          <div className="ov-palco" aria-label="Telas do app">
            {[-1, 1, 0].map((desvio) => {
              const i = (tela + desvio + v.telas.length) % v.telas.length;
              return <div key={desvio} className="ov-fone" data-lado={desvio}>{desvio === 0 ? v.telas.map((t, k) => <img key={k} src={t.url} alt={t.legenda ?? ""} data-on={k === tela} draggable={false} />) : <img src={v.telas[i].url} alt="" data-on="true" draggable={false} />}</div>;
            })}
            <span className="ov-legenda">{v.telas[tela]?.legenda}</span>
          </div>
        )}
        {/* O botão do topo leva até a garantia (não ao checkout): a pessoa vê que não há risco antes de ver o preço.
            Por isso não conta como clique de compra. */}
        {semPreco ? <div className="ov-topo-botao">{botao(rotuloPlanos)}</div> : <button type="button" className="qs-cta ov-rolar" onClick={(ev) => {
          if (editar) return;
          const pagina = ev.currentTarget.closest(".ov");
          const alvo = pagina?.querySelector(".ov-objecao") ?? pagina?.querySelector(".ov-preco");
          alvo?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}><T caminho="oferta.cta_texto" valor={o.cta_texto} /></button>}
        <p className="ov-desce"><T caminho={`${b}.chamada`} valor={v.chamada} /><ChevronDown /></p>
      </header>

      {v.plano_personalizado && (() => {
        const pp = v.plano_personalizado, k = escolhas[pp.pergunta], op = typeof k === "number" ? pp.opcoes[k] : undefined, c = `${b}.plano_personalizado`;
        if (!editar && !op) return null;
        return (editar ? pp.opcoes.map((_, i) => i) : [k as number]).map((i) => (
          <section key={i} className="ov-porque ov-plano">
            <T caminho={`${c}.titulo`} valor={pp.titulo} as="h2" />
            {pp.abertura && <p className="ov-porque-abre">{editar ? <T caminho={`${c}.abertura`} valor={pp.abertura} /> : rico(pp.abertura)}</p>}
            <ul>
              {pp.opcoes[i].itens.map((item, j) => (
                <li key={j}>
                  <i aria-hidden>{item.icone}</i>
                  <div>
                    <T caminho={`${c}.opcoes.${i}.itens.${j}.titulo`} valor={item.titulo} as="h3" />
                    <T caminho={`${c}.opcoes.${i}.itens.${j}.texto`} valor={item.texto} as="p" />
                  </div>
                  {item.imagem && <img className="ov-plano-img" src={item.imagem} alt="" loading="lazy" draggable={false} />}
                </li>
              ))}
            </ul>
            {pp.fecho && <p className="ov-porque-fecho">{editar ? <T caminho={`${c}.fecho`} valor={pp.fecho} /> : rico(pp.fecho)}</p>}
          </section>
        ));
      })()}

      {!o.video_depois_do_preco && secaoVideo}

      {v.galeria?.imagens?.length ? (
        <section className="ov-galeria">
          <T caminho={`${b}.galeria.titulo`} valor={v.galeria.titulo} as="h2" />
          {(v.galeria.texto || editar) && <T caminho={`${b}.galeria.texto`} valor={v.galeria.texto} as="p" className="ov-galeria-sub" />}
          <Galeria imagens={v.galeria.imagens} />
        </section>
      ) : null}

      {(["como", "porque"] as const).map((chave) => {
        const x = v[chave];
        if (!x) return null;
        const c = `${b}.${chave}`;
        return (
          <section key={chave} className="ov-porque">
            <T caminho={`${c}.titulo`} valor={x.titulo} as="h2" />
            {(x.abertura || editar) && <p className="ov-porque-abre">{editar ? <T caminho={`${c}.abertura`} valor={x.abertura} /> : rico(x.abertura)}</p>}
            <ul>
              {x.itens.map((item, k) => (
                <li key={k}>
                  <i aria-hidden>{item.icone}</i>
                  <div>
                    <T caminho={`${c}.itens.${k}.titulo`} valor={item.titulo} as="h3" />
                    <T caminho={`${c}.itens.${k}.texto`} valor={item.texto} as="p" />
                  </div>
                </li>
              ))}
            </ul>
            {(x.fecho || editar) && <p className="ov-porque-fecho">{editar ? <T caminho={`${c}.fecho`} valor={x.fecho} /> : rico(x.fecho)}</p>}
          </section>
        );
      })}

      <section>
        <T caminho="oferta.recebe_titulo" valor={o.recebe_titulo} as="h2" />
        <div className="ov-cartoes">
          {v.recursos.map((r, k) => (
            <article key={k} data-lado={k % 2 ? "direita" : "esquerda"}>
              {r.imagem && <div className="ov-janela"><img src={r.imagem} alt="" loading="lazy" draggable={false} style={{ objectPosition: `50% ${r.foco ?? 50}%` }} /></div>}
              <div className="ov-cartao-texto">
                <span aria-hidden>{r.icone}</span>
                <T caminho={`${b}.recursos.${k}.titulo`} valor={r.titulo} as="h3" />
                <T caminho={`${b}.recursos.${k}.texto`} valor={r.texto} as="p" />
              </div>
            </article>
          ))}
        </div>
      </section>

      {!!o.bonus?.length && (
        <section>
          <T caminho="oferta.bonus_titulo" valor={o.bonus_titulo} as="h2" />
          <div className="ov-bonus">
            {o.bonus.map((x, k) => (
              <article key={k}>
                {x.capa && <img src={x.capa} alt={`Capa: ${x.titulo}`} loading="lazy" draggable={false} />}
                <span>Bônus {k + 1}</span>
                <T caminho={`oferta.bonus.${k}.titulo`} valor={x.titulo} as="h3" />
                <T caminho={`oferta.bonus.${k}.texto`} valor={x.texto} as="p" />
              </article>
            ))}
          </div>
        </section>
      )}

      {o.comparativo?.linhas?.length ? (
        <section>
          <T caminho="oferta.comparativo.titulo" valor={o.comparativo.titulo} as="h2" />
          <div className="ov-versus">
            <div className="ov-versus-cab"><b>{o.comparativo.colunas?.comum}</b><b>{o.comparativo.colunas?.nosso}</b></div>
            {o.comparativo.linhas.map((l, k) => (
              <div key={k}><p><X strokeWidth={3} /><T caminho={`oferta.comparativo.linhas.${k}.comum`} valor={l.comum} /></p><p><Check strokeWidth={3} /><T caminho={`oferta.comparativo.linhas.${k}.nosso`} valor={l.nosso} /></p></div>
            ))}
          </div>
          <T caminho="oferta.comparativo.fecho" valor={o.comparativo.fecho} as="p" className="ov-fecho" />
        </section>
      ) : null}

      {o.objecao && (
        <section className="ov-objecao">
          <T caminho="oferta.objecao.titulo" valor={o.objecao.titulo} as="h2" />
          <p>{editar ? <T caminho="oferta.objecao.texto" valor={o.objecao.texto} /> : rico(o.objecao.texto)}</p>
          <ol>{o.objecao.passos?.map((p, k) => <li key={k}><span aria-hidden>{k + 1}</span><T caminho={`oferta.objecao.passos.${k}`} valor={p} /></li>)}</ol>
          <div><ShieldCheck /><p>{editar ? <T caminho="oferta.objecao.garantia" valor={o.objecao.garantia} /> : rico(o.objecao.garantia)}</p></div>
        </section>
      )}

      {o.prints_antes_do_preco && depoimentos}
      <section>
        {!semPreco && <T caminho={`${b}.preco_titulo`} valor={v.preco_titulo} as="h2" />}
        {preco()}
      </section>
      {o.video_depois_do_preco && secaoVideo}
      {!o.prints_antes_do_preco && depoimentos}

      {o.mentora?.foto && (
        <section className="ov-mentora">
          <img src={o.mentora.foto} alt={o.mentora.nome ?? ""} draggable={false} />
          <small>{o.mentora.rotulo}</small>
          <T caminho="oferta.mentora.titulo" valor={o.mentora.titulo} as="h2" />
          <T caminho="oferta.mentora.texto" valor={o.mentora.texto} as="p" />
          <div>{o.mentora.chips?.map((c, k) => <T key={k} caminho={`oferta.mentora.chips.${k}`} valor={c} />)}</div>
        </section>
      )}

      {!!o.faq?.length && (
        <section>
          <h2>Perguntas frequentes</h2>
          <div className="ov-faq">{o.faq.map((q, k) => <details key={k} open={editar || undefined}><summary><T caminho={`oferta.faq.${k}.pergunta`} valor={q.pergunta} /><ChevronDown /></summary><T caminho={`oferta.faq.${k}.resposta`} valor={q.resposta} as="p" /></details>)}</div>
        </section>
      )}

      <section className="ov-final">
        <T caminho="oferta.fechamento_titulo" valor={o.fechamento_titulo} as="h2" />
        <T caminho="oferta.fechamento" valor={o.fechamento} as="p" />
        {preco()}
        {!semPreco && <T caminho="oferta.garantia" valor={o.garantia} as="p" className="ov-nota" />}
      </section>
      {whatsapp}

      {/* 14/12, Davi: sem barra flutuante de compra — ela induzia o clique sem a pessoa ver os preços. */}
    </div>
  );
}
