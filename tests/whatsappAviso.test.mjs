import test from "node:test";
import assert from "node:assert/strict";
import { deveAvisar, textoDoAviso } from "../src/lib/whatsapp/aviso.ts";

const agora = Date.parse("2026-11-30T12:00:00Z");
const aberto = agora - 3_600_000;
const m = { id: "instalingo:false_1@c.us_A", conta: "instalingo", chat_id: "5511900000000@c.us", chat_nome: "Ana", eh_grupo: false, de_mim: false, tipo: "texto", texto: "oi", enviada_em: "2026-11-30T11:59:00Z" };

test("avisa mensagem nova do número do projeto", () => assert.equal(deveAvisar(m, aberto, agora), true));
test("não avisa o que é meu, grupo, status, número do Davi, mensagem velha ou de antes de o Hub abrir", () => {
  for (const x of [{ de_mim: true }, { eh_grupo: true }, { chat_id: "status@broadcast" }, { conta: "principal" }, { conta: "pessoal" }, { conta: null },
    { enviada_em: "2026-11-30T11:30:00Z" }]) assert.equal(deveAvisar({ ...m, ...x }, aberto, agora), false, JSON.stringify(x));
  assert.equal(deveAvisar(m, agora + 5_000, agora + 6_000), false, "enviada mais de 1 min antes de o Hub abrir");
});
test("o texto do aviso cobre áudio e quem não tem nome", () => {
  assert.deepEqual(textoDoAviso({ ...m, chat_nome: null, texto: null, tipo: "audio" }), { quem: "+5511900000000", corpo: "🎤 Áudio" });
});
