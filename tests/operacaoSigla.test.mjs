import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const comp = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const s = await import(dataUrl(comp('src/lib/operacao/sigla.ts')));

test('sigla ignora colchetes, maiúsculas e acentos', () => {
  assert.equal(s.limparSigla(' [Crochê] '), 'croche');
  assert.equal(s.etiqueta('Croche'), '[croche]');
  assert.ok(s.temSigla('[CROCHÊ] Vestidos BR - ABO - 13,90', 'croche'));
  assert.ok(s.temSigla('Vestidos BR [croche] ABO', '[Croche]'));
});
test('sem colchetes ou sem sigla não casa', () => {
  assert.ok(!s.temSigla('Vestidos Croche BR', 'croche'));      // o nome sem [ ] não conta
  assert.ok(!s.temSigla('[dates] Casais', 'croche'));
  assert.ok(!s.temSigla('qualquer [croche]', ''));
  assert.ok(!s.temSigla(null, 'croche'));
});
const base = () => ({
  campanhas: [{ ref: 'c1', nome: '[croche] A' }, { ref: 'c2', nome: '[dates] B' }, { ref: 'c3', nome: 'Antiga' }],
  conjuntos: [{ ref: 'j1', campanha_ref: 'c1' }, { ref: 'j2', campanha_ref: 'c2' }],
  anuncios: [{ ref: 'a1', campanha_ref: 'c1' }, { ref: 'a2', campanha_ref: 'c2' }],
  insights: { campanha: [{ ref: 'c1', dia: 'd', gasto: 5 }, { ref: 'c2', dia: 'd', gasto: 7 }], conjunto: [{ ref: 'j1', dia: 'd', gasto: 5 }, { ref: 'j2', dia: 'd', gasto: 7 }], anuncio: [{ ref: 'a1', dia: 'd', gasto: 5 }, { ref: 'a2', dia: 'd', gasto: 7 }] },
});
test('filtrarPorSigla deixa só a campanha do projeto e tudo que está dentro dela', () => {
  const f = s.filtrarPorSigla(base(), 'croche');
  assert.deepEqual(f.campanhas.map((c) => c.ref), ['c1']);
  assert.deepEqual(f.conjuntos.map((c) => c.ref), ['j1']);
  assert.deepEqual(f.anuncios.map((c) => c.ref), ['a1']);
  assert.deepEqual(f.insights.campanha.map((i) => i.ref), ['c1']);
  assert.deepEqual(f.insights.anuncio.map((i) => i.ref), ['a1']);
});
test('gastoPorSigla: separa por projeto, não inventa gasto e avisa o que está sem sigla', () => {
  const camps = [{ ref: 'c1', nome: '[croche] A', conta: 'act1' }, { ref: 'c2', nome: '[dates] B', conta: 'act1' }, { ref: 'c3', nome: 'Antiga', conta: 'act1' }, { ref: 'c9', nome: 'Outra conta', conta: 'act9' }];
  const ins = [{ ref: 'c1', dia: '2026-12-24', gasto: 10 }, { ref: 'c2', dia: '2026-12-24', gasto: 4 }, { ref: 'c3', dia: '2026-12-24', gasto: 6 }, { ref: 'c1', dia: '2026-12-10', gasto: 99 }, { ref: 'c9', dia: '2026-12-24', gasto: 50 }];
  const r = s.gastoPorSigla([{ id: 'P1', sigla: 'croche', contas: ['act1'] }, { id: 'P2', sigla: 'dates', contas: ['act1'] }, { id: 'P3', sigla: 'nada', contas: ['act1'] }], camps, ins, '2026-12-24', '2026-12-24');
  assert.equal(r.porProjeto.get('P1').insights.reduce((t, i) => t + i.gasto, 0), 10);   // o dia 10 fica fora do período
  assert.equal(r.porProjeto.get('P2').insights.reduce((t, i) => t + i.gasto, 0), 4);
  assert.equal(r.porProjeto.get('P3').campanhas, 0);                                     // sigla sem campanha: a tela mostra "—"
  assert.equal(r.semSigla.gasto, 6);                                                     // c3 (sem sigla); c9 é de outra conta, não entra
  assert.deepEqual(r.semSigla.nomes, ['Antiga']);
});

test('campanha ligada à mão entra no projeto sem a sigla no nome (e some do aviso "sem sigla")', () => {
  assert.ok(s.daCampanha({ ref: 'c3', nome: 'Antiga' }, 'croche', ['c3']));
  assert.ok(!s.daCampanha({ ref: 'c3', nome: 'Antiga' }, 'croche', ['c9']));
  assert.ok(s.daCampanha({ ref: 'c3', nome: 'Antiga' }, '', ['c3']));          // projeto sem sigla, só com campanha ligada
  const f = s.filtrarPorSigla(base(), 'croche', ['c3']);
  assert.deepEqual(f.campanhas.map((c) => c.ref).sort(), ['c1', 'c3']);
  const camps = [{ ref: 'c1', nome: '[croche] A', conta: 'act1' }, { ref: 'c3', nome: 'Antiga', conta: 'act1' }];
  const ins = [{ ref: 'c1', dia: '2026-12-24', gasto: 10 }, { ref: 'c3', dia: '2026-12-24', gasto: 6 }];
  const r = s.gastoPorSigla([{ id: 'P1', sigla: 'croche', contas: ['act1'], ligadas: ['c3'] }], camps, ins, '2026-12-24', '2026-12-24');
  assert.equal(r.porProjeto.get('P1').insights.reduce((t, i) => t + i.gasto, 0), 16);
  assert.equal(r.semSigla.campanhas, 0);
});
