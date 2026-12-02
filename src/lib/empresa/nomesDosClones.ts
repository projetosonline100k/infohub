import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as unknown as SupabaseClient;

/** Título de cada roteiro enviado ao Core Clone, pelos 8 primeiros caracteres do id (é o que vai no nome do bruto). */
export async function nomesDosClones(clienteId: string): Promise<Map<string, string>> {
  const { data } = await db.from("clone_roteiros").select("id, titulo").eq("cliente_id", clienteId).order("criado_em", { ascending: false }).limit(500);
  return new Map(((data ?? []) as { id: string; titulo: string }[]).map((r) => [r.id.slice(0, 8).toLowerCase(), r.titulo]));
}
