import test from "node:test";
import assert from "node:assert/strict";
import { mensagensDoFluxo, avisoAoLigar } from "../src/lib/whatsapp/automaticas.ts";

test("mensagens saem na ordem do caminho, sem os blocos soltos", () => {
  const g = {
    nos: [
      { id: "c", tipo: "midia", dados: { midia_tipo: "video", texto: "terceira" } },
      { id: "inicio", tipo: "inicio", dados: {} },
      { id: "solto", tipo: "mensagem", dados: { texto: "nunca sai" } },
      { id: "a", tipo: "mensagem", dados: { texto: " primeira " } },
      { id: "b", tipo: "esperar", dados: {} },
    ],
    ligacoes: [{ de: "inicio", saida: "proximo", para: "a" }, { de: "a", saida: "proximo", para: "b" }, { de: "b", saida: "proximo", para: "c" }, { de: "c", saida: "proximo", para: "a" }],
  };
  assert.deepEqual(mensagensDoFluxo(g), ["primeira", "[video] terceira"]);
  assert.deepEqual(mensagensDoFluxo(null), []);
});

test("o aviso de ligar o gatilho de tag fala da base inteira", () => {
  assert.match(avisoAoLigar("tag", "vip"), /inclusive quem já está na base/);
  assert.match(avisoAoLigar("lead_sem_compra"), /a partir de agora/);
  assert.match(avisoAoLigar("manual"), /não começa sozinho/);
});
