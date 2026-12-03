"""Editor do ZapCut: bruto → vídeo pronto, só com ffmpeg + legendas ASS.

Independente do Danilo de propósito (o ZapCut é um produto à parte). O Claude da pessoa só
escolhe (retomadas, correções, destaques); quem mexe no arquivo é este código.

    python3 editar.py --teste
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

FF = shutil.which("ffmpeg", path=os.path.expanduser("~/.infopro-hub/creator-bin")) or shutil.which("ffmpeg") or "ffmpeg"

ESTILOS = {
    "destaque": {"nome": "Destaque", "descricao": "legenda amarela grande, com contorno"},
    "limpo": {"nome": "Limpo", "descricao": "legenda branca discreta, com fundo escuro"},
    "impacto": {"nome": "Impacto", "descricao": "poucas palavras por vez, bem grandes, com as fortes em amarelo"},
    "cortes": {"nome": "Só cortes", "descricao": "tira pausas e erros, sem legenda"},
}
AMARELO, BRANCO = "&H0000D7FF", "&H00FFFFFF"
# o que o administrador pode ajustar por pessoa (zapcut_contas.preferencias)
LEGENDA_CORES = {"amarelo": AMARELO, "branco": BRANCO, "verde": "&H0066F25C", "azul": "&H00FFC84D", "rosa": "&H00B469FF"}
LEGENDA_TAMANHOS = {"pequena": 0.8, "grande": 1.22}
LEGENDA_ALTURAS = {"meio": (0.52, 0.55), "baixo": (0.80, 0.90)}      # (vertical, deitado)
VELOCIDADES = {"1.1": 1.1, "1.2": 1.2, "1.3": 1.3}
CORES = {"viva": "eq=contrast=1.07:saturation=1.22",
         "quente": "eq=contrast=1.05:saturation=1.10,colorbalance=rm=0.05:bm=-0.05:rh=0.03:bh=-0.03",
         "fria": "eq=contrast=1.05:saturation=1.05,colorbalance=rm=-0.04:bm=0.05",
         "pb": "hue=s=0,eq=contrast=1.12"}
VOLUMES = {"baixo": -15, "medio": -11, "alto": -7}      # dB aplicados à música antes de ela abaixar sob a fala
MUSICAS = {"gymnopedie-1", "gymnopedie-3", "gnossienne-1", "gnossienne-3", "clair-de-lune", "air-bach"}
PASTAS_DE_MUSICA = ("~/.infopro-hub/zapcut/musicas", "~/.infopro-hub/danilo/acervo")


def arquivo_da_musica(nome):
    if nome not in MUSICAS:
        return None
    for pasta in PASTAS_DE_MUSICA:
        arq = Path(os.path.expanduser(pasta)) / f"{nome}.ogg"
        if arq.exists():
            return arq
    raise RuntimeError(f"a música {nome} não está no servidor")


def _roda(args, **kw):
    r = subprocess.run(args, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg falhou: {r.stderr.strip()[-300:]}")
    return r


def info(arquivo):
    """(duração em s, tem áudio). Falha se não for um vídeo."""
    err = subprocess.run([FF, "-hide_banner", "-i", str(arquivo)], capture_output=True, text=True).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", err)
    if not m or "Video:" not in err:
        raise ValueError("o arquivo não é um vídeo que eu consiga abrir")
    h, mi, s = m.groups()
    return int(h) * 3600 + int(mi) * 60 + float(s), "Audio:" in err


def tamanho_na_tela(arquivo, pasta):
    """Largura e altura como o vídeo aparece (o ffmpeg já gira o que o celular gravou deitado)."""
    from PIL import Image
    quadro = Path(pasta) / "_quadro.png"
    _roda([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", str(arquivo), "-frames:v", "1", str(quadro)])
    with Image.open(quadro) as im:
        w, h = im.size
    quadro.unlink()
    return w, h


def saida_para(w, h):
    """Vertical, deitado ou quadrado, sempre em 1080 no lado menor."""
    if h > w * 1.15:
        return 1080, 1920
    if w > h * 1.15:
        return 1920, 1080
    return 1080, 1080


def extrair_audio(arquivo, destino):
    _roda([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", str(arquivo), "-vn", "-ac", "1", "-ar", "16000", str(destino)])


def transcrever(wav):
    """Palavras com tempo: [{"p", "i", "f"}]. No Mac usa mlx_whisper; no servidor, o mesmo nome roda faster-whisper."""
    sys.path.insert(0, os.path.expanduser("~/.infopro-hub/creator"))
    os.environ["PATH"] = os.path.expanduser("~/.infopro-hub/creator-bin") + os.pathsep + os.environ["PATH"]
    import mlx_whisper
    r = mlx_whisper.transcribe(str(wav), path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language="pt",
                               word_timestamps=True, verbose=None)
    return [{"p": w["word"].strip(), "i": float(w["start"]), "f": float(w["end"])}
            for s in r["segments"] for w in s.get("words", []) if w["word"].strip()]


def silencios(wav):
    err = subprocess.run([FF, "-hide_banner", "-i", str(wav), "-af", "silencedetect=noise=-35dB:d=0.35", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    ini = [float(x) for x in re.findall(r"silence_start: (-?[0-9.]+)", err)]
    fim = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", err)]
    return [(max(0.0, a), b) for a, b in zip(ini, fim + [1e9] * (len(ini) - len(fim)))]


def trechos(palavras, calados, duracao, cortadas=()):
    """O que fica do bruto: em volta das palavras mantidas, sem pausas longas.
    A palavra do Whisper manda (não corta fala baixa); o silêncio só encolhe a palavra que ele "estica"."""
    fora = set(cortadas)
    blocos = []
    for n, w in enumerate(palavras):
        if n in fora:
            continue
        a, b = w["i"], min(w["f"], duracao)
        for sa, sb in calados:
            if sa <= a < sb < b:      # a palavra começa dentro de um silêncio: a fala começa no fim dele
                a = sb
            if a < sa < b <= sb:      # termina dentro
                b = sa
        if b - a < 0.02:
            a, b = w["i"], min(w["f"], duracao)
        # junta com o bloco anterior se a pausa é curta E não há palavra cortada no meio
        if blocos and a - blocos[-1][1] <= 0.55 and blocos[-1][2] == n - 1:
            blocos[-1][1] = max(blocos[-1][1], b)
            blocos[-1][2] = n
        else:
            blocos.append([a, b, n])
    saida = []
    for a, b, ultima in blocos:
        primeira_depois_de_corte = saida and any(i in fora for i in range(saida[-1][2] + 1, ultima + 1))
        antes = 0.06 if primeira_depois_de_corte else 0.14
        ini, fim = max(0.0, a - antes), min(duracao, b + 0.18)
        if saida and ini < saida[-1][1]:
            meio = (ini + saida[-1][1]) / 2
            saida[-1][1] = ini = meio
        saida.append([ini, fim, ultima])
    return [(round(a, 3), round(b, 3)) for a, b, _ in saida if b - a >= 0.08]


def no_final(t, segs):
    """Tempo do bruto → tempo do vídeo pronto (o que cai num corte vai para a emenda)."""
    acc = 0.0
    for a, b in segs:
        if t < a:
            return acc
        if t <= b:
            return acc + t - a
        acc += b - a
    return acc


def grupos(palavras, cortadas, max_letras, max_palavras):
    out, g = [], []
    fora = set(cortadas)
    for n, w in enumerate(palavras):
        if n in fora:
            continue
        if g and (len(g) >= max_palavras or len(" ".join(x[1]["p"] for x in g)) + len(w["p"]) + 1 > max_letras
                  or w["i"] - g[-1][1]["f"] > 0.45 or n != g[-1][0] + 1):
            out.append(g)
            g = []
        g.append((n, w))
        if w["p"][-1:] in ".?!":
            out.append(g)
            g = []
    if g:
        out.append(g)
    return out


def _ts(t):
    c = max(0, round(t * 100))
    return f"{c // 360000}:{c // 6000 % 60:02d}:{c // 100 % 60:02d}.{c % 100:02d}"


def _limpa(texto):
    return re.sub(r"[{}\\]", "", texto).replace("\n", " ").strip()   # nada do texto vira comando de legenda


def legendas_ass(palavras, segs, estilo, largura, altura, cortadas=(), destaques=(), prefs=None):
    """O arquivo de legendas do estilo, ou None no "só cortes"."""
    if estilo == "cortes":
        return None
    k = min(largura, altura) / 1080
    vertical = altura > largura
    prefs = prefs or {}
    alturas = LEGENDA_ALTURAS.get(prefs.get("legenda_posicao"), (0.70, 0.84))
    base_y = round(altura * alturas[0 if vertical else 1])
    tam, cor, contorno, sombra, caixa, letras, qtd = {
        "destaque": (74, AMARELO, 5, 2, 1, 24, 5),
        "limpo": (56, BRANCO, 14, 0, 3, 32, 7),
        "impacto": (112, BRANCO, 7, 3, 1, 14, 2),
    }[estilo]
    escolhida = LEGENDA_CORES.get(prefs.get("legenda_cor"))
    forte = escolhida or AMARELO
    if escolhida and estilo != "impacto":       # no impacto a cor escolhida pinta só as palavras fortes
        cor = escolhida
    tam = tam * LEGENDA_TAMANHOS.get(prefs.get("legenda_tamanho"), 1)
    fundo = "&H70000000" if caixa == 3 else "&H00101010"
    cab = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {largura}
PlayResY: {altura}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: L,Arial,{round(tam * k)},{cor},{cor},{fundo},&H70000000,-1,0,0,0,100,100,0,0,{caixa},{round(contorno * k, 1)},{sombra},5,{round(70 * k)},{round(70 * k)},0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    gs = grupos(palavras, cortadas, letras, qtd)
    tempos = [(no_final(g[0][1]["i"], segs), no_final(g[-1][1]["f"], segs)) for g in gs]
    linhas = []
    fortes = set(destaques)
    for n, g in enumerate(gs):
        a, b = tempos[n]
        prox = tempos[n + 1][0] if n + 1 < len(gs) else b + 0.4
        b = min(max(b + 0.15, a + 0.4), prox)
        if b - a < 0.05:
            continue
        partes = []
        for i, w in g:
            t = _limpa(w["p"])
            if estilo == "impacto":
                t = t.upper().rstrip(".,;:")
                if i in fortes:
                    t = f"{{\\c{forte}&}}{t}{{\\c{BRANCO}&}}"
            partes.append(t)
        efeito = "\\fscx82\\fscy82\\t(0,110,\\fscx100\\fscy100)" if estilo == "impacto" else "\\fad(60,0)"
        linhas.append(f"Dialogue: 0,{_ts(a)},{_ts(b)},L,,0,0,0,,{{\\an5\\pos({largura // 2},{base_y}){efeito}}}{' '.join(partes)}")
    return cab + "\n".join(linhas) + "\n"


def renderizar(bruto, pasta, segs, ass, tamanho, tem_audio=True, limite_mb=60, prefs=None):
    """Monta o MP4 final. Se passar do limite do WhatsApp, refaz com a taxa calculada."""
    pasta = Path(pasta)
    largura, altura = tamanho
    if not segs:
        raise ValueError("não sobrou nenhum trecho com fala")
    prefs = prefs or {}
    veloz = VELOCIDADES.get(prefs.get("velocidade"), 1.0)
    musica = arquivo_da_musica(prefs.get("musica")) if tem_audio else None
    total = sum(b - a for a, b in segs) / veloz
    fc = []
    for i, (a, b) in enumerate(segs):
        d = b - a
        fc.append(f"[0:v]trim={a:.3f}:{b:.3f},setpts=PTS-STARTPTS[v{i}]")
        if tem_audio:
            fc.append(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,afade=t=out:st={max(0, d - 0.018):.3f}:d=0.018[a{i}]")
    entradas = "".join(f"[v{i}]" + (f"[a{i}]" if tem_audio else "") for i in range(len(segs)))
    fc.append(f"{entradas}concat=n={len(segs)}:v=1:a={1 if tem_audio else 0}[vc]" + ("[ac]" if tem_audio else ""))
    video = f"[vc]fps=30,scale={largura}:{altura}:force_original_aspect_ratio=increase,crop={largura}:{altura},setsar=1"
    if prefs.get("cor") in CORES:
        video += "," + CORES[prefs["cor"]]      # antes da legenda: a cor dela não muda
    if ass:
        (pasta / "legendas.ass").write_text(ass, encoding="utf-8")
        video += ",ass=legendas.ass"
    if veloz != 1:
        video += f",setpts=PTS/{veloz},fps=30"      # depois da legenda: ela acelera junto
    fc.append(video + ",format=yuv420p[vf]")
    if tem_audio:
        fala = "[ac]" + (f"atempo={veloz}," if veloz != 1 else "")
        if musica:
            volume = VOLUMES.get(prefs.get("volume"), VOLUMES["baixo"])
            fc.append(fala + "aresample=48000,aformat=channel_layouts=stereo,asplit=2[fala][chave]")
            fc.append(f"[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total:.3f},volume={volume}dB,"
                      f"afade=t=in:d=0.8,afade=t=out:st={max(0, total - 2.5):.3f}:d=2.5[m0]")
            fc.append("[m0][chave]sidechaincompress=threshold=0.05:ratio=2:attack=30:release=450[m]")
            fc.append("[fala][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[af]")
        else:
            fc.append(fala + "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[af]")
    filtro = ";".join(fc)       # na linha de comando: o ffmpeg novo do servidor não tem mais -filter_complex_script
    destino = pasta / "final.mp4"
    taxa = ["-crf", "21", "-maxrate", "8M", "-bufsize", "16M"]
    for tentativa in range(2):
        args = [FF, "-hide_banner", "-loglevel", "error", "-y", "-i", str(Path(bruto).resolve())]
        if musica:
            args += ["-stream_loop", "-1", "-i", str(musica)]
        args += ["-filter_complex", filtro, "-map", "[vf]"]
        if tem_audio:
            args += ["-map", "[af]", "-c:a", "aac", "-b:a", "160k"]
        args += ["-c:v", "libx264", "-preset", "veryfast", *taxa, "-movflags", "+faststart", destino.name]
        _roda(args, cwd=pasta, timeout=3600)
        if destino.stat().st_size <= limite_mb * 1024 * 1024:
            break
        kbps = int(limite_mb * 0.9 * 8 * 1024 / total) - 160
        taxa = ["-b:v", f"{max(500, kbps)}k", "-maxrate", f"{max(700, int(kbps * 1.3))}k", "-bufsize", "8M"]
    return destino, round(total, 2)


def _teste():
    p = [{"p": x, "i": i, "f": j} for x, i, j in [("Oi", 0.5, 0.8), ("gente.", 0.85, 1.2), ("Hoje", 3.0, 3.3), ("hoje", 3.4, 3.7), ("eu", 3.75, 3.9)]]
    s = trechos(p, [(1.2, 3.0)], 5.0)
    assert len(s) == 2 and s[0][0] < 0.5 and s[0][1] < 1.5 and s[1][0] > 2.8, s
    cort = trechos(p, [(1.2, 3.0)], 5.0, cortadas=[2])
    assert cort[1][0] >= 3.3, cort            # a retomada saiu
    assert abs(no_final(3.0, s) - (s[0][1] - s[0][0]) - (3.0 - s[1][0])) < 1e-6
    for e in ESTILOS:
        a = legendas_ass(p, s, e, 1080, 1920, cortadas=[2], destaques=[4])
        assert (a is None) == (e == "cortes")
        assert a is None or a.count("Dialogue:") >= 2
    assert "{" not in _limpa("{\\pos(0,0)}x")
    assert saida_para(720, 1280) == (1080, 1920) and saida_para(1920, 1080) == (1920, 1080) and saida_para(800, 800) == (1080, 1080)
    com = legendas_ass(p, s, "destaque", 1080, 1920, prefs={"legenda_cor": "verde", "legenda_tamanho": "grande", "legenda_posicao": "meio"})
    assert LEGENDA_CORES["verde"] in com and ",90," in com and "pos(540,998)" in com, com[:900]
    assert arquivo_da_musica(None) is None and arquivo_da_musica("../x") is None
    print("editar: ok")


if __name__ == "__main__" and "--teste" in sys.argv:
    _teste()
