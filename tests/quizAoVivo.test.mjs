import test from "node:test";
import assert from "node:assert/strict";
import { juntarEventos, visitantes, haQuanto } from "../src/lib/quiz/aoVivo.ts";

const t0 = Date.parse("2026-11-26T12:00:00Z");
const ev = (sessao, tipo, passo, seg) => ({ sessao, tipo, passo, criado_em: new Date(t0 + seg * 1000).toISOString() });

test("numera pela chegada, mostra o mais novo primeiro e marca quem está ao vivo", () => {
  const eventos = [ev("a", "visita", -1, 0), ev("a", "passo", 1, 0), ev("a", "passo", 2, 20), ev("b", "visita", -1, 300), ev("b", "passo", 1, 310), ev("semvisita", "passo", 3, 5), ev("ontem", "visita", -1, -90000)];
  const l = visitantes(eventos, t0, t0 + 320_000);
  assert.deepEqual(l.map((v) => [v.sessao, v.numero, v.passo, v.aoVivo]), [["b", 2, 1, true], ["a", 1, 2, false]]);
});

test("junta eventos sem repetir e mantém a mesma lista quando nada é novo", () => {
  const base = [ev("a", "visita", -1, 0)];
  assert.equal(juntarEventos(base, [ev("a", "visita", -1, 0)]), base);
  assert.equal(juntarEventos(base, [ev("a", "passo", 1, 1), ev("a", "passo", 1, 1)]).length, 2);
});

test("tempo desde o último avanço", () => {
  assert.deepEqual([1000, 40_000, 200_000, 7_300_000].map(haQuanto), ["agora", "há 40 s", "há 3 min", "há 2 h"]);
});
