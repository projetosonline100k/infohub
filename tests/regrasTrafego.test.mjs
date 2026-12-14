import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const comp = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const atrib = dataUrl(comp('supabase/functions/_shared/trafegoAtribuicao.ts'));
const r = await import(dataUrl(comp('supabase/functions/_shared/regrasTrafego.ts').replace('"./trafegoAtribuicao.ts"', JSON.stringify(atrib))));

test('cópia da atribuição nas edge functions igual à do app', () => {
  const copia = fs.readFileSync('supabase/functions/_shared/trafegoAtribuicao.ts', 'utf8').split('\n').slice(1).join('\n');
  assert.equal(copia, fs.readFileSync('src/lib/trafego/atribuicao.ts', 'utf8'), 'rode scripts/copiar-atribuicao-edge.sh');
});

const est = { campanhas: [{ ref: '1', nome: 'CBO' }, { ref: '2', nome: 'ABO' }], conjuntos: [{ ref: '21', nome: 'cj', campanha_ref: '2' }], anuncios: [{ ref: '211000000', nome: 'ad', conjunto_ref: '21', campanha_ref: '2' }, { ref: '111000000', nome: 'adc', conjunto_ref: '11', campanha_ref: '1' }] };
est.conjuntos.push({ ref: '11', nome: 'cjc', campanha_ref: '1' });
const donos = r.donosDaVerba([{ ref: '1', nome: 'CBO', status: 'ACTIVE', orcamento: 100 }, { ref: '2', nome: 'ABO', status: 'ACTIVE', orcamento: null }, { ref: '3', nome: 'off', status: 'PAUSED', orcamento: 50 }],
  [{ ref: '21', nome: 'cj', campanha_ref: '2', status: 'ACTIVE', orcamento: 40 }, { ref: '11', nome: 'cjc', campanha_ref: '1', status: 'ACTIVE', orcamento: null }]);
const dias = ['2026-12-11', '2026-12-12', '2026-12-13'];
const ins = (ref, gasto) => dias.map((dia) => ({ ref, dia, gasto, impressoes: 1, cliques: 1 }));
const venda = (dia, ad, valor, i) => ({ tipo: 'venda', valor, data: dia, transacao_id: `t${ad}${i}`, utm_content: `a|${ad}000000`, liquido_centavos: valor * 100 });

test('donos da verba: CBO pela campanha, ABO pelo conjunto, pausada fora', () => {
  assert.deepEqual(donos.map((d) => `${d.nivel}:${d.ref}:${d.orcamento}`), ['campanha:1:100', 'conjunto:21:40']);
});

test('3 dias com venda e lucro sobe 30%; um dia sem lucro não sobe', () => {
  const vendas = [...dias.map((d, i) => venda(d, '111', 150, i)), ...dias.slice(0, 2).map((d, i) => venda(d, '211', 67, i)), venda(dias[2], '211', 20, 9)];
  const insights = { campanha: [...ins('1', 90), ...ins('2', 30)], conjunto: [...ins('11', 90), ...ins('21', 30)], anuncio: [] };
  const d = r.decidirEscala({ regra: { dias: 3, aumento_pct: 30 }, hoje: '2026-12-14', donos, est, insights, vendas, ultimaMudanca: {} });
  assert.equal(d[0].subir, true); assert.equal(d[0].novo, 130);
  assert.equal(d[1].subir, false); assert.match(d[1].motivo, /2026-12-13: sem lucro/);
});

test('verba mexida dentro da janela não sobe de novo; teto da regra segura', () => {
  const vendas = dias.map((d, i) => venda(d, '111', 150, i));
  const insights = { campanha: ins('1', 90), conjunto: [], anuncio: [] };
  const base = { hoje: '2026-12-14', donos: [donos[0]], est, insights, vendas };
  assert.equal(r.decidirEscala({ ...base, regra: { dias: 3, aumento_pct: 30 }, ultimaMudanca: { 'campanha:1': '2026-12-11T10:00:00Z' } })[0].subir, false);
  assert.equal(r.decidirEscala({ ...base, regra: { dias: 3, aumento_pct: 30 }, ultimaMudanca: { 'campanha:1': '2026-12-11T02:00:00Z' } })[0].subir, true);
  const t = r.decidirEscala({ ...base, regra: { dias: 3, aumento_pct: 30, teto_verba: 120 }, ultimaMudanca: {} })[0];
  assert.equal(t.novo, 120);
  assert.equal(r.decidirEscala({ ...base, donos: [{ ...donos[0], orcamento: 120 }], regra: { dias: 3, aumento_pct: 30, teto_verba: 120 }, ultimaMudanca: {} })[0].subir, false);
});
