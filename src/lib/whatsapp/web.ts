// WhatsApp pelo navegador (30/11/2026): o texto vai para uma fila no banco e o servidor envia (scripts/whatsapp_web.py).
// As fotos de perfil fazem o mesmo caminho ao contrário. No app do computador nada disso é usado.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const db = () => supabase as unknown as SupabaseClient;
const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ESPERA_ENVIO_MS = 60_000;
const ESPERA_ARQUIVO_MS = 190_000;   // vídeo leva mais; o servidor desiste antes disso

/** Resolve quando o servidor enviou, com a conversa em que saiu (numa conversa nova o id pode mudar); lança o motivo quando não. `id` repetido não manda duas vezes. */
export async function enviarPelaWeb(p: { id: string; conta: string; chatId: string; texto: string; responderA?: string | null }): Promise<string> {
  await porNaFila("whatsapp_web_enviar", { p_id: p.id, p_conta: p.conta, p_chat: p.chatId, p_texto: p.texto, p_responder_a: p.responderA ?? null });
  return acompanhar(p);
}

/** Edita uma mensagem já enviada (o WhatsApp deixa por 15 minutos). Vale no navegador e no app. */
export async function editarPelaWeb(p: { id: string; conta: string; chatId: string; mensagemId: string; texto: string }): Promise<void> {
  await porNaFila("whatsapp_web_editar", { p_id: p.id, p_conta: p.conta, p_chat: p.chatId, p_mensagem: p.mensagemId, p_texto: p.texto });
  await acompanhar(p);
}

/** Mensagem pronta / arquivo de sempre. */
export interface Pronta { id: string; titulo: string; texto: string | null; arquivo_path: string | null; arquivo_nome: string | null; arquivo_tipo: string | null; arquivo_tamanho: number | null }

/** Manda o arquivo salvo, com legenda. Vale no navegador e no app: quem envia é o servidor. */
export async function enviarProntaPelaWeb(p: { id: string; conta: string; chatId: string; pronta: Pronta; legenda: string }): Promise<string> {
  let url: string | null = null;
  const caminho = p.pronta.arquivo_path ?? "";
  if (!caminho.startsWith("servidor:")) {
    const { data, error } = await supabase.storage.from("whatsapp-prontas").createSignedUrl(caminho, 900);   // vale 15 minutos
    if (error || !data) throw "Não achei o arquivo salvo. Abra as prontas e escolha o arquivo de novo.";
    url = data.signedUrl;
  }
  await porNaFila("whatsapp_web_enviar_pronta", { p_id: p.id, p_conta: p.conta, p_chat: p.chatId, p_pronta: p.pronta.id, p_legenda: p.legenda || null, p_url: url });
  return acompanhar(p, ESPERA_ARQUIVO_MS);
}

async function porNaFila(funcao: string, dados: Record<string, unknown>) {
  const { error } = await db().rpc(funcao, dados);
  if (error) throw /^(Só o dono|Só dá para|A mensagem|Muitas mensagens|Arquivo)/.test(error.message) ? error.message : "Não consegui pôr na fila. Confira a internet.";
}

async function acompanhar(p: { id: string; chatId: string }, espera = ESPERA_ENVIO_MS): Promise<string> {
  const fim = Date.now() + espera;
  while (Date.now() < fim) {
    await dormir(1000);
    const { data } = await db().from("whatsapp_saida").select("estado, erro, chat_id").eq("id", p.id).maybeSingle();
    const s = data as { estado: string; erro: string | null; chat_id?: string } | null;
    if (s?.estado === "enviado") return s.chat_id || p.chatId;
    if (s?.estado === "falhou") throw s.erro || "Não enviou";
  }
  // desistir só vale para o que o servidor ainda não pegou: assim não há mensagem "que falhou" saindo depois
  const { data } = await db().rpc("whatsapp_web_cancelar", { p_id: p.id });
  if (data === "enviado") return p.chatId;
  throw data === "falhou" ? "O servidor não respondeu. A mensagem não foi enviada." : "Não dá para saber se saiu. Confira a conversa antes de mandar de novo.";
}

// ---------------------------------------------------------------- fotos de perfil

const fotos = new Map<string, Promise<string | null>>();
const esperando = new Map<string, Map<string, (v: string | null) => void>>();   // conta → conversa → quem espera
let agendado = false;

async function buscarLote(conta: string, pedidos: Map<string, (v: string | null) => void>) {
  const faltam = new Map(pedidos);
  for (let volta = 0; volta < 8 && faltam.size; volta++) {
    if (volta) await dormir(3000);
    const { data, error } = await db().rpc("whatsapp_web_fotos", { p_conta: conta, p_chats: [...faltam.keys()] });
    if (error) break;
    for (const r of (data ?? []) as { chat_id: string; foto: string | null; pronta: boolean }[]) {
      if (!r.pronta) continue;
      faltam.get(r.chat_id)?.(r.foto ? `data:image/jpeg;base64,${r.foto}` : null);
      faltam.delete(r.chat_id);
    }
  }
  for (const [chat, ok] of faltam) { ok(null); fotos.delete(`${conta}|${chat}`); }   // não chegou: tenta de novo na próxima vez
}

function despachar() {
  agendado = false;
  for (const [conta, todos] of esperando) {
    const lista = [...todos];
    for (let i = 0; i < lista.length; i += 60) void buscarLote(conta, new Map(lista.slice(i, i + 60)));
  }
  esperando.clear();
}

/** A foto da conversa como data URL, ou null. Os pedidos que chegam juntos vão numa consulta só. */
export function fotoPelaWeb(conta: string, chatId: string): Promise<string | null> {
  const chave = `${conta}|${chatId}`;
  let p = fotos.get(chave);
  if (!p) {
    p = new Promise((ok) => {
      if (!esperando.has(conta)) esperando.set(conta, new Map());
      esperando.get(conta)!.set(chatId, ok);
      if (!agendado) { agendado = true; setTimeout(despachar, 150); }
    });
    fotos.set(chave, p);
  }
  return p;
}
