import type { VisualQuiz } from "./quiz";

export interface SecaoExplicada { titulo: string; abertura?: string; itens: { icone?: string; titulo: string; texto: string }[]; fecho?: string }
/** Textos e imagens próprios da oferta em vitrine; o resto vem dos campos normais da oferta. */
export interface ConfigVitrine {
  selo?: string; /** Trecho do título que ganha o degradê. */ destaque?: string; chamada?: string; preco_titulo?: string; botao_curto?: string;
  telas: { url: string; legenda?: string }[];
  /** Faixa de telas do app para arrastar para o lado (20/12/2026), logo abaixo do topo da oferta. */
  galeria?: { titulo: string; texto?: string; imagens: { url: string; legenda?: string }[] };
  /** Cores de outra marca. `a`, `b` e `claro` são "r,g,b". Sem isso, vale o degradê do Instagram. */
  cores?: { degrade?: string; a?: string; b?: string; claro?: string; forte?: string; painel?: string; barra?: string };
  /** Linha pequena da barra de compra, acima do preço. */ barra_rotulo?: string;
  /** Prova de quantidade (ex.: "+ de 36 mil usuários"): no topo da página e na tela dos planos. */ usuarios?: string;
  /** Abaixo dos planos, no pop-up: garantia em destaque, depoimentos e dúvidas. */
  depois_dos_planos?: {
    garantia?: { titulo: string; texto: string };
    depoimentos_titulo?: string; depoimentos?: { nome: string; texto: string }[];
    faq_titulo?: string; faq?: { pergunta: string; resposta: string }[];
  };
  /** Com planos, a página não mostra preço: o botão abre o pop-up (contato → boas-vindas → planos). Só a land page usa. */
  planos?: PlanoVitrine[]; /** Rótulo do botão que abre o pop-up. */ botao_planos?: string;
  /** Quadro de campanha logo acima de cada cartão de preço, no formato do "cupom aplicado": frase, nome da oferta e selo. */
  faixa?: { titulo?: string; nome: string; selo?: string };
  /** Identidade visual só da oferta (ex.: oferta escura num quiz claro). */ visual?: VisualQuiz;
  /** Seção "por que funciona", entre o vídeo e os recursos. `abertura` e `fecho` aceitam **negrito**. */
  porque?: SecaoExplicada;
  /** "Seu plano personalizado está pronto": logo abaixo do topo. `opcoes` segue a ordem das opções da pergunta `pergunta`; cada item pode ter uma imagem do app. */
  plano_personalizado?: { pergunta: string; titulo: string; abertura?: string; opcoes: { itens: { icone?: string; titulo: string; texto: string; imagem?: string }[] }[]; fecho?: string };
  /** "Como funciona o produto": mesmo formato do "por que funciona", e vem antes dele. */ como?: SecaoExplicada;
  /** `foco` = que altura da imagem mostrar no recorte, de 0 (topo) a 100. */
  recursos: { icone?: string; titulo: string; texto?: string; imagem?: string; foco?: number }[];
}
export interface PlanoVitrine {
  id: string; nome: string; /** Duração, para calcular o valor por mês. */ meses: number; /** Total do período, ex.: "R$ 97,00". */ preco: string;
  cta_url?: string; /** Ex.: "ou 12x de R$ 10,03". */ detalhe?: string; destaque?: boolean; selo?: string; /** Frase extra (ex.: bônus). */ extra?: string;
}
/** "R$ 1.297,90" → 1297.9; o que não é preço vira null. */
export function valorDoPreco(s: string): number | null {
  const limpo = s.replace(/[^0-9,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(limpo);
  return limpo && Number.isFinite(n) && n > 0 ? n : null;
}
/** Valor por mês de cada plano e quanto ele economiza (%) contra o plano mais caro por mês. */
export function compararPlanos(planos: PlanoVitrine[]) {
  const porMes = planos.map((p) => { const v = valorDoPreco(p.preco); return v && p.meses > 0 ? v / p.meses : null; });
  const maior = Math.max(0, ...porMes.map((v) => v ?? 0));
  return planos.map((p, i) => {
    const m = porMes[i];
    return { ...p, porMes: m === null ? null : `R$ ${m.toFixed(2).replace(".", ",")}`, economia: m === null || !maior ? 0 : Math.round((1 - m / maior) * 100) };
  });
}
export interface ContatoVitrine { nome: string; email: string; whatsapp: string }
/** Primeiro problema do contato (mesmas regras do banco), ou null se está tudo certo. */
export function erroDoContato(c: ContatoVitrine): string | null {
  if (c.nome.trim().length < 2) return "Escreva o seu nome.";
  const d = c.whatsapp.replace(/\D/g, "");
  if (d.length < 10 || d.length > 15) return "Confira o WhatsApp, com DDD.";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email.trim())) return "Confira o seu e-mail.";
  return null;
}
/** Checkouts que preenchem o formulário pelo link (conferido em 01/12: Kiwify e Eduzz aceitam name, email e phone). */
const CHECKOUTS_QUE_PREENCHEM = ["pay.kiwify.com.br", "chk.eduzz.com"];
/** Leva os dados do pop-up para o checkout. Só para esses endereços: dado de cliente não vai no link para outro site. */
export function comDadosDoComprador(url: string, c: ContatoVitrine): string {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  if (u.protocol !== "https:" || !CHECKOUTS_QUE_PREENCHEM.includes(u.hostname)) return url;
  let fone = c.whatsapp.replace(/\D/g, "");
  if (fone.length > 11 && fone.startsWith("55")) fone = fone.slice(2);   // o checkout já mostra o +55
  const dados = { name: c.nome.trim(), email: c.email.trim().toLowerCase(), phone: fone };
  for (const [k, v] of Object.entries(dados)) if (v) u.searchParams.set(k, v);
  return u.toString();
}
/** `cores` → variáveis CSS da vitrine; só entra o que foi informado. */
export const variaveisDaVitrine = (c: ConfigVitrine["cores"] = {}) => Object.fromEntries(
  ([["--ig", c.degrade], ["--ov-a", c.a], ["--ov-b", c.b], ["--ov-c", c.claro], ["--ov-forte", c.forte], ["--ov-painel", c.painel], ["--ov-barra-fundo", c.barra]] as const).filter(([, v]) => !!v),
) as Record<string, string>;
/** [antes, destaque, depois]; se o trecho não está no título, não há destaque. */
export function separarDestaque(titulo: string, destaque?: string): [string, string, string] {
  const i = destaque ? titulo.indexOf(destaque) : -1;
  return i < 0 ? [titulo, "", ""] : [titulo.slice(0, i), destaque!, titulo.slice(i + destaque!.length)];
}
/** "a **b** c" → pedaços, com o negrito marcado. */
export const negritoEmPartes = (s: string) => s.split("**").map((texto, i) => ({ texto, forte: i % 2 === 1 })).filter((p) => p.texto);
