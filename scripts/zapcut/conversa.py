"""As regras da conversa do ZapCut no WhatsApp, sem banco nem rede (testáveis).

    python3 conversa.py --teste
"""
import re
import unicodedata

from editar import ESTILOS

MAX_SEGUNDOS = 300
MAX_BYTES = 400 * 1024 * 1024
POR_DIA = 10
ORDEM = list(ESTILOS)      # 1 destaque · 2 limpo · 3 impacto · 4 cortes


def sem_acento(t):
    return unicodedata.normalize("NFKD", t or "").encode("ascii", "ignore").decode().lower().strip()


def estilo_escolhido(texto):
    """"2", "2 e tira o começo", "impacto", "Só cortes" → (estilo, pedido extra). None se não é escolha."""
    t = sem_acento(texto)
    if quer_sem_fundo(t):
        return None
    m = re.match(r"^(?:o |a |quero o |quero a |quero )?([1-4]|destaque|limpo|impacto|so cortes|cortes)\b[\s,.:;!-]*", t)
    if not m or re.match(r"^[1-4]\d", t):
        return None
    v = m.group(1)
    estilo = ORDEM[int(v) - 1] if v.isdigit() else ("cortes" if v.endswith("cortes") else v)
    resto = texto.strip()[m.end():].strip() if len(sem_acento(texto)) == len(texto.strip()) else t[m.end():].strip()
    resto = re.sub(r"^(e|mas)\s+", "", resto, flags=re.I)
    return estilo, resto[:1000]


def estilo_na_chegada(legenda, padrao=None):
    """Vídeo acabou de chegar: (estilo, pedido) se a legenda já escolhe, ou o padrão da pessoa. None = perguntar."""
    if quer_sem_fundo(legenda):
        return None
    return estilo_escolhido(legenda) or ((padrao, (legenda or "").strip()[:1000]) if padrao in ORDEM else None)


def quer_sem_fundo(texto):
    """"1.1" (ou "1,1"): a edição sem fundo. Sem isto, o "1." viraria o estilo Destaque."""
    return bool(re.match(r"1[.,]1(?!\d)", sem_acento(texto)))


def quer_link(texto):
    return sem_acento(texto) in ("link", "painel", "conectar", "conta", "meu link")


def quer_cancelar(texto):
    return sem_acento(texto) in ("cancelar", "cancela", "parar")


def quer_de_novo(texto):
    return sem_acento(texto) in ("de novo", "tentar de novo", "tenta de novo", "tentar", "refaz", "refazer")


def quer_ativar(texto):
    """No número pessoal do dono, só isto (a mensagem inteira) chama o ZapCut: "zapcut", "oi, zapcut", "/zapcut"."""
    return bool(re.fullmatch(r"/?(?:(?:oi|ola)[,! ]*)?zap ?cut[\s!.]*", sem_acento(texto)))


def quer_sair(texto):
    return sem_acento(texto).strip("/!. ") in ("sair", "sair do zapcut", "parar zapcut")


def msg_boas_vindas(nome, link, ligado, pessoal=False):
    ola = f"Oi, {nome.split()[0]}!" if nome and nome.split() else "Oi!"
    base = f"{ola} Eu sou o *ZapCut* ✂️\nVocê manda o vídeo aqui, escolhe o estilo e eu devolvo editado."
    fim = "\n\nPara encerrar o ZapCut nesta conversa, mande *sair*." if pessoal else ""
    if ligado:
        return base + "\n\nPode mandar o vídeo (até 5 minutos)." + fim
    return base + f"\n\nPrimeiro conecte o seu Claude neste link, que é só seu (não repasse):\n{link}" + fim


def msg_conectar(link, erro=None):
    motivo = f"Não consegui usar o seu Claude: {erro}.\n\n" if erro else ""
    return f"{motivo}Conecte o seu Claude neste link (é só seu):\n{link}\n\nDepois eu continuo daqui."


def msg_estilos():
    linhas = "\n".join(f"*{i}* {e['nome']}: {e['descricao']}" for i, e in enumerate(ESTILOS.values(), 1))
    return f"Recebi o seu vídeo 🎬 Qual estilo?\n\n{linhas}\n\nResponda com o número. Se quiser, já diga o que tirar (ex.: _1, tira a parte do preço_)."


def recusa_de_video(bytes_, segundos, hoje):
    if hoje >= POR_DIA:
        return f"Você já mandou {POR_DIA} vídeos nas últimas 24 horas. Amanhã tem mais 🙂"
    if bytes_ > MAX_BYTES:
        return "Esse arquivo passa de 400 MB. Mande uma versão menor."
    if segundos > MAX_SEGUNDOS + 2:
        return "Por enquanto eu edito vídeos de até 5 minutos."
    return None


def _teste():
    assert estilo_escolhido("2") == ("limpo", "")
    assert estilo_escolhido("1, tira a parte do preço") == ("destaque", "tira a parte do preço")
    assert estilo_escolhido("Impacto") == ("impacto", "")
    assert estilo_escolhido("só cortes") == ("cortes", "")
    assert estilo_escolhido("quero o 3 e tira o começo") == ("impacto", "tira o começo")
    assert estilo_escolhido("10 dicas de venda") is None and estilo_escolhido("5") is None and estilo_escolhido("oi") is None
    assert quer_sem_fundo("1.1") and quer_sem_fundo("1,1 por favor") and estilo_escolhido("1.1") is None and not quer_sem_fundo("1.15") and not quer_sem_fundo("1, tira o preço")
    assert estilo_na_chegada("") is None and estilo_na_chegada("", "limpo") == ("limpo", "") and estilo_na_chegada("3", "limpo") == ("impacto", "")
    assert estilo_na_chegada("tira o começo", "limpo") == ("limpo", "tira o começo") and estilo_na_chegada("1.1", "limpo") is None
    assert quer_link("Link") and quer_cancelar("cancela") and quer_de_novo("tenta de novo") and not quer_link("manda o link do video")
    assert "https://x" in msg_boas_vindas("Ana Souza", "https://x", False) and "https://x" not in msg_boas_vindas(None, "https://x", True)
    assert recusa_de_video(10, 60, 0) is None and recusa_de_video(10, 400, 0) and recusa_de_video(10**9, 5, 0) and recusa_de_video(1, 5, 10)
    assert all(quer_ativar(t) for t in ("zapcut", "Oi, ZapCut", "/zapcut", "olá zap cut!"))
    assert not any(quer_ativar(t) for t in ("oi", "viu o zapcut?", "zapcut é o que?", "cadê o vídeo"))
    assert quer_sair("Sair") and quer_sair("/sair") and not quer_sair("vou sair agora")
    assert "sair" in msg_boas_vindas("Ana", "l", True, True) and "sair" not in msg_boas_vindas("Ana", "l", True)
    print("conversa: ok")


if __name__ == "__main__":
    _teste()
