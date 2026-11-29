#!/usr/bin/env python3
"""Recuperação R$ 97 (29/11/2026): troca o 15% OFF (BLACKFRIDAY) pelo cupom diário de 31% (de R$ 97 por R$ 66,93).
Os cupons PREFIXO+ddmm já estão criados na Kiwify (um por dia de envio, valendo até 23h59 do dia seguinte), só na oferta 7aIamCT.
Para criar mais dias: criar os cupons na Kiwify e aumentar `ultimo` aqui (ou no bloco do fluxo). Uso: [--testar] não grava."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from migration_db import connect  # noqa: E402
from fluxo_whatsapp import texto_da_mensagem  # noqa: E402

FLUXO, NO = "e55d3b20-ec49-4a84-8948-25487afb585b", "nxlhzf0"
SERIE = {"prefixo": "PRESENTE", "primeiro": "2026-11-29", "ultimo": "2026-12-28"}
TEXTO = """🚨 Sua condição especial do Instalingo 🚀

O acesso anual de ~R$ 97~ por *R$ 66,93* (ou 12x de R$ 6,92) 😱

⏰ Esse cupom vale só até *amanhã, {cupom_valido_ate}*. Depois disso, ele deixa de funcionar.

E o risco é zero: você acessa e testa por 30 dias. Se por qualquer motivo não gostar, devolvemos 100% do seu investimento.

👇 Garanta aqui:
https://pay.kiwify.com.br/7aIamCT?coupon={cupom_do_dia}

Assim que finalizar sua inscrição, me avisa que a gente aqui do Instalingo quer comemorar a sua entrada no app!! 🎉"""

c = connect()
q = c.cursor()
q.execute("SELECT grafo FROM public.whatsapp_fluxos WHERE id = %s FOR UPDATE", (FLUXO,))
grafo = q.fetchone()[0]
no = next(n for n in grafo["nos"] if n["id"] == NO)
antigo = no["dados"].get("texto", "")
if "coupon=BLACKFRIDAY" not in antigo and "{cupom_do_dia}" not in antigo:
    sys.exit("O bloco mudou desde a revisão: nada foi gravado.\n" + antigo)
no["dados"] = {**no["dados"], "texto": TEXTO, "cupom_diario": SERIE}
print(texto_da_mensagem(no, {"nome": "Ana Teste"}))
if "--testar" in sys.argv:
    c.rollback()
    print("\n[teste] nada foi gravado")
else:
    q.execute("UPDATE public.whatsapp_fluxos SET grafo = %s::jsonb, atualizado_em = now() WHERE id = %s", (json.dumps(grafo, ensure_ascii=False), FLUXO))
    c.commit()
    print("\nGravado.")
c.close()
