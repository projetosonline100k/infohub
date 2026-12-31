import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const js = ts.transpileModule(fs.readFileSync('supabase/functions/_shared/protecaoTrafego.ts', 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const { decidirProtecao } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const regra = { roas_min: 1.5, gasto_min: 20, teste_reduzir: 45, teste_desligar: 60, checkout_folga: 1.5 };
const alvo = { nivel: 'conjunto', ref: '1', nome: 'cj', orcamento: 20, campanha_ref: '9' };
const n = (o) => ({ gastoTotal: 0, vendasTotal: 0, checkoutsTotal: 0, gastoHoje: 0, vendasHoje: 0, liquidoHoje: 0, ...o });
const d = (o) => decidirProtecao(regra, alvo, n(o));

test('em teste: segura até R$ 45, reduz, e só desliga com R$ 60 sem venda', () => {
  assert.equal(d({ gastoTotal: 44 }), null);
  assert.equal(d({ gastoTotal: 46 }).acao, 'reduzir'); assert.equal(d({ gastoTotal: 46 }).novo, 10);
  assert.equal(d({ gastoTotal: 61 }).acao, 'desligar');
});
test('checkout dá folga de 50% no teste', () => {
  assert.equal(d({ gastoTotal: 61, checkoutsTotal: 2 }), null);
  assert.equal(d({ gastoTotal: 91, checkoutsTotal: 2 }).acao, 'desligar');
});
test('quem já vendeu é julgado pelo dia', () => {
  assert.equal(d({ vendasTotal: 3, gastoTotal: 500, gastoHoje: 15 }), null);
  assert.equal(d({ vendasTotal: 3, gastoHoje: 30, vendasHoje: 2, liquidoHoje: 50 }), null);
  assert.equal(d({ vendasTotal: 3, gastoHoje: 30, vendasHoje: 1, liquidoHoje: 17 }).acao, 'reduzir');
  assert.equal(d({ vendasTotal: 3, gastoHoje: 46 }).acao, 'desligar');
});
