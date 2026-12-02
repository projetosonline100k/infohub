import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import ts from "typescript";

const js = (src) => "data:text/javascript;base64," + Buffer.from(ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText).toString("base64");
const dark = js(fs.readFileSync("src/lib/empresa/dashDark.ts", "utf8"));
const { nomeDoVideo, statusDaEdicao } = await import(js(fs.readFileSync("src/lib/empresa/dashDanilo.ts", "utf8").replace('from "./dashDark"', `from "${dark}"`)));

test("nome do vídeo no lugar do bruto", () => {
  const t = "Bruto clone-e9403894-coisas-que-as-criancas-ricas-aprendem-de";
  assert.equal(nomeDoVideo(t, new Map([["e9403894", "Coisas que as crianças ricas aprendem"]])), "Coisas que as crianças ricas aprendem");
  assert.equal(nomeDoVideo(t), "Coisas que as criancas ricas aprendem de…");
  assert.equal(nomeDoVideo("Bruto IMG_2106"), "IMG_2106");
  assert.equal(nomeDoVideo("Três livros"), "Três livros");
});

test("prévia pronta com o Danilo ainda trabalhando é edição", () => {
  const agora = Date.parse("2026-12-02T18:00:00Z");
  assert.equal(statusDaEdicao({ status: "revisar", preparando_desde: "2026-12-02T17:30:00Z" }, agora), "editando");
  assert.equal(statusDaEdicao({ status: "revisar", preparando_desde: null }, agora), "revisar");
  assert.equal(statusDaEdicao({ status: "revisar", preparando_desde: "2026-12-02T09:00:00Z" }, agora), "revisar");
  assert.equal(statusDaEdicao({ status: "aprovado", preparando_desde: "2026-12-02T17:30:00Z" }, agora), "aprovado");
});
