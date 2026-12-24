import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const src = fs.readFileSync('src/lib/zapcut/painel.ts', 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const z = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const agora = Date.parse('2026-12-03T15:00:00Z');
const ha = (min) => new Date(agora - min * 60000).toISOString();
const v = (estado, extra = {}) => ({ estado, etapa: null, progresso: null, versao: 1, iniciado_em: null, atualizado_em: ha(1), ...extra });

test('cada vídeo cai numa coluna só', () => {
  assert.equal(z.grupoDe(v('erro', { versao: 3 }), agora, false), 'bug');
  assert.equal(z.grupoDe(v('editando'), agora, false), 'andamento');
  assert.equal(z.grupoDe(v('editando', { versao: 2 }), agora, false), 'ajuste');
  assert.equal(z.grupoDe(v('aguardando_estilo'), agora, false), 'esperando');
  assert.equal(z.grupoDe(v('pronto', { versao: 2 }), agora, false), 'entregue');
});
test('o que travou vira bug', () => {
  assert.equal(z.travado(v('editando', { atualizado_em: ha(10) }), agora, false), '');
  assert.match(z.travado(v('editando', { atualizado_em: ha(25) }), agora, false), /25 min/);
  assert.equal(z.travado(v('na_fila', { atualizado_em: ha(60) }), agora, false, true), '');
  assert.match(z.travado(v('na_fila', { atualizado_em: ha(60) }), agora, false, false), /fila/);
  assert.match(z.travado(v('na_fila'), agora, true), /sem sinal/);
  assert.equal(z.travado(v('aguardando_estilo', { atualizado_em: ha(500) }), agora, true), '');
  assert.equal(z.grupoDe(v('enviando', { atualizado_em: ha(30) }), agora, false), 'bug');
});
const ev = (id, etapa, min, video = 'a') => ({ id, video_id: video, tipo: 'info', texto: '', detalhe: null, etapa, criado_em: ha(min) });
const eventos = [ev(1, 'recebido', 90), ev(2, 'analisando', 80), ev(3, 'enviando', 70), ev(4, 'recebido', 10), ev(5, 'analisando', 9), ev(6, 'editando', 8), ev(7, 'renderizando', 2), ev(8, 'analisando', 1, 'b')];
test('passos da rodada atual', () => {
  const p = z.passos(v('editando', { etapa: 'renderizando' }), [...eventos].reverse(), 'a');
  assert.deepEqual(p.map((x) => x.situacao), ['feito', 'feito', 'feito', 'agora', 'falta']);
  assert.equal(p[0].quando, ha(10)); assert.equal(p[1].quando, ha(9)); assert.equal(p[4].quando, null);
  assert.deepEqual(z.passos(v('na_fila'), [ev(4, 'recebido', 1)], 'a').map((x) => x.situacao), ['feito', 'falta', 'falta', 'falta', 'falta']);
  assert.deepEqual(z.passos(v('pronto'), eventos, 'a').map((x) => x.situacao), Array(5).fill('feito'));
  assert.deepEqual(z.passos(v('erro'), eventos, 'a').map((x) => x.situacao), ['feito', 'feito', 'feito', 'erro', 'falta']);
  assert.equal(z.passos(v('editando'), [], 'a')[1].situacao, 'agora');
});
test('estimativa, relógio e filtros', () => {
  const video = v('editando', { etapa: 'renderizando', progresso: 40 });
  assert.equal(z.faltam(video, z.passos(video, eventos, 'a'), agora), 180);
  assert.equal(z.faltam({ ...video, progresso: 2 }, z.passos(video, eventos, 'a'), agora), null);
  assert.equal(z.relogio(96.7), '01:36');
  assert.equal(z.textoDoMomento(video), 'Montando o vídeo (40%)');
  const p = { id: 'x', ultima_atividade: ha(60), ultimo_estado: 'pronto' };
  assert.equal(z.passaNoFiltro(p, 'ativos', agora, new Set()), true);
  assert.equal(z.passaNoFiltro(p, 'fila', agora, new Set()), false);
  assert.equal(z.passaNoFiltro(p, 'concluidos', agora, new Set()), true);
  assert.equal(z.passaNoFiltro(p, 'concluidos', agora, new Set(['x'])), false);
});
