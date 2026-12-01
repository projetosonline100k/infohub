import test from "node:test";
import { separarAfiliado, utmDoLinkDeAfiliado } from "../src/lib/landpage/linkAfiliado.ts";
import assert from "node:assert/strict";
import { resumoDosContatos, filtrarContatos, contatosParaPlanilha, numeroParaWhatsapp, origemDoContato, agruparPorPessoa, idsDeConversa, achaNoCrm, porAfiliado } from "../src/lib/landpage/contatos.ts";

const agora = new Date(2026, 11, 1, 15);
const lista = [
  { id: "1", nome: "Ana Souza", email: "ana@example.com", whatsapp: "11988887777", plano: "Anual", utm: { utm_source: "ig", utm_campaign: "bio" }, criado_em: new Date(2026, 11, 1, 9).toISOString() },
  { id: "2", nome: "=HYPERLINK(1)", email: "b@example.com", whatsapp: "21977776666", plano: null, utm: null, criado_em: new Date(2026, 10, 30, 9).toISOString() },
];
test("resumo conta hoje e quem clicou em plano", () => {
  assert.deepEqual(resumoDosContatos(lista, agora), { total: 2, hoje: 1, comPlano: 1, semPlano: 1 });
});
test("busca por nome, e-mail ou telefone, junto com o filtro", () => {
  assert.deepEqual(filtrarContatos(lista, "souza", "todos").map((c) => c.id), ["1"]);
  assert.deepEqual(filtrarContatos(lista, "(21) 97777", "todos").map((c) => c.id), ["2"]);
  assert.deepEqual(filtrarContatos(lista, "", "sem_plano").map((c) => c.id), ["2"]);
});
test("planilha não deixa o texto do público virar fórmula", () => {
  const linhas = contatosParaPlanilha(lista).split("\n");
  assert.equal(linhas.length, 3);
  assert.equal(linhas[2].split("\t")[1], "'=HYPERLINK(1)");
});
test("origem e número do WhatsApp", () => {
  assert.equal(origemDoContato(lista[0]), "ig · bio");
  assert.equal(origemDoContato(lista[1]), "sem origem no link");
  assert.equal(numeroParaWhatsapp("11988887777"), "5511988887777");
  assert.equal(numeroParaWhatsapp("5511988887777"), "5511988887777");
});

test("mesma pessoa preenchendo de novo vira uma só, sem perder o plano clicado", () => {
  const base = { nome: "Ana", email: "ana@example.com", utm: null };
  const r = agruparPorPessoa([
    { ...base, id: "a", whatsapp: "5511988887777", plano: "Anual", criado_em: "2026-12-01T10:00:00Z" },
    { ...base, id: "b", whatsapp: "(11) 98888-7777", plano: null, criado_em: "2026-12-01T11:00:00Z" },
  ]);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].id, r[0].plano, r[0].vezes], ["b", "Anual", 2]);
});
test("conversa com e sem o nono dígito; telefone incompleto não abre", () => {
  assert.deepEqual(idsDeConversa("11 98888-7777"), ["5511988887777@c.us", "551188887777@c.us"]);
  assert.deepEqual(idsDeConversa("556781527108"), ["556781527108@c.us", "5567981527108@c.us"]);
  assert.deepEqual(idsDeConversa("1234"), []);
});
test("acha a pessoa no CRM pelo telefone ou, sem ele, pelo e-mail", () => {
  const c = { id: "1", nome: "Ana", email: "ana@example.com", whatsapp: "11988887777", plano: null, utm: null, criado_em: "2026-12-01T10:00:00Z" };
  const crm = [{ id: "e", etapa_id: null, email: "ana@example.com", telefone: null }, { id: "t", etapa_id: null, email: null, telefone: "5511988887777" }];
  assert.equal(achaNoCrm(c, crm).id, "t");
  assert.equal(achaNoCrm(c, [crm[0]]).id, "e");
  assert.equal(achaNoCrm(c, []), undefined);
});

test("link de afiliado: separa o nome do fim e marca sem apagar a UTM do anúncio", () => {
  assert.deepEqual(separarAfiliado("instalivros-oferta-sergio"), { pagina: "instalivros-oferta", codigo: "sergio" });
  assert.deepEqual(separarAfiliado("instalivros-oferta-S\u00e9rgio"), { pagina: "instalivros-oferta", codigo: "sergio" });
  assert.equal(separarAfiliado("abc"), null);
  assert.deepEqual(utmDoLinkDeAfiliado({}, "sergio"), { utm_source: "afiliado", utm_medium: "link", utm_content: "aff_sergio" });
  const comAnuncio = utmDoLinkDeAfiliado({ utm_source: "FB", utm_content: "video1" }, "sergio");
  assert.deepEqual([comAnuncio.utm_source, comAnuncio.utm_content, comAnuncio.utm_term], ["FB", "aff_sergio", "video1"]);
});
test("soma por afiliado", () => {
  const p = [{ id: "1", nome: "A", email: "a@x.com", whatsapp: "11900000001", plano: "Anual", utm: { utm_content: "aff_sergio" }, criado_em: "2026-12-01T10:00:00Z" }];
  assert.deepEqual(porAfiliado(p, [{ utm_content: "aff_sergio" }, { utm_content: "aff_sergio" }, null]), [{ codigo: "sergio", visitas: 2, pessoas: 1, clicaramPlano: 1 }]);
  assert.equal(origemDoContato(p[0]), "link de afiliado: sergio");
});
