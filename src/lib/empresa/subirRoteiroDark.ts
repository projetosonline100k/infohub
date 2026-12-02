import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { mensagemParaLauro } from "./roteirosDark";

const db = supabase as unknown as SupabaseClient;

export interface PerfilParaSubir { id: string; nome: string; modo_vivo?: boolean; estilo?: unknown }
export type ResultadoSubida =
  | { ok: false }
  | { ok: true; numero: number; avisouLauro: boolean; modoVivoLigado: boolean };

/** Sobe um roteiro num perfil dark e aciona o Lauro (usado pelo calendário do Lauro e pela tela Roteiros). */
export async function subirRoteiroDark(perfil: PerfilParaSubir, roteiro: { titulo: string; texto: string; data: string | null }): Promise<ResultadoSubida> {
  const { data: criado, error } = await db.from("esteira_dark_roteiros")
    .insert({ perfil_id: perfil.id, numero: 0, titulo: roteiro.titulo.trim().slice(0, 160), texto: roteiro.texto.trim(), data_postagem: roteiro.data || null })
    .select("id, numero, titulo, data_postagem").single();
  if (error || !criado) return { ok: false };
  // O Lauro precisa do Mac (modo vivo) para produzir o vídeo: liga para este perfil (só o Davi consegue) e o aciona.
  let modoVivoLigado = true;
  if (!perfil.modo_vivo) {
    const { error: e2 } = await db.from("esteira_dark_perfis").update({ modo_vivo: true }).eq("id", perfil.id);
    modoVivoLigado = !e2;
  }
  const c = criado as { id: string; numero: number; titulo: string; data_postagem: string | null };
  const { error: e3 } = await db.from("esteira_dark_pedidos").insert({
    perfil_id: perfil.id, mensagem: mensagemParaLauro({ id: c.id, numero: c.numero, titulo: c.titulo, data_postagem: c.data_postagem }, perfil.nome),
    estilo_atual: perfil.estilo ?? {}, contexto: { perfil: perfil.nome, origem: "roteiro", roteiro_id: c.id }, historico: [],
  });
  return { ok: true, numero: c.numero, avisouLauro: !e3, modoVivoLigado };
}
