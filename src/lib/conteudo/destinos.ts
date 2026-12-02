// Tela Roteiros (02/12/2026, Davi): o documento vai para a lateral "Pronto" e dali vira vídeo do Instalivros, vídeo dark
// ou versão do Davi. Aqui fica a parte sem React (testes: tests/destinosRoteiro.test.mjs).
import { roteirosNoDocumento, textoAdaptado } from "./roteirosNoDocumento.ts";

export const CLIENTE_INSTALIVROS = "e354f4be-8a8d-4c34-8f47-f85e5981b8d3";
/** Roteiro acima disso corre o risco de o Core Clone cortar (um de 486 palavras saiu com 33 s em 01/12). */
export const PALAVRAS_ARRISCADAS = 420;

export interface Destinos {
  pronto?: boolean;
  clone?: { em: string; quantos: number };
  dark?: { em: string; perfis: string[] };
  davi?: { em: string };
}

export const lerDestinos = (v: unknown): Destinos => (v && typeof v === "object" && !Array.isArray(v) ? (v as Destinos) : {});
export const contarPalavras = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

export interface VideoDoDocumento { titulo: string; texto: string }

const curto = (t: string) => { const l = t.replace(/\s+/g, " ").trim(); return l.length > 80 ? `${l.slice(0, 80)}…` : l; };

/** O que sai do documento: um vídeo por "Headline N" / "#N"; sem marcação, o texto todo é um vídeo só.
 *  A etiqueta ("Headline 1:") sai; a frase dela fica, porque é a abertura falada. */
export function videosDoDocumento(titulo: string, roteiro: string | null | undefined): VideoDoDocumento[] {
  const texto = textoAdaptado(roteiro);
  if (!texto.trim()) return [];
  const marcas = roteirosNoDocumento(texto);
  if (!marcas.length) return [{ titulo: curto(titulo) || curto(texto), texto: texto.trim() }];
  return marcas.map((m, i) => {
    const trecho = texto.slice(m.inicio, marcas[i + 1]?.inicio ?? texto.length);
    const quebra = trecho.indexOf("\n");
    const primeira = quebra < 0 ? trecho : trecho.slice(0, quebra);
    const abertura = primeira.replace(/^[ \t*>-]*(?:(?:headlines?|roteiros?)[ \t]*#?[ \t]*\d{1,3}|#[ \t]?\d{1,3})[ \t]*[:\-–—.)]?[ \t*_]*/i, "").replace(/[*_ \t]+$/, "");
    const corpo = [abertura, quebra < 0 ? "" : trecho.slice(quebra + 1)].map((x) => x.trim()).filter(Boolean).join("\n");
    // Texto antes da primeira marca (um aviso, uma anotação) não entra em vídeo nenhum.
    return { titulo: curto(m.titulo || (marcas.length > 1 ? `${titulo} ${m.numero}` : titulo)), texto: corpo };
  }).filter((v) => v.texto);
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O documento guarda um roteiro por perfil: o canal Insta insights usa a aba dele, quando está escrita. */
export function roteiroParaPerfilDark(nomePerfil: string, roteiro: string | null | undefined, perfis: Record<string, string> | null | undefined): string {
  const proprio = semAcento(nomePerfil).includes("insta insights") ? perfis?.insta_insights ?? "" : "";
  return proprio.replace(/<[^>]*>|&nbsp;/g, " ").trim() ? proprio : roteiro ?? "";
}

const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/** As etiquetas do cartão na lateral: o que já foi feito com o documento. */
export function etiquetasDosDestinos(d: Destinos): string[] {
  const e: string[] = [];
  if (d.clone) e.push(`Vídeo Instalivros · ${dia(d.clone.em)}`);
  if (d.dark) e.push(`Dark: ${d.dark.perfis.join(", ")} · ${dia(d.dark.em)}`);
  if (d.davi) e.push(`Enviado ao Davi · ${dia(d.davi.em)}`);
  return e;
}

export interface CardRoteiro { status: string; destinos?: unknown; ordem: number; created_at?: string }

/** Grade = documentos em produção que ainda não foram para a lateral; lateral = os "prontos". Ideias e já postados ficam no quadro. */
export function separarRoteiros<T extends CardRoteiro>(cards: T[]): { grade: T[]; prontos: T[] } {
  const novoPrimeiro = (a: T, b: T) => (b.created_at ?? "").localeCompare(a.created_at ?? "");
  const emProducao = cards.filter((c) => ["roteiro", "gravacao", "edicao"].includes(c.status));
  return {
    grade: emProducao.filter((c) => !lerDestinos(c.destinos).pronto).sort(novoPrimeiro),
    prontos: cards.filter((c) => lerDestinos(c.destinos).pronto).sort(novoPrimeiro),
  };
}
