import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const comp = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const atrib = dataUrl(comp('src/lib/trafego/atribuicao.ts'));
const painel = dataUrl(comp('src/lib/trafego/painel.ts').replace('"./atribuicao"', JSON.stringify(atrib)));
const o = await import(dataUrl(comp('src/lib/operacao/resumo.ts').replace('"../trafego/atribuicao"', JSON.stringify(atrib)).replace('"../trafego/painel"', JSON.stringify(painel))));

const AGORA = Date.parse('2026-12-24T20:00:00Z');
let n = 0;
const venda = (valor, extra = {}) => ({ transacao_id: `t${++n}`, plataforma: 'cakto', tipo: 'venda', valor, data: '2026-12-24', recebido_em: '2026-12-24T15:00:00Z', produto_plataforma: 'X', ...extra });
const gasto = (v) => [{ ref: 'c1', dia: '2026-12-24', gasto: v, impressoes: 100, cliques: 10 }];
const D = '2026-12-24';

test('projeto lucrando: vendas acima do gasto', () => {
  const x = o.resumirProjeto({ id: 'a', vendas: [venda(17.9), venda(17.9), venda(17.9)], gastoCampanhas: gasto(30), custos: null }, D, D, AGORA);
  assert.equal(x.r.aprovadas, 3);
  assert.ok(Math.abs(x.r.faturamento - 53.7) < 1e-9);
  assert.equal(x.situacao, 'lucrando');
});
test('projeto no vermelho: gastou mais do que vendeu', () => {
  const x = o.resumirProjeto({ id: 'b', vendas: [venda(13.9)], gastoCampanhas: gasto(50), custos: null }, D, D, AGORA);
  assert.equal(x.situacao, 'no_vermelho');
  assert.ok(x.r.lucro < 0);
});
test('sem Meta: lucro fica null (não inventa zero) e a situação é "sem_gasto"', () => {
  const x = o.resumirProjeto({ id: 'c', vendas: [venda(13.9)], gastoCampanhas: [], custos: null }, D, D, AGORA);
  assert.equal(x.r.gasto, null); assert.equal(x.r.lucro, null); assert.equal(x.situacao, 'sem_gasto');
});
test('nada de vendas nem gasto = sem_vendas', () => {
  assert.equal(o.resumirProjeto({ id: 'd', vendas: [], gastoCampanhas: gasto(0), custos: null }, D, D, AGORA).situacao, 'sem_vendas');
});
test('reembolso entra no faturamento do projeto', () => {
  const v = venda(100);
  const x = o.resumirProjeto({ id: 'e', vendas: [v, venda(100, { tipo: 'reembolso', transacao_id: v.transacao_id })], gastoCampanhas: gasto(10), custos: null }, D, D, AGORA);
  assert.equal(x.r.faturamento, 0);
});
test('total: gasto e lucro só somam projetos com Meta', () => {
  const a = o.resumirProjeto({ id: 'a', vendas: [venda(100)], gastoCampanhas: gasto(40), custos: null }, D, D, AGORA);
  const c = o.resumirProjeto({ id: 'c', vendas: [venda(50)], gastoCampanhas: [], custos: null }, D, D, AGORA);
  const t = o.totalDaOperacao([a, c]);
  assert.equal(t.faturamento, 150);
  assert.equal(t.gasto, 40);                 // o projeto sem Meta não entra no gasto
  assert.equal(t.vendas, 2);
  assert.equal(t.lucrando, 1);
  assert.equal(o.totalDaOperacao([c]).gasto, null);
});
