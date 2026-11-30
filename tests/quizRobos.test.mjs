import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/quiz/robos.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2020 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const robo = { utm_campaign: 'Vendas+-+Instalingo+-+Bloco+3|1' }, gente = { utm_campaign: 'Vendas - Instalingo - Bloco 3|1' };
const ev = (sessao, tipo, passo, utm = null) => ({ sessao, tipo, passo, utm, criado_em: '2026-11-29T10:00:00Z' });

test('robô: UTM com "+" no lugar dos espaços e sem fazer nada', () => {
  const r = m.separarRobos([
    ev('r', 'visita', 0, robo), ev('r', 'passo', 1),               // abriu a 1ª tela sozinha e sumiu
    ev('g', 'visita', 0, gente), ev('g', 'passo', 1),              // gente que saiu na 1ª tela continua contando
    ev('d', 'visita', 0), ev('d', 'passo', 1),                     // sem UTM também
    ev('v', 'visita', 0, robo), ev('v', 'passo', 1), ev('v', 'passo', 2),   // chegou com "+" mas respondeu: é gente
    ev('c', 'visita', 0, robo), ev('c', 'cta', 5),
  ]);
  assert.deepEqual(r.robos.map((x) => x.sessao), ['r']);
  assert.deepEqual([...new Set(r.limpos.map((e) => e.sessao))].sort(), ['c', 'd', 'g', 'v']);
});

test('"+" de verdade no nome (com espaços) não é robô; qualquer um dos três campos denuncia', () => {
  assert.equal(m.utmDeRobo({ utm_campaign: 'Brasil + EUA' }), false);
  assert.equal(m.utmDeRobo({ utm_term: 'TESTE+05|12' }), true);
  assert.equal(m.utmDeRobo({ utm_medium: 'Aberto+BR+Compra|12' }), true);
  assert.equal(m.utmDeRobo(null), false);
});
