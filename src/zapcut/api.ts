import { createClient } from "@supabase/supabase-js";

// Sem sessão: quem usa o ZapCut não tem conta no Hub. Tudo passa pelas funções zapcut_*, com o segredo do link.
const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "zapcut" },
});

export type Video = { estado: string; estilo: string | null; formato_nome?: string | null; versao: number; duracao: number | null; duracao_final: number | null; mensagem: string | null; criado_em: string };
export type Painel = {
  nome: string | null; telefone_final: string; modelo: string; numero: string | null;
  claude: { ligado: boolean; casa: boolean; final: string | null; erro: string | null };
  videos: Video[];
};

async function rpc<T>(nome: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(nome, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const publico = () => rpc<{ numero: string | null }>("zapcut_publico");
export const painel = (token: string) => rpc<Painel | null>("zapcut_painel", { p_token: token });
export const conectar = (token: string, chave: string, modelo: string) => rpc<void>("zapcut_conectar_claude", { p_token: token, p_chave: chave, p_modelo: modelo });
export const desconectar = (token: string) => rpc<void>("zapcut_desconectar_claude", { p_token: token });
