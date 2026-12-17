#!/bin/sh
# Atualiza as cópias da lógica do Tráfego usadas pelas edge functions (regras automáticas): atribuicao.ts e regras.ts.
cd "$(dirname "$0")/.." || exit 1
{ echo "// CÓPIA de src/lib/trafego/atribuicao.ts para as edge functions (não editar aqui: editar lá e rodar scripts/copiar-atribuicao-edge.sh; tests/regrasTrafego.test.mjs confere)."; cat src/lib/trafego/atribuicao.ts; } > supabase/functions/_shared/trafegoAtribuicao.ts
{ echo "// CÓPIA de src/lib/trafego/regras.ts para as edge functions (não editar aqui: editar lá e rodar scripts/copiar-atribuicao-edge.sh; tests/regrasTrafego.test.mjs confere)."; sed 's#from "./atribuicao"#from "./trafegoAtribuicao.ts"#' src/lib/trafego/regras.ts; } > supabase/functions/_shared/regrasTrafego.ts
