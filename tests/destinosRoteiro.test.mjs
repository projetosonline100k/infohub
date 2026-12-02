import assert from "node:assert/strict";
import test from "node:test";
import { etiquetasDosDestinos, roteiroParaPerfilDark, separarRoteiros, videosDoDocumento } from "../src/lib/conteudo/destinos.ts";

test("documento sem marcação é um vídeo só", () => {
  assert.deepEqual(videosDoDocumento("Três livros", "<p>Primeira fala.</p><p>Segunda fala.</p>"), [{ titulo: "Três livros", texto: "Primeira fala.\nSegunda fala." }]);
  assert.deepEqual(videosDoDocumento("Vazio", "<p></p>"), []);
});

test("cada Headline vira um vídeo, sem a etiqueta e com a abertura", () => {
  const r = videosDoDocumento("Lote", "<h2>Headline 1: Pare de gritar</h2><p>Corpo um.</p><h2>Headline 2</h2><p>Abertura dois.</p><p>Corpo dois.</p>");
  assert.deepEqual(r.map((v) => v.texto), ["Pare de gritar\nCorpo um.", "Abertura dois.\nCorpo dois."]);
  assert.equal(r[0].titulo, "Pare de gritar");
});

test("canal Insta insights usa a aba dele quando está escrita", () => {
  assert.equal(roteiroParaPerfilDark("Insta insights oficial", "<p>padrão</p>", { insta_insights: "<p>do canal</p>" }), "<p>do canal</p>");
  assert.equal(roteiroParaPerfilDark("Insta insights oficial", "<p>padrão</p>", { insta_insights: "<p></p>" }), "<p>padrão</p>");
  assert.equal(roteiroParaPerfilDark("Vaiviajar", "<p>padrão</p>", { insta_insights: "<p>do canal</p>" }), "<p>padrão</p>");
});

test("grade e lateral", () => {
  const c = (id, status, destinos, created_at) => ({ id, status, destinos, created_at, ordem: 0 });
  const { grade, prontos } = separarRoteiros([c("a", "roteiro", {}, "1"), c("b", "ideia", {}, "2"), c("c", "gravacao", { pronto: true }, "3"), c("d", "postado", {}, "4"), c("e", "edicao", { pronto: false }, "5")]);
  assert.deepEqual(grade.map((x) => x.id), ["e", "a"]);
  assert.deepEqual(prontos.map((x) => x.id), ["c"]);
  assert.deepEqual(etiquetasDosDestinos({ davi: { em: "2026-12-02T15:00:00Z" } }), ["Enviado ao Davi · 02/12"]);
});
