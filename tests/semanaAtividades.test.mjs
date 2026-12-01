import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/atividades/semana.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
const { etapaDaTarefa, mudancaDeEtapa, diaDaColuna, diaDaTarefa, situacaoDaTarefa, diasDeAtraso, inicioDaSemana, chaveDia } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const hoje = new Date(2026, 9, 24, 15, 0); // sábado, 24/10/2026
const base = { concluida: false, status: "backlog", data_vencimento: null };

test("coluna com nome de dia", () => {
  assert.equal(diaDaColuna("Terça feira"), 2);
  assert.equal(diaDaColuna("quinta-feira"), 4);
  assert.equal(diaDaColuna("SÁBADO"), 6);
  assert.equal(diaDaColuna("DOMINGO"), 0);
  assert.equal(diaDaColuna("Backlog"), null);
});

test("semana começa na segunda", () => {
  assert.equal(chaveDia(inicioDaSemana(hoje)), "2026-10-19");
  assert.equal(chaveDia(inicioDaSemana(new Date(2026, 9, 25))), "2026-10-19"); // domingo
});

test("dia da tarefa: entrega, coluna do dia, concluída", () => {
  assert.equal(diaDaTarefa({ ...base, data_vencimento: "2026-10-21" }, undefined, hoje), "2026-10-21");
  assert.equal(diaDaTarefa(base, { nome: "Terça feira", status_key: "em_progresso", eh_conclusao: false }, hoje), "2026-10-20");
  assert.equal(diaDaTarefa(base, { nome: "Domingo", status_key: "domingo", eh_conclusao: false }, hoje), "2026-10-25");
  assert.equal(diaDaTarefa(base, { nome: "Backlog", status_key: "backlog", eh_conclusao: false }, hoje), null);
  assert.equal(diaDaTarefa({ ...base, concluida: true, concluida_em: "2026-10-22T18:00:00" }, undefined, hoje), "2026-10-22");
  // Concluída antes do prazo conta no dia em que foi feita, não no da entrega.
  assert.equal(diaDaTarefa({ ...base, concluida: true, concluida_em: "2026-10-20T14:00:00", data_vencimento: "2026-10-24" }, undefined, hoje), "2026-10-20");
  assert.equal(diaDaTarefa({ ...base, concluida: true, data_vencimento: "2026-10-24" }, undefined, hoje), "2026-10-24");
});

test("situação", () => {
  const dia = { nome: "Terça feira", status_key: "em_progresso", eh_conclusao: false };
  assert.equal(situacaoDaTarefa(base, dia, hoje), "afazer"); // coluna de dia não é "em andamento"
  assert.equal(situacaoDaTarefa({ ...base, status: "em_progresso" }, { nome: "Em Execução", status_key: "em_progresso", eh_conclusao: false }, hoje), "andamento");
  assert.equal(situacaoDaTarefa({ ...base, data_vencimento: "2026-10-22" }, dia, hoje), "atrasada");
  assert.equal(situacaoDaTarefa({ ...base, data_vencimento: "2026-10-24" }, dia, hoje), "afazer");
  assert.equal(situacaoDaTarefa({ ...base, status: "revisao" }, { nome: "Revisão", status_key: "revisao", eh_conclusao: false }, hoje), "revisao");
  assert.equal(situacaoDaTarefa({ ...base, status: "revisao" }, { nome: "quarta feira", status_key: "revisao", eh_conclusao: false }, hoje), "afazer");
  assert.equal(situacaoDaTarefa({ ...base, timer_iniciado_em: "2026-10-24T10:00:00Z" }, dia, hoje), "andamento");
  assert.equal(situacaoDaTarefa({ ...base, concluida: true }, dia, hoje), "concluida");
});

test("dias de atraso", () => {
  assert.equal(diasDeAtraso({ ...base, data_vencimento: "2026-10-22" }, hoje), 2);
  assert.equal(diasDeAtraso({ ...base, data_vencimento: "2026-10-25" }, hoje), 0);
});

test("kanban geral: a etapa escolhida vale, e o atraso não tira da coluna", () => {
  const dia = { nome: "Terça feira", status_key: "em_progresso", eh_conclusao: false };
  const velha = { ...base, status: "em_progresso", data_vencimento: "2026-10-20" };
  assert.equal(etapaDaTarefa(velha, dia, hoje), "afazer");
  assert.equal(etapaDaTarefa({ ...velha, etapa: "revisao" }, dia, hoje), "revisao");
  assert.equal(etapaDaTarefa({ ...velha, etapa: "andamento" }, dia, hoje), "andamento");
  assert.equal(situacaoDaTarefa({ ...velha, etapa: "andamento" }, dia, hoje), "atrasada");
  assert.equal(etapaDaTarefa({ ...base, situacao: "concluida", etapa: "afazer" }, undefined, hoje), "afazer");
  assert.equal(etapaDaTarefa({ ...base, etapa: "andamento", concluida: true }, undefined, hoje), "concluida");
});

test("kanban geral: mover não troca a coluna do dia; concluir e reabrir trocam", () => {
  const cols = [
    { nome: "Segunda-feira", status_key: "seg", eh_conclusao: false },
    { nome: "Terça-feira", status_key: "ter", eh_conclusao: false },
    { nome: "Finalizado", status_key: "fim", eh_conclusao: true },
  ];
  const t = { ...base, status: "ter", data_vencimento: "2026-10-20" };
  assert.deepEqual(mudancaDeEtapa(t, "andamento", cols), { etapa: "andamento" });
  assert.deepEqual(mudancaDeEtapa(t, "concluida", cols), { etapa: null, concluida: true, status: "fim" });
  assert.deepEqual(mudancaDeEtapa({ ...t, status: "fim", concluida: true }, "revisao", cols), { etapa: "revisao", concluida: false, status: "ter" });
  assert.deepEqual(mudancaDeEtapa(t, "concluida", cols.slice(0, 2)), { etapa: null, concluida: true });
});
