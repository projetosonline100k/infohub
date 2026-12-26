import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const comp = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const atrib = dataUrl(comp('src/lib/trafego/atribuicao.ts'));
const painel = dataUrl(comp('src/lib/trafego/painel.ts').replace('"./atribuicao"', JSON.stringify(atrib)));
const g = await import(dataUrl(comp('src/lib/operacao/graficos.ts').replace('"../trafego/atribuicao"', JSON.stringify(atrib)).replace('"../trafego/painel"', JSON.stringify(painel))));
const P = await import(painel);

const AGORA = Date.parse('2026-12-26T20:00:00Z');
let n = 0;
const venda = (dia, valor) => ({ transacao_id: `t${++n}`, plataforma: 'cakto', tipo: 'venda', valor, data: dia, recebido_em: `${dia}T15:00:00Z`, produto_plataforma: 'X' });
const gasto = (dia, v) => ({ ref: 'c1', dia, gasto: v, impressoes: 100, cliques: 10 });
const entrada = (id, vendas, gastos) => ({ id, p: P.preparar(vendas, AGORA), custos: null, gastoCampanhas: gastos });

test('série: faturamento por projeto em cada dia e total somado', () => {
  const s = g.serieOperacao([
    entrada('a', [venda('2026-12-25', 17.9), venda('2026-12-26', 17.9)], [gasto('2026-12-25', 10), gasto('2026-12-26', 20)]),
    entrada('b', [venda('2026-12-26', 13.9)], []),
  ], '2026-12-25', '2026-12-26');
  assert.equal(s.length, 2);
  assert.equal(s[0].porProjeto.a, 17.9); assert.equal(s[0].porProjeto.b, 0);
  assert.ok(Math.abs(s[1].faturamento - 31.8) < 1e-9); assert.equal(s[1].vendas, 2);
});

test('série: gasto e ROAS só contam projetos com Meta (sem Meta = null, nunca zero inventado)', () => {
  const s = g.serieOperacao([entrada('b', [venda('2026-12-26', 13.9)], [])], '2026-12-26', '2026-12-26');
  assert.equal(s[0].gasto, null); assert.equal(s[0].lucro, null); assert.equal(s[0].roas, null); assert.equal(s[0].cpa, null);
  const t = g.serieOperacao([entrada('a', [venda('2026-12-26', 20)], [gasto('2026-12-26', 10)]), entrada('b', [venda('2026-12-26', 13.9)], [])], '2026-12-26', '2026-12-26');
  assert.equal(t[0].gasto, 10); assert.equal(t[0].roas, 2); assert.equal(t[0].cpa, 5);   // ROAS e CPA ignoram o projeto sem Meta
});

test('desmarcar um projeto tira ele da série', () => {
  const todos = [entrada('a', [venda('2026-12-26', 20)], []), entrada('b', [venda('2026-12-26', 10)], [])];
  const sem = g.serieOperacao(todos.filter((e) => g.ehVisivel(new Set(['b']), e.id)), '2026-12-26', '2026-12-26');
  assert.equal(sem[0].faturamento, 20); assert.deepEqual(Object.keys(sem[0].porProjeto), ['a']);
});

test('janela: hoje/ontem mostram a semana que termina no dia; 7 dias ou mais ficam como estão', () => {
  assert.deepEqual(g.janelaDoGrafico('2026-12-26', '2026-12-26'), { de: '2026-12-20', ate: '2026-12-26' });
  assert.deepEqual(g.janelaDoGrafico('2026-12-20', '2026-12-26'), { de: '2026-12-20', ate: '2026-12-26' });
});

test('cor do projeto é fixa pela lista completa', () => {
  const ids = ['x', 'y', 'z'];
  assert.equal(g.corDoProjeto(ids, 'y'), g.PALETA[1]);
  assert.equal(g.corDoProjeto(ids, 'sumiu'), g.PALETA[0]);
});

test('ranking: maior faturamento primeiro, empate por vendas', () => {
  const r = g.rankingProjetos([{ id: '1', nome: 'B', faturamento: 0, vendas: 0 }, { id: '2', nome: 'A', faturamento: 32, vendas: 2 }, { id: '3', nome: 'C', faturamento: 32, vendas: 3 }]);
  assert.deepEqual(r.map((x) => x.id), ['3', '2', '1']);
});

test('filtro: alterna, ignora lixo guardado e projeto novo nasce marcado', () => {
  const o = g.alternar(new Set(), 'a'); assert.ok(o.has('a'));
  assert.ok(!g.alternar(o, 'a').has('a'));
  assert.deepEqual([...g.lerOcultos('["a",3,"b"]')], ['a', 'b']);
  assert.equal(g.lerOcultos('{lixo').size, 0); assert.equal(g.lerOcultos(null).size, 0);
  assert.ok(g.ehVisivel(new Set(['a']), 'novo'));
});
