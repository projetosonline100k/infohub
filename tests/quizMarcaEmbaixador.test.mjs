import test from "node:test";
import assert from "node:assert/strict";
import { comMarca, propagarUtm } from "../src/lib/quiz/utm.ts";

test("quiz do embaixador: a marca vai no botão de compra e o utm_content do anúncio não se perde", () => {
  const utm = comMarca({ utm_source: "meta", utm_content: "video7" }, "aff_joao");
  assert.deepEqual(utm, { utm_source: "meta", utm_content: "aff_joao", utm_term: "video7" });
  const e = propagarUtm({ oferta: { cta_url: "https://pay.kiwify.com.br/abc" } }, comMarca({}, "aff_joao"));
  assert.match(e.oferta.cta_url, /utm_content=aff_joao/);
});

test("sem marca (quiz do dono) ou marca estranha: nada muda", () => {
  const utm = { utm_content: "video7" };
  assert.equal(comMarca(utm, null), utm);
  assert.equal(comMarca(utm, "javascript:x"), utm);
  assert.equal(comMarca({ utm_content: "aff_joao" }, "aff_joao").utm_term, undefined);
});
