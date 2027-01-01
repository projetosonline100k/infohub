import { test } from "node:test";
import assert from "node:assert/strict";
import { retencao } from "../src/lib/operacao/retencao.ts";

const l = (sessao, ...passos) => passos.map((passo) => ({ sessao, passo }));

test("curva: quem ainda assistia em cada ponto", () => {
  const r = retencao([
    ...l("a", "livros_d10", "livros_s0", "livros_s5", "livros_s10", "livros_oferta", "livros_sim"),
    ...l("b", "livros_d10", "livros_s0"),
    ...l("c", "livros_d10"),
    ...l("texto", "livros_abriu", "livros_oferta", "livros_nao"),
  ]);
  assert.equal(r.abriram, 3);
  assert.equal(r.ligaramSom, 2);
  assert.equal(r.viramOferta, 1);
  assert.equal(r.sim, 1);
  assert.equal(r.nao, 0);
  assert.equal(r.oferta, 10);
  assert.deepEqual(r.curva.map((p) => [p.s, p.pessoas, p.pct]), [[0, 2, 1], [5, 1, 0.5], [10, 1, 0.5]]);
});

test("sem ninguém: curva vazia", () => {
  assert.deepEqual(retencao([]).curva, []);
});
