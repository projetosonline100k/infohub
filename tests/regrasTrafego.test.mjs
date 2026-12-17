import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const comp = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const dataUrl = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const atrib = dataUrl(comp('src/lib/trafego/atribuicao.ts'));
const a = await import(atrib);
const r = await import(dataUrl(comp('src/lib/trafego/regras.ts').replace('"./atribuicao"', JSON.stringify(atrib))));

test('cópias das regras nas edge functions iguais às do app', () => {
  const sem1 = (f) => fs.readFileSync(f, 'utf8').split('\n').slice(1).join('\n');
  assert.equal(sem1('supabase/functions/_shared/trafegoAtribuicao.ts'), fs.readFileSync('src/lib/trafego/atribuicao.ts', 'utf8'), 'rode scripts/copiar-atribuicao-edge.sh');
  assert.equal(sem1('supabase/functions/_shared/regrasTrafego.ts'), fs.readFileSync('src/lib/trafego/regras.ts', 'utf8').replace('from "./atribuicao"', 'from "./trafegoAtribuicao.ts"'), 'rode scripts/copiar-atribuicao-edge.sh');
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

test('situação para a tela: sobe hoje, falta hoje, faltam dias, espera depois de mudar verba', () => {
  const vendas = dias.map((d, i) => venda(d, '111', 150, i));            // 11, 12, 13 com venda e lucro
  const insights = { campanha: ins('1', 90), conjunto: [], anuncio: [] };
  const base = { regra: { dias: 3, aumento_pct: 30 }, donos: [donos[0]], est, insights, vendas, ultimaMudanca: {} };
  // hoje = 14 (em andamento, sem gasto ainda): 12 e 13 bons -> falta só hoje
  let s = r.situacaoEscala({ ...base, hoje: '2026-12-14' })[0];
  assert.equal(s.estado, 'falta_hoje'); assert.equal(s.sequencia, 2); assert.equal(s.rodadaEm, '2026-12-15');
  // hoje = 13: 11 e 12 bons e hoje já bom -> sobe à meia-noite
  s = r.situacaoEscala({ ...base, hoje: '2026-12-13' })[0];
  assert.equal(s.estado, 'sobe_hoje'); assert.equal(s.novo, 130);
  assert.match(r.textoSituacao(s, base.regra, '2026-12-13').curto, /\+30% hoje à 00:00: R\$\s?100 → R\$\s?130/);
  // hoje = 12: só 11 bom -> faltam dias
  s = r.situacaoEscala({ ...base, hoje: '2026-12-12' })[0];
  assert.equal(s.estado, 'faltam_dias'); assert.equal(s.faltam, 1);
  // mudou a verba em 13: espera até 17 (13 + 3 + 1)
  s = r.situacaoEscala({ ...base, hoje: '2026-12-14', ultimaMudanca: { 'campanha:1': '2026-12-13T12:00:00Z' } })[0];
  assert.equal(s.estado, 'espera_mudanca'); assert.equal(s.rodadaEm, '2026-12-17');
});

test('dias rodando: primeiro dia com gasto', () => {
  const m = r.diasRodando({ campanha: [{ ref: '1', dia: '2026-12-10', gasto: 0, impressoes: 0, cliques: 0 }, { ref: '1', dia: '2026-12-11', gasto: 5, impressoes: 1, cliques: 1 }], conjunto: [], anuncio: [] }, '2026-12-14');
  assert.equal(m.get('campanha:1').dias, 4); assert.equal(m.get('campanha:1').mais, false);
});

test('conta isolada: só vendas de anúncios das campanhas escolhidas (sem UTM, outra conta e ambíguo ficam fora; reembolso herda)', () => {
  const e2 = { campanhas: [{ ref: '111000', nome: 'A' }, { ref: '222000', nome: 'B' }], conjuntos: [{ ref: '11', nome: 'c', campanha_ref: '111000' }, { ref: '22', nome: 'c2', campanha_ref: '222000' }],
    anuncios: [{ ref: '111111', nome: 'ad', conjunto_ref: '11', campanha_ref: '111000' }, { ref: '222222', nome: 'ad', conjunto_ref: '22', campanha_ref: '222000' }] };
  const v = (id, extra) => ({ tipo: 'venda', valor: 10, data: '2026-12-17', transacao_id: id, ...extra });
  const vendas = [v('a', { utm_content: 'ad|111111' }), v('b', { utm_content: 'ad|222222' }), v('c', {}), v('d', { utm_content: 'ad' }), { tipo: 'reembolso', valor: 10, data: '2026-12-17', transacao_id: 'a' }, { tipo: 'reembolso', valor: 10, data: '2026-12-17', transacao_id: 'b' }];
  const r1 = a.vendasDasCampanhas(vendas, e2, new Set(['111000']));
  assert.deepEqual(r1.map((x) => `${x.tipo}:${x.transacao_id}`), ['venda:a', 'reembolso:a']);
});
