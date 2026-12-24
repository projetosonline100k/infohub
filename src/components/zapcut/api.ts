import { supabase } from "@/integrations/supabase/client";
import type { Andamento, Evento } from "@/lib/zapcut/painel";

export async function rpc<T>(nome: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(nome as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
}

export type Formato = {
  id: string; nome: string; descricao: string; estilo: string; preferencias: Record<string, string>;
  conta_id: string | null; pessoa: string | null; ativo: boolean; ordem: number; exemplo: string | null; treinos: number;
};
export type Pessoa = {
  id: string; nome: string | null; telefone: string; claude_ligado: boolean; cerebro: string; chave_erro: string | null; criada_em: string;
  bloqueada: boolean; pausada: boolean; personalizada: boolean; videos: number; prontos: number;
  ultimo_estado: string | null; ultima_atividade: string;
};
export type PainelAdm = {
  numero: string | null; agora: string;
  servico: { quando: string; whatsapp: string; disco_livre_gb: number; disco_total_gb?: number } | null;
  resumo: { hoje: number; semana: number; prontos: number; prontos_24h: number; andando: number; erros: number };
  pessoas: Pessoa[];
};
export type Processo = Andamento & {
  id: string; conta_id: string; nome: string | null; telefone: string; criado_em: string; estilo: string | null; formato_nome: string | null;
  pedido: string; duracao: number | null; duracao_final: number | null; mensagem: string | null; resumo: string | null; nao_deu: string[] | null;
};
export type Video = Andamento & {
  id: string; estilo: string | null; pedido: string; duracao: number | null; duracao_final: number | null;
  mensagem: string | null; resumo: string | null; formato_id: string | null; formato_nome: string | null; comandos: string[] | null;
  nao_deu: string[] | null; palavras_cortadas: number; criado_em: string; da_para_refazer: boolean;
};
export type Treino = {
  id: string; formato_id: string; formato: string; video_id: string | null; texto: string; refazer: boolean;
  estado: "pendente" | "fazendo" | "feito" | "erro" | "desfeito"; resposta: string | null; mudancas: string | null; criado_em: string;
};
export type Detalhe = {
  id: string; nome: string | null; telefone: string; cerebro: string; modelo: string; claude_ligado: boolean;
  chave_final: string | null; chave_erro: string | null; bloqueada: boolean; pausada: boolean; criada_em: string;
  preferencias: Record<string, string>; notas: string; videos: Video[]; historico: { quando: string; texto: string }[];
  mensagens: { id: string; de_mim: boolean; texto: string; criada_em: string }[]; eventos: Evento[]; treinos: Treino[];
};

export const EXEMPLOS = "zapcut-exemplos";
