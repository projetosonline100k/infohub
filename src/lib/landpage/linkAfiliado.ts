// Link de afiliado da land page (01/12/2026, Davi: "coloca traço Sérgio no final"): /p/<página>-<nome> abre a mesma página e marca
// tudo com aff_<nome> (visita, contato e checkout), a mesma marca de afiliado do quiz. Não precisa cadastrar nem publicar de novo.
import { comMarca, type Utm } from "../quiz/utm.ts";

/** "instalivros-oferta-sergio" → página "instalivros-oferta" e código "sergio". Só vale se o endereço inteiro não for uma página. */
export function separarAfiliado(endereco: string): { pagina: string; codigo: string } | null {
  const m = endereco.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/^(.{4,})-([a-z0-9]{3,24})$/);
  return m ? { pagina: m[1], codigo: m[2] } : null;
}
/** A marca do afiliado vale mais que a que veio no link; as outras UTMs (do anúncio, por exemplo) são mantidas. */
export const utmDoLinkDeAfiliado = (utm: Utm, codigo: string): Utm =>
  comMarca({ ...utm, utm_source: utm.utm_source ?? "afiliado", utm_medium: utm.utm_medium ?? "link" }, `aff_${codigo}`);
