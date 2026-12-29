import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const js = ts.transpileModule(fs.readFileSync('src/lib/operacao/funil.ts', 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const F = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const passo = (sessao, p, ad = 'AD01|1', criado_em = '2026-12-29T15:00:00Z') => ({ sessao, passo: p, utm: { utm_content: ad }, criado_em });
const venda = (id, tipo, produto_id, oferta_tipo, ad = 'AD01|1') => ({ transacao_id: id, tipo, data: '2026-12-29', produto_id, utm_content: ad, oferta_tipo });
const base = {
  produtos: [{ id: 'm', nome: 'Speed' }, { id: 'b', nome: 'Bump' }, { id: 'u', nome: 'Livros' }],
  passos: [passo('s1', 'pagina_abriu'), passo('s2', 'pagina_abriu', 'AD05|5'), passo('s1', 'pagina_planos'), passo('s1', 'checkout_completo'), passo('s1', 'checkout_basico'), passo('s1', 'livros_abriu')],
  vendas: [venda('t1', 'pendente', 'm', 'main'), venda('t1', 'venda', 'm', 'main'), venda('t2', 'venda', 'b', 'orderbump'), venda('t3', 'venda', 'b', null), venda('t4', 'pendente', 'u', 'upsell'), venda('t5', 'abandono', 'm', null)],
  cliques: 10, de: '2026-12-29', ate: '2026-12-29',
};
const n = (etapas) => etapas.map((e) => e.n);

test('funil principal: pessoas únicas, pedido sem contar Pix e venda em dobro, abandono fora', () => {
  const f = F.montarFunil(base);
  assert.deepEqual(n(f.principal), [10, 2, 1, 1, 1, 1]);
  assert.equal(f.principal[1].taxa, 0.2);
  assert.equal(f.principal[3].detalhe, '1 no completo · 1 no básico');
});
test('bump sem tipo herda o tipo do produto; upsell gerado e não pago não conta como compra', () => {
  const f = F.montarFunil(base);
  assert.deepEqual(f.bumps.map((b) => [b.nome, b.n]), [['Bump', 2]]);
  assert.equal(f.bumps[0].taxa, null);
  assert.deepEqual(n(f.upsells[1].etapas), [1, 0, 0, 0, 1, 0]);
});
test('filtro por criativo', () => {
  const f = F.montarFunil({ ...base, criativo: 'AD05' });
  assert.deepEqual(n(f.principal), [10, 1, 0, 0, 0, 0]);
  assert.deepEqual(F.criativosDoFunil(base.passos, base.vendas), ['AD01', 'AD05']);
});
test('sem medição as etapas das páginas ficam vazias, não zero; e não há taxa acima de 100%', () => {
  const f = F.montarFunil({ ...base, passos: [] });
  assert.deepEqual(n(f.principal), [10, null, null, null, 1, 1]);
  assert.equal(f.medindoDesde, null);
  assert.equal(F.montarFunil({ ...base, cliques: 1 }).principal[1].taxa, null);
});
