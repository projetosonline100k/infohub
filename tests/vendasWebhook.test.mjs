import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../supabase/functions/vendas-webhook/interpretar.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } });
const { interpretarWebhook, diaBrasilia, liquidoCentavosCakto } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const agora = new Date('2026-10-16T02:30:00Z'); // 15/10 23:30 em Brasília

test('dia em Brasília', () => {
  assert.equal(diaBrasilia(agora), '2026-10-15');
});

test('Kiwify: compra aprovada entra no dia da aprovação, em reais', () => {
  const e = interpretarWebhook({
    order_id: 'k1', webhook_event_type: 'order_approved', order_status: 'paid',
    approved_date: '2026-10-14 10:20', Product: { product_name: 'Cinesofia' },
    Commissions: { charge_amount: 19700 },
  }, agora);
  assert.deepEqual(e, {
    plataforma: 'kiwify', transacao_id: 'k1', tipo: 'venda', valor: 197,
    data: '2026-10-14', produto_plataforma: 'Cinesofia',
  });
});

test('Kiwify: reembolso e chargeback viram reembolso; boleto gerado é pendente (funil)', () => {
  const r = interpretarWebhook({ order: { order_id: 'k1', webhook_event_type: 'order_refunded', Commissions: { charge_amount: '9700' } } }, agora);
  assert.equal(r.tipo, 'reembolso');
  assert.equal(r.valor, 97);
  assert.equal(r.data, '2026-10-15');
  assert.equal(interpretarWebhook({ order_id: 'k2', webhook_event_type: 'chargeback', Commissions: {} }, agora).tipo, 'reembolso');
  assert.equal(interpretarWebhook({ order_id: 'k3', webhook_event_type: 'billet_created', order_status: 'waiting_payment' }, agora).tipo, 'pendente');
});

test('Hotmart: aprovada usa approved_date; reembolso cai no dia de hoje; protesto ignora', () => {
  const v = interpretarWebhook({
    event: 'PURCHASE_APPROVED',
    data: { product: { name: 'Core' }, purchase: { transaction: 'HP1', approved_date: Date.parse('2026-10-13T12:00:00Z'), price: { value: 497 } } },
  }, agora);
  assert.deepEqual(v, {
    plataforma: 'hotmart', transacao_id: 'HP1', tipo: 'venda', valor: 497,
    data: '2026-10-13', produto_plataforma: 'Core',
  });
  const r = interpretarWebhook({ event: 'PURCHASE_REFUNDED', data: { purchase: { transaction: 'HP1', price: { value: 497 } } } }, agora);
  assert.equal(r.tipo, 'reembolso');
  assert.equal(r.data, '2026-10-15');
  assert.equal(interpretarWebhook({ event: 'PURCHASE_PROTEST', data: { purchase: { transaction: 'HP1' } } }, agora), null);
});

test('corpo vazio ou estranho não vira evento', () => {
  assert.equal(interpretarWebhook(null, agora), null);
  assert.equal(interpretarWebhook({}, agora), null);
});

test('Kiwify: guarda a origem (UTM) e o comprador quando vêm', () => {
  const e = interpretarWebhook({
    order_id: 'k9', webhook_event_type: 'order_approved', approved_date: '2026-10-14 10:20', Commissions: { charge_amount: 4700 },
    Customer: { full_name: 'Ana Souza', email: 'ana@x.com' }, TrackingParameters: { utm_source: 'instagram', utm_campaign: 'bio' },
    payment_method: 'pix',
  }, agora);
  assert.equal(e.utm_source, 'instagram');
  assert.equal(e.utm_campaign, 'bio');
  assert.equal(e.comprador_email, 'ana@x.com');
  assert.equal(e.metodo_pagamento, 'pix');
});

test('Hotmart: carrinho abandonado não é confundido com a Eduzz', () => {
  const e = interpretarWebhook({ event: 'PURCHASE_OUT_OF_SHOPPING_CART', creation_date: 1, data: { buyer: { email: 'b@x.com' }, product: { name: 'Core' } } }, agora);
  assert.equal(e.plataforma, 'hotmart');
  assert.equal(e.tipo, 'abandono');
});

