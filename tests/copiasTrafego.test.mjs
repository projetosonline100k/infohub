import { test } from "node:test";
import assert from "node:assert/strict";
import { familiasDeCopias, nomeBase } from "../src/lib/trafego/copias.ts";

const c = (ref, nome, conta = "act_1") => ({ ref, nome, conta });

test("tira os sufixos de cópia", () => {
  assert.equal(nomeBase("CJ13 - estuda [30/12/26] — Cópia — Cópia"), "CJ13 - estuda [30/12/26]");
  assert.equal(nomeBase("CJ01 - Copy 2"), "CJ01");
  assert.equal(nomeBase("CJ05 - leitura-v1"), "CJ05 - leitura-v1");
});

test("junta original e cópias na ordem de criação", () => {
  const f = familiasDeCopias([c("30", "A — Cópia — Cópia"), c("10", "A"), c("20", "A — Cópia"), c("5", "B")]);
  assert.equal(f.length, 1);
  assert.equal(f[0].original.ref, "10");
  assert.deepEqual(f[0].copias.map((x) => x.ref), ["20", "30"]);
});

test("sem original, as cópias seguem juntas; contas não se misturam", () => {
  const f = familiasDeCopias([c("2", "A — Cópia"), c("3", "A — Cópia"), c("1", "A", "act_2")]);
  assert.equal(f.length, 1);
  assert.equal(f[0].original, null);
  assert.equal(f[0].copias.length, 2);
});
