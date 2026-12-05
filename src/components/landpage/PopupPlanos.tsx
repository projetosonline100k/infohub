// Pop-up do "Ver planos": contato → boas-vindas → planos. O contato é gravado já no primeiro passo; o plano escolhido completa a linha.
import { useRef, useState, type CSSProperties, type FormEvent, type MouseEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, ArrowUp, Check, ChevronDown, ShieldCheck, Users, X } from "lucide-react";
import { comDadosDoComprador, compararPlanos, erroDoContato, variaveisDaVitrine, type ConfigVitrine, type ContatoVitrine, type PlanoVitrine } from "@/lib/quiz/vitrine";
import "./popupPlanos.css";

export interface LeadLandpage extends ContatoVitrine { plano?: string }
export type PassoPlanos = "contato" | "boas_vindas" | "planos";

interface Props {
  aberto: boolean; fechar: () => void; produto: string; vitrine: ConfigVitrine; estilo: CSSProperties;
  contato: ContatoVitrine; mudarContato: (c: ContatoVitrine) => void; passo: PassoPlanos; irPara: (p: PassoPlanos) => void;
  /** O que aparece junto dos planos: etiqueta, frase e selos de confiança. */ rotulo?: string; chamada?: string; selos?: string[];
  /** Sem isso (prévia do editor) nada é gravado. */ onLead?: (l: LeadLandpage) => void;
  link: (url?: string) => string; aoEscolher: (ev: MouseEvent, plano: PlanoVitrine, href: string) => void;
}

