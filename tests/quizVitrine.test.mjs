import test from "node:test";
import assert from "node:assert/strict";
import { separarDestaque, negritoEmPartes, valorDoPreco, compararPlanos, erroDoContato } from "../src/lib/quiz/vitrine.ts";

test("destaque divide o título em três; sem o trecho, fica inteiro", () => {
  assert.deepEqual(separarDestaque("aprenda com Reels em casa", "com Reels"), ["aprenda ", "com Reels", " em casa"]);
  assert.deepEqual(separarDestaque("aprenda", "xyz"), ["aprenda", "", ""]);
});
test("negrito", () => {
  assert.deepEqual(negritoEmPartes("a **b** c"), [{ texto: "a ", forte: false }, { texto: "b", forte: true }, { texto: " c", forte: false }]);
});

test("preço em texto vira número", () => {
  assert.equal(valorDoPreco("R$ 97,00"), 97);
  assert.equal(valorDoPreco("R$ 1.297,90"), 1297.9);
  assert.equal(valorDoPreco("R$97"), 97);
  assert.equal(valorDoPreco("a combinar"), null);
});
test("valor por mês e economia contra o plano mais caro por mês", () => {
  const r = compararPlanos([{ id: "t", nome: "T", meses: 3, preco: "R$ 39,90" }, { id: "s", nome: "S", meses: 6, preco: "R$ 77,90" }, { id: "a", nome: "A", meses: 12, preco: "R$ 97,00" }]);
  assert.deepEqual(r.map((p) => [p.porMes, p.economia]), [["R$ 13,30", 0], ["R$ 12,98", 2], ["R$ 8,08", 39]]);
});
test("contato do pop-up: mesmas regras do banco", () => {
  const ok = { nome: "Ana", whatsapp: "(11) 98888-7777", email: "ana@example.com" };
  assert.equal(erroDoContato(ok), null);
  assert.match(erroDoContato({ ...ok, nome: "A" }), /nome/);
  assert.match(erroDoContato({ ...ok, whatsapp: "9888" }), /WhatsApp/);
  assert.match(erroDoContato({ ...ok, email: "ana@" }), /e-mail/);
});
