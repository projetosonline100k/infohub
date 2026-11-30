import test from "node:test";
import assert from "node:assert/strict";
import { separarDestaque, negritoEmPartes } from "../src/lib/quiz/vitrine.ts";

test("destaque divide o título em três; sem o trecho, fica inteiro", () => {
  assert.deepEqual(separarDestaque("aprenda com Reels em casa", "com Reels"), ["aprenda ", "com Reels", " em casa"]);
  assert.deepEqual(separarDestaque("aprenda", "xyz"), ["aprenda", "", ""]);
});
test("negrito", () => {
  assert.deepEqual(negritoEmPartes("a **b** c"), [{ texto: "a ", forte: false }, { texto: "b", forte: true }, { texto: " c", forte: false }]);
});