export function PopupPlanos({ aberto, fechar, produto, vitrine, estilo, rotulo, chamada, selos, contato, mudarContato, passo, irPara, onLead, link, aoEscolher }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const listaDePlanos = useRef<HTMLDivElement>(null);
  const extra = vitrine.depois_dos_planos;
  const primeiroNome = contato.nome.trim().split(/\s+/)[0];
  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    const problema = erroDoContato(contato);
    setErro(problema);
    if (problema) return;
    onLead?.(contato);
    irPara("boas_vindas");
  };
  const campo = (k: keyof ContatoVitrine, rotulo: string, tipo: string, completar: string, exemplo: string) => (
    <label>{rotulo}<input type={tipo} autoComplete={completar} placeholder={exemplo} value={contato[k]} onChange={(e) => mudarContato({ ...contato, [k]: e.target.value })} /></label>
  );
  // O anual (destaque) vem primeiro; depois, do período maior para o menor.
  const planos = compararPlanos(vitrine.planos ?? []).sort((a, b) => Number(!!b.destaque) - Number(!!a.destaque) || b.meses - a.meses);
  return (
    <Dialog.Root open={aberto} onOpenChange={(a) => { if (!a) fechar(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="pp-fundo" />
        <Dialog.Content className="pp" style={{ ...estilo, ...variaveisDaVitrine(vitrine.cores) } as CSSProperties} aria-describedby={undefined}>
          <Dialog.Close className="pp-fechar" aria-label="Fechar"><X /></Dialog.Close>
          {passo === "contato" && (
            <form onSubmit={enviar} noValidate>
              <Dialog.Title>Falta pouco para ter acesso</Dialog.Title>
              <p className="pp-sub">Preencha seus dados para acessar.</p>
              {campo("nome", "Seu nome", "text", "name", "Como você se chama?")}
              {campo("whatsapp", "WhatsApp", "tel", "tel", "(11) 99999-9999")}
              {campo("email", "E-mail", "email", "email", "voce@email.com")}
              {erro && <p className="pp-erro" role="alert">{erro}</p>}
              <button type="submit" className="pp-cta">Continuar<ArrowRight /></button>
              <p className="pp-nota">Usamos seus dados para criar sua conta e falar com você sobre o {produto}.</p>
            </form>
          )}
          {passo === "boas_vindas" && (
            <div className="pp-ola">
              <span aria-hidden><Check strokeWidth={3} /></span>
              <Dialog.Title>Maravilha, {primeiroNome}! 🎉</Dialog.Title>
              <p className="pp-sub">Vamos criar a sua conta no {produto}. Agora é só escolher o seu plano.</p>
              <button type="button" className="pp-cta" onClick={() => irPara("planos")}>Escolher meu plano<ArrowRight /></button>
            </div>
          )}
          {passo === "planos" && (
            <div>
              {rotulo && <p className="pp-rotulo">{rotulo}</p>}
              <Dialog.Title>Escolha o seu plano</Dialog.Title>
              {vitrine.usuarios && <p className="pp-usuarios"><Users aria-hidden />{vitrine.usuarios}</p>}
              {chamada && <p className="pp-sub">{chamada}</p>}
              {vitrine.faixa && (
                <div className="pp-faixa">
                  {vitrine.faixa.titulo && <p>{vitrine.faixa.titulo}</p>}
                  <div><Check strokeWidth={3} /><b>{vitrine.faixa.nome}</b>{vitrine.faixa.selo && <span>{vitrine.faixa.selo}</span>}</div>
                </div>
              )}
              <div className="pp-planos" ref={listaDePlanos}>
                {planos.map((p) => {
                  const base = link(p.cta_url);
                  const href = base === "#" ? base : comDadosDoComprador(base, contato);
                  const miolo = (
                    <>
                      {p.selo && <span className="pp-selo">{p.selo}</span>}
                      <span className="pp-linha"><b>{p.nome}</b>{p.economia >= 5 && <em>Economize {p.economia}%</em>}</span>
                      <span className="pp-valor"><strong>{p.porMes ?? p.preco}</strong>{p.porMes && <small>/mês</small>}</span>
                      <span className="pp-total">{p.meses === 1 ? "Cobrado todo mês" : `${p.preco} a cada ${p.meses} meses`}{p.detalhe ? ` · ${p.detalhe}` : ""}</span>
                      {p.extra && <span className="pp-extra">{p.extra}</span>}
                      <span className="pp-escolher">{href === "#" ? "Link de compra ainda não definido" : `Quero o ${p.nome.toLowerCase()}`}</span>
                    </>
                  );
                  return href === "#"
                    ? <div key={p.id} className="pp-plano" data-destaque={!!p.destaque} data-sem-link="true">{miolo}</div>
                    : <a key={p.id} className="pp-plano" data-destaque={!!p.destaque} href={href} target="_blank" rel="noreferrer" onClick={(ev) => aoEscolher(ev, p, href)}>{miolo}</a>;
                })}
              </div>
              {!!selos?.length && <ul className="pp-selos">{selos.map((s) => <li key={s}><Check strokeWidth={3} />{s}</li>)}</ul>}
              <p className="pp-nota">A assinatura renova ao fim de cada período.</p>
              {extra?.garantia && (
                <section className="pp-garantia">
                  <ShieldCheck aria-hidden />
                  <h3>{extra.garantia.titulo}</h3>
                  <p>{extra.garantia.texto}</p>
                </section>
              )}
              {!!extra?.depoimentos?.length && (
                <section className="pp-bloco">
                  <h3>{extra.depoimentos_titulo}</h3>
                  {extra.depoimentos.map((d, i) => <figure key={i}><blockquote>“{d.texto}”</blockquote><figcaption>{d.nome}</figcaption></figure>)}
                </section>
              )}
              {!!extra?.faq?.length && (
                <section className="pp-bloco">
                  <h3>{extra.faq_titulo}</h3>
                  {extra.faq.map((q, i) => <details key={i}><summary>{q.pergunta}<ChevronDown /></summary><p>{q.resposta}</p></details>)}
                </section>
              )}
              {extra && <button type="button" className="pp-cta" onClick={() => listaDePlanos.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>Escolher meu plano<ArrowUp /></button>}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
