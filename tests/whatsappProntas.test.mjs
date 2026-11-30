import test from "node:test";
import assert from "node:assert/strict";
import { faltaPreencher, preencher, primeiroNome } from "../src/lib/whatsapp/prontas.ts";

test("o nome vem limpo, e o do quiz tem prioridade", () => {
  assert.equal(primeiroNome(null, "🇧🇷 Fulano 🇧🇷"), "Fulano");
  assert.equal(primeiroNome("joana maria da silva", "outro"), "Joana");
  assert.equal(primeiroNome("JOSÉ PEREIRA"), "José");
  assert.equal(primeiroNome("McDonald"), "McDonald");
  assert.equal(primeiroNome("+55 21 98998-1722", "🔥", "J"), null);
});
test("preenche nome e saudação; sem nome, a marca fica e trava o envio", () => {
  const manha = new Date(2026, 10, 30, 10);
  assert.equal(preencher("{saudacao}, {nome}! {Nome}?", "Ana", manha), "Bom dia, Ana! Ana?");
  assert.equal(preencher("{saudação}!", null, new Date(2026, 10, 30, 20)), "Boa noite!");
  const sem = preencher("Oi, {nome}", null, manha);
  assert.equal(sem, "Oi, {nome}");
  assert.equal(faltaPreencher(sem), true);
  assert.equal(faltaPreencher("Oi, Ana {ok}"), false);
});
