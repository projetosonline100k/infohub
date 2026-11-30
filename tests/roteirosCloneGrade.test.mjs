import test from "node:test";
import assert from "node:assert/strict";
import { grupoDoRoteiro, roteirosNaGrade } from "../src/lib/empresa/roteirosClone.ts";

test("roteiro em geração conta como em edição; esperando ou com erro, na fila", () => {
  for (const s of ["enviando", "gerando", "conferir", "baixando"]) assert.equal(grupoDoRoteiro(s), "edicao");
  for (const s of ["fila", "erro", "baixado"]) assert.equal(grupoDoRoteiro(s), "fila");
});

test("o mesmo vídeo não aparece duas vezes: some o roteiro baixado que já virou edição", () => {
  const linhas = [
    { id: "a5dd03eb-1111", status: "baixado" }, { id: "bbbbbbbb-2222", status: "baixado" },
    { id: "cccccccc-3333", status: "gerando" }, { id: "dddddddd-4444", status: "cancelado" },
  ];
  assert.deepEqual(roteirosNaGrade(linhas, ["Bruto clone-a5dd03eb-devore-um-desses"]).map((l) => l.id), ["bbbbbbbb-2222", "cccccccc-3333"]);
});
