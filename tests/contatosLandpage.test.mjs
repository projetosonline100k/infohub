import test from "node:test";
import assert from "node:assert/strict";
import { resumoDosContatos, filtrarContatos, contatosParaPlanilha, numeroParaWhatsapp, origemDoContato } from "../src/lib/landpage/contatos.ts";

const agora = new Date(2026, 11, 1, 15);
const lista = [
  { id: "1", nome: "Ana Souza", email: "ana@example.com", whatsapp: "11988887777", plano: "Anual", utm: { utm_source: "ig", utm_campaign: "bio" }, criado_em: new Date(2026, 11, 1, 9).toISOString() },
  { id: "2", nome: "=HYPERLINK(1)", email: "b@example.com", whatsapp: "21977776666", plano: null, utm: null, criado_em: new Date(2026, 10, 30, 9).toISOString() },
];
test("resumo conta hoje e quem clicou em plano", () => {
  assert.deepEqual(resumoDosContatos(lista, agora), { total: 2, hoje: 1, comPlano: 1, semPlano: 1 });
});
test("busca por nome, e-mail ou telefone, junto com o filtro", () => {
  assert.deepEqual(filtrarContatos(lista, "souza", "todos").map((c) => c.id), ["1"]);
  assert.deepEqual(filtrarContatos(lista, "(21) 97777", "todos").map((c) => c.id), ["2"]);
  assert.deepEqual(filtrarContatos(lista, "", "sem_plano").map((c) => c.id), ["2"]);
});
test("planilha não deixa o texto do público virar fórmula", () => {
  const linhas = contatosParaPlanilha(lista).split("\n");
  assert.equal(linhas.length, 3);
  assert.equal(linhas[2].split("\t")[1], "'=HYPERLINK(1)");
});
test("origem e número do WhatsApp", () => {
  assert.equal(origemDoContato(lista[0]), "ig · bio");
  assert.equal(origemDoContato(lista[1]), "sem origem no link");
  assert.equal(numeroParaWhatsapp("11988887777"), "5511988887777");
  assert.equal(numeroParaWhatsapp("5511988887777"), "5511988887777");
});