test('Eduzz (MyEduzz, JSON): fatura paga vira venda com origem e comprador', () => {
  const e = interpretarWebhook({
    id: 'evt1', event: 'myeduzz.invoice_paid', sentDate: '2026-11-07T15:00:00Z',
    data: {
      id: 'F123', status: 'paid', paidAt: '2026-11-07T14:59:00-03:00', price: { currency: 'BRL', value: 47.9 },
      buyer: { name: 'João Lima', email: 'joao@x.com' }, items: [{ name: 'Instalivros' }],
      utm: { source: 'instagram', medium: 'stories', campaign: 'lancamento' }, paymentMethod: 'creditCard',
    },
  }, agora);
  assert.equal(e.plataforma, 'eduzz');
  assert.equal(e.transacao_id, 'F123');
  assert.equal(e.tipo, 'venda');
  assert.equal(e.valor, 47.9);
  assert.equal(e.data, '2026-11-07');
  assert.equal(e.produto_plataforma, 'Instalivros');
  assert.equal(e.comprador_email, 'joao@x.com');
  assert.equal(e.metodo_pagamento, 'creditCard');
  assert.deepEqual([e.utm_source, e.utm_medium, e.utm_campaign], ['instagram', 'stories', 'lancamento']);
});

test('Eduzz: aguardando pagamento é pendente; cancelada e reembolso; postback antigo (formulário)', () => {
  assert.equal(interpretarWebhook({ event: 'myeduzz.invoice_waiting_payment', data: { id: 'F2', items: [], price: { value: 47 } } }, agora).tipo, 'pendente');
  assert.equal(interpretarWebhook({ event: 'myeduzz.invoice_canceled', data: { id: 'F3', items: [] } }, agora).tipo, 'cancelada');
  assert.equal(interpretarWebhook({ event: 'myeduzz.invoice_refunded', data: { id: 'F4', items: [] } }, agora).tipo, 'reembolso');
  const antigo = interpretarWebhook({ trans_cod: '999', trans_status: '3', trans_value: '97,00', trans_paiddate: '2026-11-06', cus_email: 'c@x.com', utm_source: 'youtube' }, agora);
  assert.deepEqual([antigo.plataforma, antigo.tipo, antigo.valor, antigo.data, antigo.utm_source], ['eduzz', 'venda', 97, '2026-11-06', 'youtube']);
});

test('Eduzz Developer Hub: abandono do Checkout Sun e chargeback', () => {
  const a = interpretarWebhook({ id: 'e9', event: 'sun.cart_abandonment', data: { id: 'CART1', customer: { email: 'z@x.com' } } }, agora);
  assert.deepEqual([a.plataforma, a.tipo, a.transacao_id], ['eduzz', 'abandono', 'CART1']);
  assert.equal(interpretarWebhook({ event: 'myeduzz.invoice_chargeback', data: { id: 'F7' } }, agora).tipo, 'reembolso');
  assert.equal(interpretarWebhook({ event: 'myeduzz.invoice_recovering', data: { id: 'F8' } }, agora).tipo, 'pendente');
  assert.equal(interpretarWebhook({ event: 'myeduzz.invoice_expired', data: { id: 'F9' } }, agora).tipo, 'cancelada');
});

test('Eduzz real (exemplo do Developer Hub): fatura paga usa price.paid, buyer e utm; abandono usa transactionId e tracker', () => {
  const v = interpretarWebhook({ id: 'x', event: 'myeduzz.invoice_paid', data: {
    id: '12345678', utm: { source: 'instagram', campaign: 'bio' }, buyer: { name: 'Alice', email: 'alice@x.com' },
    items: [{ name: 'Widget X', price: { value: 150.75 } }], price: { paid: { value: 301.5 }, value: 320 }, paidAt: '2024-01-10T17:45:00.000Z',
    student: { name: 'Rick', email: 'rick@x.com' }, paymentMethod: 'creditCard' } }, agora);
  assert.deepEqual([v.valor, v.comprador_email, v.comprador_nome, v.utm_source, v.data, v.produto_plataforma], [301.5, 'alice@x.com', 'Alice', 'instagram', '2024-01-10', 'Widget X']);
  const a = interpretarWebhook({ event: 'sun.cart_abandonment', data: { tracker: { utmSource: 'google', utmCampaign: 'summer' },
    customer: { name: 'John', email: 'j@x.com' }, transactionId: 'T1', paymentMethod: 'creditcard' } }, agora);
  assert.deepEqual([a.tipo, a.transacao_id, a.utm_source, a.utm_campaign, a.comprador_nome], ['abandono', 'T1', 'google', 'summer', 'John']);
});

