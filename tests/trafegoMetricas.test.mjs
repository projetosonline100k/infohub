import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const src = fs.readFileSync('src/lib/trafego/metricas.ts', 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const t = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const f = (v, l, c, i) => ({ visitas: v, comecaram: 0, terminaram: 0, leads: l, cliquesOferta: c, compraram: i });

test('métricas: CPC, CTR, CPM, IC e total sem média de médias', () => {
  const a = { gasto: 50, impressoes: 10000, cliques: 100, vendas: 2, faturamento: 94, funil: f(80, 10, 5, 2) };
  const b = { gasto: 50, impressoes: 5000, cliques: 25, vendas: 0, faturamento: 0, funil: f(20, 2, 1, 0) };
  assert.equal(t.METRICA.cpc.valor(a), 0.5);
  assert.equal(t.METRICA.ctr.valor(a), 0.01);
  assert.equal(t.METRICA.cpm.valor(a), 5);
  assert.equal(t.METRICA.custoIc.valor(a), 10);
  assert.equal(t.METRICA.icVenda.valor(a), 0.4);
  assert.equal(t.METRICA.cpa.valor(b), null);
  const tot = t.somarBase([a, b]);
  assert.equal(t.METRICA.cpc.valor(tot), 0.8);   // 100 ÷ 125, não a média de 0,5 e 2
  assert.equal(tot.funil.cliquesOferta, 6);
});
test('colunas salvas: ignora id inválido e repetido; vazio volta ao padrão', () => {
  assert.deepEqual(t.colunasValidas(['cpc', 'xyz', 'cpc', 'gasto']), ['cpc', 'gasto']);
  assert.deepEqual(t.colunasValidas([]), t.COLUNAS_PADRAO);
  assert.deepEqual(t.colunasValidas('lixo'), t.COLUNAS_PADRAO);
});

test('ROI de mercado: (líquido − gasto) ÷ gasto; entra uma vez nas colunas salvas, depois do ROAS', () => {
  const b = { gasto: 100, impressoes: 0, cliques: 0, vendas: 2, faturamento: 134, liquido: 116.98, funil: { visitas: 0, comecaram: 0, terminaram: 0, leads: 0, cliquesOferta: 0, compraram: 0 } };
  assert.ok(Math.abs(t.METRICA.roi.valor(b) - 0.1698) < 1e-9);
  assert.equal(t.METRICA.roi.valor({ ...b, gasto: 0 }), null);
  assert.ok(t.COLUNAS_PADRAO.includes('roi'));
  assert.deepEqual(t.incluirNova(['gasto', 'roas', 'cpc'], 'roi', 'roas'), ['gasto', 'roas', 'roi', 'cpc']);
  assert.deepEqual(t.incluirNova(['gasto'], 'roi', 'roas'), ['gasto', 'roi']);
  assert.deepEqual(t.incluirNova(['roi', 'gasto'], 'roi', 'roas'), ['roi', 'gasto']);
});
