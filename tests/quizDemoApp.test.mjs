import test from "node:test";
import assert from "node:assert/strict";
import { linhaNoTempo, embaralhar, pecaCerta } from "../src/lib/quiz/demoApp.ts";

const frases = [{ linhas: [{ ini: 0, en: "a" }, { ini: 1.9, en: "b" }] }, { linhas: [{ ini: 2.9, en: "c" }] }];
test("legenda acompanha o tempo do vídeo", () => {
  assert.equal(linhaNoTempo(frases, 0).en, "a");
  assert.equal(linhaNoTempo(frases, 2).en, "b");
  assert.equal(linhaNoTempo(frases, 5).en, "c");
});
test("peças são todas mantidas e fora da ordem certa", () => {
  for (const p of [["a", "b"], ["a", "b", "c", "d"], ["a", "b", "c", "d", "e", "f"]]) {
    const e = embaralhar(p);
    assert.deepEqual([...e].sort(), [...p].sort());
    assert.notDeepEqual(e, p);
  }
});
test("só aceita a próxima peça da ordem", () => {
  assert.equal(pecaCerta(["x", "y"], 1, "y"), true);
  assert.equal(pecaCerta(["x", "y"], 0, "y"), false);
});

const { noDaTrilha, preencherJornada } = await import("../src/lib/quiz/demoApp.ts");
test("bolinhas: concluídas, atual e trancadas", () => {
  assert.deepEqual([0, 1, 2].map((i) => noDaTrilha(i, 1)), ["feito", "atual", "trancado"]);
});
test("diagnóstico usa as respostas, escolhe o foco e esconde o que não foi respondido", () => {
  const j = { foco_de: "trava", focos: ["A", "B"], diagnostico: { titulo: "t", botao: "b", linhas: [{ icone: "x", rotulo: "r", texto: "{resposta:motivo}" }, { icone: "y", rotulo: "s", texto: "Você {resposta:escuta}" }] }, trilha: {} };
  const r = preencherJornada(j, { motivo: 0, trava: 1 }, (t) => t.replace("{resposta:motivo}", "quer viajar"));
  assert.deepEqual(r.diagnostico.linhas.map((l) => l.texto), ["Quer viajar", ""]);
  assert.equal(r.diagnostico.foco, "B");
});

const { pecasDoModo, evolucao, emMinutos } = await import("../src/lib/quiz/demoApp.ts");
test("cada modo muda as peças do montar", () => {
  const m = { frase: 0, pecas: ["a", "b", "c"], pecas_facil: ["ab", "c"], extras: ["x"], glossario: {} };
  assert.deepEqual(pecasDoModo(m, "facil"), { certas: ["ab", "c"], todas: ["ab", "c"] });
  assert.deepEqual(pecasDoModo(m, "normal"), { certas: ["a", "b", "c"], todas: ["a", "b", "c"] });
  assert.deepEqual(pecasDoModo(m, "dificil"), { certas: ["a", "b", "c"], todas: ["a", "b", "c", "x"] });
});
test("só fala que entendeu mais quando a pessoa marcou mais", () => {
  assert.match(evolucao(0, 2), /entendeu mais/);
  assert.doesNotMatch(evolucao(1, 1), /entendeu mais/);
  assert.doesNotMatch(evolucao(2, 0), /entendeu mais/);
});
test("duração em texto", () => {
  assert.equal(emMinutos(10.65), "11 segundos");
  assert.equal(emMinutos(96), "1min36");
});
