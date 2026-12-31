import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const comp = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const atrib = dataUrl(comp('supabase/functions/_shared/trafegoAtribuicao.ts'));
const { decidirRecuo } = await import(dataUrl(comp('supabase/functions/_shared/recuoTrafego.ts').replace('"./trafegoAtribuicao.ts"', JSON.stringify(atrib))));

const est = { campanhas: [{ ref: '1', nome: 'ABO' }], conjuntos: [{ ref: '21', nome: 'cj', campanha_ref: '1' }], anuncios: [{ ref: '211000000', nome: 'ad', conjunto_ref: '21', campanha_ref: '1' }] };
const dono = (orcamento) => ({ nivel: 'conjunto', ref: '21', nome: 'cj', orcamento, campanha_ref: '1' });
const regra = { roas_min: 1.5, gasto_min: 20 };
const ins = (dia, gasto) => ({ campanha: [], conjunto: [{ ref: '21', dia, gasto, impressoes: 1, cliques: 1 }], anuncio: [] });
const venda = (dia, valor, i) => ({ tipo: 'venda', valor, data: dia, transacao_id: `t${i}`, utm_content: 'a|211000000' });
const rodar = (o) => decidirRecuo({ regra, hoje: '2026-12-31', donos: [dono(40)], estados: [], est, insights: ins('2026-12-31', 0), vendas: [], ...o })[0];
const vigiando = (x = {}) => [{ nivel: 'conjunto', ref: '21', nome: 'cj', verba: 40, antes: 20, aumentou_em: '2026-12-31', gasto_base: 10, ...x }];

test('primeira leitura só guarda a verba', () => {
  const d = rodar({});
  assert.equal(d.recuar, false); assert.equal(d.estado.verba, 40); assert.equal(d.estado.antes, null);
});
test('aumento passa a ser vigiado, com o gasto do momento como base', () => {
  const d = rodar({ estados: [{ nivel: 'conjunto', ref: '21', nome: 'cj', verba: 20, antes: null, aumentou_em: null, gasto_base: 0 }], insights: ins('2026-12-31', 12) });
  assert.equal(d.recuar, false); assert.equal(d.estado.antes, 20); assert.equal(d.estado.gasto_base, 12);
});
test('não julga antes de gastar R$ 20 no dia; o gasto de antes do aumento conta', () => {
  assert.equal(rodar({ estados: vigiando(), insights: ins('2026-12-31', 19) }).recuar, false);
  assert.equal(rodar({ estados: vigiando(), insights: ins('2026-12-31', 25) }).recuar, true);
});
test('ROAS abaixo de 1,5 volta para a verba de antes', () => {
  const d = rodar({ estados: vigiando(), insights: ins('2026-12-31', 40), vendas: [venda('2026-12-31', 27, 1)] });
  assert.equal(d.recuar, true); assert.equal(d.novo, 20); assert.equal(d.roas, 0.68);
});
test('ROAS de 1,5 para cima mantém o aumento', () => {
  const d = rodar({ estados: vigiando(), insights: ins('2026-12-31', 40), vendas: [venda('2026-12-31', 30, 1), venda('2026-12-31', 30, 2)] });
  assert.equal(d.recuar, false); assert.equal(d.estado.antes, 20);
});
test('o ROAS é só o do dia: venda de ontem não salva hoje', () => {
  const insights = { campanha: [], conjunto: [{ ref: '21', dia: '2026-12-30', gasto: 10, impressoes: 1, cliques: 1 }, { ref: '21', dia: '2026-12-31', gasto: 30, impressoes: 1, cliques: 1 }], anuncio: [] };
  const d = rodar({ estados: vigiando({ aumentou_em: '2026-12-30' }), insights, vendas: [venda('2026-12-30', 500, 1)] });
  assert.equal(d.recuar, true); assert.equal(d.roas, 0);
});
test('redução à mão e aumento com mais de 7 dias deixam de ser vigiados', () => {
  assert.equal(rodar({ donos: [dono(30)], estados: vigiando() }).estado.antes, null);
  assert.equal(rodar({ estados: vigiando({ aumentou_em: '2026-12-20' }), insights: ins('2026-12-31', 99) }).estado.antes, null);
});
