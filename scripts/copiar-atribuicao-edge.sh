#!/bin/sh
# Atualiza a cópia da atribuição do Tráfego usada pelas edge functions (regras automáticas).
cd "$(dirname "$0")/.." && { echo "// CÓPIA de src/lib/trafego/atribuicao.ts para as edge functions (não editar aqui: editar lá e rodar scripts/copiar-atribuicao-edge.sh; tests/regrasTrafego.test.mjs confere)."; cat src/lib/trafego/atribuicao.ts; } > supabase/functions/_shared/trafegoAtribuicao.ts
