import test from "node:test";
import assert from "node:assert/strict";
import { leadsNovos, mensagensNovas, nadaVisto, quemComecou, vendasNovas } from "../src/lib/embaixadorAvisos.ts";

const ev = (sessao, passo, utm) => ({ sessao, tipo: "passo", passo, criado_em: "2026-11-30T20:00:00Z", utm });

test("a primeira leitura não avisa; depois só quem é novo, e robô não conta", () => {
  const v = nadaVisto();
  assert.equal(quemComecou(v, [ev("a", 2)], 2), 0);
  assert.equal(quemComecou(v, [ev("a", 3), ev("b", 1), ev("c", 2)], 2), 1);
  assert.equal(quemComecou(v, [ev("robo", 1, { utm_campaign: "Vendas+-+X" })], 1), 0);
  assert.equal(quemComecou(v, [ev("c", 4)], 2), 0);
});

test("lead novo avisa uma vez só", () => {
  const v = nadaVisto();
  assert.deepEqual(leadsNovos(v, [{ id: "1" }]), []);
  assert.deepEqual(leadsNovos(v, [{ id: "1" }, { id: "2" }]), [{ id: "2" }]);
  assert.deepEqual(leadsNovos(v, [{ id: "2" }]), []);
});

test("duas vendas iguais no mesmo dia contam as duas; reembolso não avisa", () => {
  const v = nadaVisto();
  const x = { data: "2026-11-30", tipo: "venda", produto: "P", comprador: "Ana", valor: 97, comissao: 48.5 };
  assert.deepEqual(vendasNovas(v, [x]), []);
  assert.equal(vendasNovas(v, [x, x]).length, 1);
  assert.equal(vendasNovas(v, [x, x, { ...x, tipo: "reembolso" }]).length, 0);
});

test("só avisa mensagem que chegou do contato", () => {
  const v = nadaVisto();
  const c = (ultima_em, ultima_de_mim) => ({ chave: "k", nome: "Ana", ultima_em, ultima_de_mim, ultima_texto: "oi" });
  assert.equal(mensagensNovas(v, [c(null, null)]).length, 0);
  assert.equal(mensagensNovas(v, [c("2026-11-30T20:01:00Z", true)]).length, 0);
  assert.equal(mensagensNovas(v, [c("2026-11-30T20:02:00Z", false)]).length, 1);
  assert.equal(mensagensNovas(v, [c("2026-11-30T20:02:00Z", false)]).length, 0);
});
