import test from "node:test";
import assert from "node:assert/strict";
import { posicaoNaRegua, partesDoGrifo } from "../src/lib/quiz/modeloPlano.ts";

test("marcador fica dentro da régua", () => {
  assert.equal(posicaoNaRegua(0, 7), 6);
  assert.equal(posicaoNaRegua(7, 7), 94);
  assert.equal(posicaoNaRegua(99, 7), 94);
  assert.equal(posicaoNaRegua(3, 0), 6);
});
test("grifo separa o trecho entre ==", () => {
  assert.deepEqual(partesDoGrifo("Treine ==10 minutos== por dia"), [{ texto: "Treine ", grifo: false }, { texto: "10 minutos", grifo: true }, { texto: " por dia", grifo: false }]);
  assert.deepEqual(partesDoGrifo(""), []);
});