test('Eduzz nova: a UTM vem no objeto utm (source/medium/campaign/content) e o utm_content do afiliado chega até a venda', () => {
  const e = interpretarWebhook({
    event: 'myeduzz.invoice_paid', id: 'x',
    data: { id: '152', status: 'paid', utm: { source: 'afiliado', medium: 'link', campaign: 'instalivros', content: 'aff_maria1', term: null },
      buyer: { email: 'comprador@example.com', name: 'Comprador Teste' }, price: { value: 137 }, paid: { createdAt: '2026-11-12T10:00:00.000Z' } },
  }, agora);
  assert.ok(e, 'interpretou');
  assert.equal(e.utm_content, 'aff_maria1');
  assert.equal(e.utm_source, 'afiliado');
  assert.equal(e.utm_campaign, 'instalivros');
  assert.equal(e.comprador_email, 'comprador@example.com');
});

test('Eduzz com utm nulo não inventa origem', () => {
  const e = interpretarWebhook({ event: 'myeduzz.invoice_paid', id: 'y', data: { id: '1', status: 'paid', utm: null, buyer: { email: 'a@b.co' }, price: { value: 10 } } }, agora);
  assert.ok(e);
  assert.equal(e.utm_content, undefined);
});

test('Telefone do comprador (20/11): Eduzz manda buyer.cellphone; Kiwify manda Customer.mobile; sem e-mail não guarda', () => {
  const eduzz = interpretarWebhook({ event: 'myeduzz.invoice_paid', data: { id: '9', status: 'paid', buyer: { name: 'Ana', email: 'ana@x.com', cellphone: '+55 (11) 98765-4321', phone: '1133334444' }, price: { paid: { value: 39.9 } }, items: [{ name: 'Instalivros' }] } }, agora);
  assert.equal(eduzz.comprador_telefone, '+55 (11) 98765-4321');
  const kiwify = interpretarWebhook({ order_id: 'k1', webhook_event_type: 'order_approved', order_status: 'paid', Customer: { email: 'b@x.com', full_name: 'Bia', mobile: '+5511912345678' }, Commissions: { charge_amount: 1000 } }, agora);
  assert.equal(kiwify.comprador_telefone, '+5511912345678');
  const semEmail = interpretarWebhook({ order_id: 'k2', webhook_event_type: 'order_approved', order_status: 'paid', Customer: { mobile: '+5511912345678' }, Commissions: { charge_amount: 1000 } }, agora);
  assert.equal(semEmail.comprador_telefone, undefined);
});

test('Kiwify parcelado: vale o preço do produto, sem os juros do parcelamento', () => {
  const e = interpretarWebhook({ order_id: 'k9', webhook_event_type: 'order_approved', installments: 12, Commissions: { charge_amount: 8315, product_base_price: 6700 } }, agora);
  assert.equal(e.valor, 67);
  assert.equal(interpretarWebhook({ order_id: 'k8', webhook_event_type: 'order_approved', installments: 1, Commissions: { charge_amount: 6700, product_base_price: 6700 } }, agora).valor, 67);
  assert.equal(interpretarWebhook({ order_id: 'k7', webhook_event_type: 'order_refunded', installments: '12', Commissions: { charge_amount: '18244', product_base_price: '14700' } }, agora).valor, 147);
});

