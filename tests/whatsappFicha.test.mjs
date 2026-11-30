import test from "node:test";
import assert from "node:assert/strict";
import { estadoDaEntrega, mesmoTelefone, semInformacao } from "../src/lib/whatsapp/ficha.ts";

test("o telefone do quiz casa com o do WhatsApp, com e sem 55 e nono dígito", () => {
  assert.equal(mesmoTelefone("(31) 93333-4444", "553133334444"), true);
  assert.equal(mesmoTelefone("11 90000-3040", "5511900003040"), true);
  assert.equal(mesmoTelefone("(21) 90000-3040", "5511900003040"), false, "outro DDD");
  assert.equal(mesmoTelefone("", ""), false);
});
test("azul só com leitura confirmada", () => {
  assert.deepEqual([null, undefined, 0, 1, 2, 3, 4, -1].map(estadoDaEntrega), ["enviada", "enviada", "enviada", "enviada", "entregue", "lida", "lida", "falhou"]);
});

test("mensagem antiga sem confirmação não ganha risco; a recém-enviada ganha", () => {
  const agora = Date.parse("2026-11-30T15:00:00Z");
  assert.equal(semInformacao(null, "2026-11-29T10:00:00Z", agora), true);
  assert.equal(semInformacao(null, "2026-11-30T14:58:00Z", agora), false);
  assert.equal(semInformacao(1, "2026-11-29T10:00:00Z", agora), false);
  assert.equal(semInformacao(null, null, agora), false);
});