test('Cakto: compra aprovada (valor em reais, UTMs, comprador, dia em Brasília) e líquido = pago - taxas', () => {
  const corpo = { secret: 's', event: 'purchase_approved', data: {
    id: 'c1', refId: 'ABC', status: 'paid', amount: 13.9, baseAmount: 13.9, fees: 1.2, paymentMethod: 'pix', paidAt: '2026-12-22T02:10:00.000Z',
    customer: { name: 'Maria Silva', email: 'm@x.com', phone: '5534999999999' }, product: { id: 'p', name: '50 Vestidos de Crochê' }, offer: { name: 'Guia', price: 13.9 },
    utm_source: 'FB', utm_medium: 'Conj|123456', utm_campaign: 'Camp|654321', utm_term: 'Feed', utm_content: 'ad|111222', sck: null } };
  const e = interpretarWebhook(corpo, agora);
  assert.deepEqual(e, { plataforma: 'cakto', transacao_id: 'c1', tipo: 'venda', valor: 13.9, data: '2026-12-21', produto_plataforma: '50 Vestidos de Crochê',
    utm_source: 'FB', utm_medium: 'Conj|123456', utm_campaign: 'Camp|654321', utm_content: 'ad|111222', utm_term: 'Feed',
    comprador_email: 'm@x.com', comprador_nome: 'Maria Silva', comprador_telefone: '5534999999999', metodo_pagamento: 'pix' });
  assert.equal(liquidoCentavosCakto(corpo), 1270);
  assert.equal(liquidoCentavosCakto({ data: { amount: 10, fees: 0 } }), null);
});

test('Cakto: acréscimo pago pelo comprador (Apple Pay/parcelado) não entra: vale o preço do produto e o líquido é a parte do produtor', () => {
  const corpo = { secret: 's', event: 'purchase_approved', data: { id: 'c9', status: 'paid', amount: 14.89, baseAmount: 13.9, fees: 3.74, paymentMethod: 'applepay', paidAt: '2026-12-22T14:33:47Z',
    commissions: [{ type: 'producer', user: 'x@x.com', percentage: 100, totalAmount: 10.16 }], customer: { name: 'Y', email: 'y@x.com' }, product: { name: '50 Vestidos de Crochê' } } };
  assert.equal(interpretarWebhook(corpo, agora).valor, 13.9);
  assert.equal(liquidoCentavosCakto(corpo), 1016);
  const semComissao = { data: { amount: 14.89, baseAmount: 13.9, fees: 3.74 } };
  assert.equal(liquidoCentavosCakto(semComissao), 1016);
});

test('Cakto: reembolso, pix gerado, recusada, abandono; assinatura e eventos soltos ficam de fora; não vira Hotmart', () => {
  const d = { id: 'c2', amount: 27, customer: { name: 'A', email: 'a@x.com' }, product: { name: 'P' }, refundedAt: '2026-12-21T15:00:00Z', createdAt: '2026-12-21T12:00:00Z' };
  assert.equal(interpretarWebhook({ secret: 's', event: 'refund', data: d }, agora).tipo, 'reembolso');
  assert.equal(interpretarWebhook({ secret: 's', event: 'chargeback', data: d }, agora).tipo, 'reembolso');
  assert.equal(interpretarWebhook({ secret: 's', event: 'pix_gerado', data: d }, agora).tipo, 'pendente');
  assert.equal(interpretarWebhook({ secret: 's', event: 'purchase_refused', data: d }, agora).tipo, 'recusada');
  const ab = interpretarWebhook({ secret: 's', event: 'checkout_abandonment', data: { customerName: 'B', customerEmail: 'b@x.com', customerCellphone: '5511', product: { name: 'P' }, createdAt: '2026-12-21T12:00:00Z' } }, agora);
  assert.equal(ab.tipo, 'abandono'); assert.equal(ab.plataforma, 'cakto'); assert.equal(ab.comprador_email, 'b@x.com'); assert.equal(ab.transacao_id, 'b@x.com:2026-12-21T12:00:00Z');
  assert.equal(interpretarWebhook({ secret: 's', event: 'subscription_paused', data: d }, agora), null);
  assert.equal(interpretarWebhook({ event: 'PURCHASE_APPROVED', data: { purchase: { transaction: 'h1', price: { value: 10 } } } }, agora).plataforma, 'hotmart');
});
