"""Serviço do Danilo em segundo plano (LaunchAgent com.infoprohub.danilo-servico,
ver scripts/danilo/instalar.sh). O Davi só joga o bruto no Drive:

  - Bruto novo em Eu.davi › Precisa de edição → [EM EDIÇÃO], transcreve, descobre
    o card pela fala (roteiros em Gravação), move o card pra Edição, o Claude em
    segundo plano (`claude -p`) edita seguindo o manual, e a prévia vai pra
    "Precisa de você › Revisar edição". Aprovar entrega no Drive (servidor.py).
  - Vários brutos de uma vez: edita UM piloto e espera o Davi aprovar antes
    dos outros (estado em ~/.infopro-hub/danilo/servico.json).
  - Atividade na fila do Danilo (o Davi passa pelo Infopro): o Claude faz e a
    tarefa fica 'aguardando_aprovacao'.

Não publica nada. Log em ~/.infopro-hub/danilo/servico.log.

    python3 scripts/danilo/servico.py           # roda (o LaunchAgent faz isso)
    python3 scripts/danilo/servico.py --uma-vez # processa o que houver e sai
"""
import importlib.util
import json
import re
import sys
import threading
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
sys.path.insert(0, str(AQUI))
import danilo  # noqa: E402
from migration_db import reusar_nesta_thread  # noqa: E402

# Danilo de outro projeto (DANILO_CLIENTE): log e estado próprios, para as filas não se misturarem.
_SUFIXO = "" if danilo.PRINCIPAL else f"-{danilo.CLIENTE[:8]}"
LOG = danilo.BASE / f"servico{_SUFIXO}.log"
ESTADO = danilo.BASE / f"servico{_SUFIXO}.json"


def log(*partes):
    linha = f"[{datetime.now():%d/%m %H:%M:%S}] " + " ".join(str(p) for p in partes)
    with open(LOG, "a") as f:
        f.write(linha + "\n")
    print(linha, flush=True)


def estado():
    return json.loads(ESTADO.read_text()) if ESTADO.exists() else {}


def salvar_estado(e):
    ESTADO.write_text(json.dumps(e, ensure_ascii=False, indent=1))


def _ouvinte():
    spec = importlib.util.spec_from_file_location("jarvis_ouvinte", RAIZ / "scripts" / "jarvis-ouvinte.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def rodar_claude(prompt, minutos, turnos=200, atividade=None):
    """Igual ao do ouvinte do Jarvis (mesmo login), com mais voltas: editar um
    vídeo pede muitas idas e vindas (ouvir trechos, baixar pinturas, conferir)."""
    import os
    import subprocess
    ouvinte = _ouvinte()
    binario = ouvinte.claude_bin()
    if not binario:
        return False, "Claude Code não encontrado neste Mac (abra o app do Claude uma vez)."
    fila = ouvinte.fila   # fila de desenvolvimento: o Danilo não programa, abre pedido (12/11)
    cmd = [binario, "-p", fila.com_regra(prompt), "--output-format", "json", "--max-turns", str(turnos),
           "--allowedTools", "Bash", "Read", "Grep", "Glob", "Edit", "Write", "WebSearch", "WebFetch", *fila.args_guarda(ouvinte.PYTHON)]
    env = {**os.environ, "PATH": f"{Path(sys.executable).parent}:/usr/bin:/bin:/usr/sbin:/sbin"}
    if atividade:   # cada passo do Claude aparece ao vivo na tarefa ("O que já foi feito", 19/10)
        sys.path.insert(0, str(RAIZ / "scripts" / "empresa"))
        import passos
        dados, erro = passos.rodar(cmd, minutos, cwd=RAIZ, env=env, atividade=str(atividade))
        if erro:
            return False, erro
        return not dados.get("is_error"), (dados.get("result") or "").strip()
    try:
        r = subprocess.run(cmd, cwd=RAIZ, capture_output=True, text=True, timeout=minutos * 60, env=env)
    except subprocess.TimeoutExpired:
        return False, f"O Claude passou de {minutos} min e foi interrompido."
    try:
        dados = json.loads(r.stdout)
    except ValueError:
        return False, (r.stderr or r.stdout or "sem resposta").strip()[:300]
    texto = (dados.get("result") or "").strip()
    return not dados.get("is_error"), texto


def _danilo_id():
    r = danilo.db("SELECT id FROM public.membros WHERE cliente_id = %s AND eh_ia AND lower(nome) = 'danilo' LIMIT 1",
                  (danilo.CLIENTE,))
    return r[0][0] if r else None


MIN_POR_VIDEO = 35   # baixar, transcrever, editar e gerar a prévia (medido nos primeiros)
ALERTA = "⚠️ Não vou editar"
_alerta = ""         # bruto quebrado do lote: fica no topo de toda atualização da barra


def progresso(aid, p, obs, situacao=None, faltam_videos=None, espera_min=0):
    """Atualiza a barra da tarefa. faltam_videos → grava previsao_fim (o app usa
    ela em vez do ritmo desde o início, que conta as horas paradas)."""
    if not aid:
        return
    if _alerta:
        obs = f"{_alerta}\n{obs}"
    if faltam_videos is None:
        danilo.db("UPDATE public.atividades SET progresso = %s, observacao = %s, situacao = coalesce(%s, situacao) WHERE id = %s",
                  (p, obs[:900], situacao, aid))
    else:
        danilo.db("""UPDATE public.atividades SET progresso = %s, observacao = %s, situacao = coalesce(%s, situacao),
                       previsao_fim = now() + make_interval(mins => %s) WHERE id = %s""",
                  (p, obs[:900], situacao, int(faltam_videos * MIN_POR_VIDEO + espera_min), aid))


def no_lote(e, id_, nome, titulo):
    """Vídeo de um lote com tarefa: uma linha só no app. A tarefa "Editar: <card>"
    que a automação do card cria é juntada à do lote (apagada com deleted_at,
    a edição continua ligada ao card) e a barra do lote mostra o vídeo atual."""
    if not e.get("atividade"):
        return
    vid = danilo.db("SELECT video_vertical_id FROM public.edicoes_video WHERE id = %s", (id_,))[0][0]
    if vid:
        danilo.db("""UPDATE public.atividades SET deleted_at = now(),
                       observacao = 'Juntada à tarefa do lote (o andamento aparece lá).'
                     WHERE video_vertical_id = %s AND tipo = 'edicao' AND NOT concluida AND deleted_at IS NULL AND id <> %s""",
                  (vid, e["atividade"]))
    # Ligada à tarefa do lote: o chat do Danilo no editor vem dela (o servidor só
    # conclui a tarefa do lote quando o lote terminou e todas foram aprovadas).
    danilo.db("UPDATE public.edicoes_video SET atividade_id = %s WHERE id = %s", (e["atividade"], id_))
    n, total = e.get("feitos", 0) + 1, e.get("total", 0)
    progresso(e["atividade"], int(20 + 80 * (n - 1) / max(total, 1)),
              f"Agora: editando {Path(nome).stem} ({n} de {total}) · {titulo}", "andamento",
              faltam_videos=max(total - n, 0) + 0.8)


PROMPT_EDICAO = """Você é o Danilo, o editor de vídeos (IA) do Eu.daviqueiroz (projeto Infopro Hub). Está rodando em segundo plano: o Davi não vê este terminal.

Leia primeiro docs/agentes/danilo-editor.md inteiro (manual do Davi, partes 1–22, e a Parte B/C) e os seus aprendizados com o Davi: `python3 scripts/inteligencia/ler.py --cliente {cliente} --agente danilo` (os "SIGA SEMPRE" valem sempre).
{referencia}
O bruto já foi preparado. Edição {id}, pasta {pasta}:
- bruto.* (cópia local), audio.wav, transcricao.json (whisper palavra a palavra), contexto.json (card e roteiro, se achei), imagens/musica.ogg (Gymnopédie nº 1, CC0, já aprovada).
- Ferramentas: `python3 scripts/danilo/danilo.py` (texto, ouvir, quadros, pintura buscar/baixar, montar, conferir). Rode tudo da raiz do repositório.

Faça a edição assim:
1. `danilo.py texto {id}`: leia a fala inteira e compare com o roteiro do contexto.json.
2. Ache as RETOMADAS (frase repetida, tomada incompleta). O whisper do bruto inteiro costuma PULAR uma das tomadas repetidas e inventar "3º", "4º", "5º" nas emendas: em todo trecho com som e sem texto, em toda pausa longa e em cada tópico, rode `danilo.py ouvir {id} <ini> <fim>` para ouvir palavra a palavra. Fique com a tomada completa e correta (em geral a última). Repetição de reforço ("coloca no frio. Coloca na água gelada.") fica.
   Se o whisper errou palavras, corrija o transcricao.json (tire palavras inventadas, ponha as que faltam com os tempos do `ouvir`).
3. Escreva {pasta}/escolhas.json (formato no topo de scripts/danilo/criar_projeto.py):
   - "fim_fala": fim da última frase boa (corte o que vier depois, inclusive repetição do CTA).
   - "palavras_head" e "blocos_head": a headline é a fala exata do gancho (1ª frase), em blocos de 2–4 palavras.
   - "cortes": as retomadas que você achou, com o motivo.
   - "correcoes": nomes próprios ("David"→"Davi"), "InstaLivros"→"INSTALIVROS" etc.
{formato_midias}
   - "musica": {{"arquivo": "{pasta}/imagens/musica.ogg", "volume": 0.12, "abaixar": 0.35}}.
   - "enfases": 2 ou 3 tempos de frases de impacto (zoom seco).
   - "destaques": se falar INSTALIVROS: [{{"texto": "INSTALIVROS", "inicio": <1ª menção>}}].
{formato_passo}4. `danilo.py montar {id}` e depois `danilo.py conferir {id}`: leia a transcrição da PRÉVIA (a fala tem que correr inteira, sem tomada repetida, sem palavra cortada) e olhe {pasta}/_conferir.jpg (headline, legendas e pinturas sem cobrir o rosto). Corrija e repita até ficar certo.
5. Não publique nada, não mexa no Drive (o serviço cuida) e não rode o servidor.
6. Cada passo seu aparece sozinho para o Davi na tarefa: escreva a descrição de cada comando (campo description) em português simples, dizendo o que está fazendo.

No fim, escreva 2 ou 3 frases simples em português para o Davi: o que cortou, as pinturas e o que ele deve olhar (dúvidas suas, como reforço x retomada ou falta do vídeo de fundo verde do INSTALIVROS). Na ÚLTIMA linha, só isto:
PRONTO: {id}"""


def _referencia(e):
    """Piloto aprovado do lote: os outros seguem o que o Davi ajustou nele."""
    piloto = e.get("piloto")
    if not piloto:
        return ""
    return (f"\nEste vídeo é do mesmo lote do piloto aprovado (edição {piloto}, pasta {danilo.pasta(piloto)}). "
            "Compare o escolhas.json e o projeto.json dele (e as versões em versoes/) para ver o que o Davi mudou "
            "no mini editor, e faça este vídeo com os mesmos ajustes.\n")


MIDIAS_CLASSICO = """   - "midias": 2 pinturas lado a lado na abertura (logo depois da headline, ~10 s: x 95/560, y 1180, w 425, h 450) e UMA pintura diferente por tópico (~7 s a partir do começo do tópico, centralizada: x=(1080-w)/2, y 1180, w 480–660, h 450–480). Escolha pinturas clássicas que traduzam a ideia daquele trecho: `danilo.py pintura buscar "<termos em inglês>"` e `danilo.py pintura baixar {id} abertura1 "File:..."` (só baixa domínio público/CC e registra a fonte). Olhe a imagem baixada antes de usar. Nada repetido.
   - "formato": "classico"."""
MIDIAS_PAPEL = """   - FORMATO PAPEL ANIMADO (o Davi escolheu): "formato": "papel" e "midias": [] (sem pinturas). A tela fica dividida: em cima um papel onde cenas são desenhadas à mão acompanhando a fala, embaixo o vídeo (só a parte de cima do quadro aparece; legendas e headline continuam no lugar de sempre)."""
# Padrão do Eu.davi desde o piloto IMG_2106 aprovado em 26/10 (o Davi: "piloto aprovado vira o padrão";
# os 7 brutos seguintes saíram no papel antigo e tiveram de ser refeitos): quadro preto com giz em cima,
# ele embaixo, só nos trechos que pedem, alternando com ele em tela cheia com zoom. É o "classico" do Eu.davi.
PILOTO_QUADRO = Path.home() / ".infopro-hub/danilo/edicoes/56786f92-5149-4664-9097-ece7cb77a639"
MIDIAS_QUADRO = """   - PADRÃO APROVADO (piloto IMG_2106, 26/10; pasta """ + str(PILOTO_QUADRO) + """): SEM pinturas. "formato": "classico" e "midias": [] no escolhas.json (os desenhos e GIFs entram no passo 3b). Abra o folhas_cenas.py e o projeto.json do piloto e copie o jeito.
   - "palavras_head" = a frase do gancho inteira, "blocos_head": [<o mesmo número>] (aparece inteira de uma vez; vale no lugar dos blocos de 2–4)."""
PASSO_QUADRO = """3b. QUADRO PRETO ANIMADO (o padrão aprovado; NUNCA o papel antigo nem pinturas). Leia o topo de scripts/danilo/folhas.py e o folhas_cenas.py do piloto (""" + str(PILOTO_QUADRO) + """/folhas_cenas.py). Escreva {pasta}/folhas_cenas.py com FUNDO = "preto" e BLOCOS = [(ini, fim, [(t, cena), …]), …] (tempos no BRUTO, ver transcricao.json):
   - O 1º bloco começa no 1º instante da fala (abertura no quadro: a headline animada desenhada, com o "salva/segue" do gancho se houver). O ÚLTIMO bloco é o final/CTA (quem ele é, seguir, comenta a palavra, direct), também desenhado.
   - No meio, tela dividida SÓ nos trechos que pedem (cada tópico/ideia forte, uns 8–20 s), alternando com ele em tela cheia (uns 30–40% do vídeo em tela cheia). Os blocos não podem começar nem terminar dentro de um corte.
   - Cada bloco tem 1 a 3 cenas; na troca o quadro é limpo sozinho (sem apagador). O que repete igual (número no círculo e título do tópico) fica. Palavra-chave escrita no instante em que ele fala (T(t_bruto)), vermelho na conclusão, grifar() na ênfase, número centralizado pelo getbbox (função numero do piloto). Desenhe só em y < 760 (embaixo fica a legenda).
   - GIF por cima (opcional, como no piloto): à direita (x 565, y ~240, w 460, raio 28) e o desenho à esquerda (x < 460). MP4 com `-g 10 -keyint_min 10 -sc_threshold 0 -movflags +faststart -an` em {pasta}/midias/gif-<nome>.mp4, fonte em {pasta}/imagens/gifs_fontes.json; ponha os GIFs em "midias" do projeto.json DEPOIS do montar (tipo video). Sem GIF que case, só o desenho.
   - ORDEM: escolhas.json → `danilo.py montar <id>` → folhas_cenas.py → contato → aplicar → GIFs e zooms → `conferir`. O `montar` refaz o projeto.json do escolhas.json e APAGA o quadro: se precisar rodar de novo, rode o `aplicar` (e ponha os GIFs) depois dele. No passo 4, só o `conferir`.
   - Depois do `montar`, rode `python3 scripts/danilo/folhas.py contato {pasta}` e olhe {pasta}/_folhas_contato.jpg (nada cortado, encavalado ou fora do centro; corrija até ficar limpo) e então `python3 scripts/danilo/folhas.py aplicar {pasta}` (desenha os blocos e põe no projeto.json a tela dividida, a legenda na divisão, o clique de entrada e tira o zoom dos trechos divididos). Ponha 2–4 zooms suaves/secos nos trechos de tela cheia (projeto.json "zooms", como no piloto) e rode o `conferir`. Se mudar cortes ou cenas, rode o `aplicar` de novo.
"""
PASSO_PAPEL = """3b. Escreva {pasta}/papel_cenas.py com as cenas do papel. Leia antes o topo de scripts/danilo/papel.py (primitivas: traco, texto, circulo, marcatexto, boneco, prog; folha 940x560) e scripts/danilo/papel_exemplo.py (as 9 cenas do vídeo dos 4 hábitos que o Davi aprovou: copie o jeito). Uma cena por ideia da fala (gancho, cada tópico, a virada), cada uma começando no TEMPO DO BRUTO em que ele começa a falar dela (veja na transcricao.json); FIM = começo do CTA do INSTALIVROS, se houver (ali volta a tela cheia). Palavra-chave escrita à mão no instante em que ele fala; marca-texto amarelo na ênfase; vermelho na conclusão. Confira com `python3 scripts/danilo/papel.py contato {pasta}` e olhe {pasta}/_papel_contato.jpg: nada cortado na borda, nada encavalado; corrija até ficar limpo.
"""


# Padrão próprio de um projeto (danilo.PROJETOS_DRIVE[...]["estilo"]): troca as instruções de mídia
# do PROMPT_EDICAO. O motor tem os recursos (motor.py: "estilo", "tela_dividida", "raio", "alfa").
ESTILOS = {
    "instalivros": {
        "topo": ("Você é o Danilo, o editor de vídeos (IA) do projeto Instalivros (Infopro Hub, cliente {cliente}). "
                 "Está rodando em segundo plano: o Davi não vê este terminal. Nada do Eu.davi/Davi Queiroz vale aqui "
                 "(voz, CTA, pinturas, música clássica): o manual vale só como técnica de edição.\n"),
        "midias": """   - PADRÃO INSTALIVROS v2 (consolidado em 18/11 com os ajustes que o Davi pediu no vídeo 3-livros-escondidos; SAI NA PRIMEIRA VERSÃO, sem ele pedir). Estas regras VENCEM qualquer linha mais antiga abaixo ou dos aprendizados que diga o contrário:
     * Capa de livro: parada, com "alfa": true na mídia da capa (o motor não embute 10% de zoom). Nos trechos de tela cheia do Davi (inclusive com capa) o avatar fica perto: zoom FIXO 1,4 seco com "forcar": true, ex. {{"tipo":"seco","z":1.4,"foco_x":0.62,"foco_y":0.7,"forcar":true}} (sem "forcar" o motor zera o zoom onde há capa). Isso substitui "capa sem nenhum zoom".
     * Velocidade 1,1 em TODO vídeo: "velocidade": 1.1 no projeto.json (pedido do Davi em 20/11, vale para os próximos).
     * GIF logo na abertura (0 a ~4,7 s), dentro do desenho da folha, à direita ({{"x":640,"y":330,"w":330,"raio":28}}), relacionado ao tema do gancho, além dos 2–3 GIFs do meio.
     * Zoom do Davi: poucos zooms LENTOS e longos, encadeados (cada um parte de onde o anterior parou), só subindo de 1,0 até no máximo ~1,26, 15–50 s cada, entre as capas. Nunca vai-e-volta curto, nunca corte seco (dá tremida). Rosto centralizado (foco_x), e a capa nunca cobre o rosto.
     * Abertura (tela dividida): o vídeo/folha de cima SEM fade (o fade deixa o Davi aparecer duplicado), headline em papel rasgado desde o 1º segundo e a folha cabendo com folga nos dois lados (nenhuma letra cortada: confira o contato). A metade de cima do gancho também é folha com desenhos à mão animados ligados à fala (não vídeo parado).
     * Fora das capas: folhas de cima com desenhos à mão ANIMADOS em todos os trechos (folhas_cenas.py), nunca folha em branco: confira que não há vão de mais de 1 s entre o desenho e a fala. Nada embaixo da legenda (tudo acima de y ~1150).
     * Som: clique de entrada + som de rasgo de papel (som-papel-rasgo.wav) em cada entrada de trecho e em cada troca de folha, VOLUME 0,25 (0,7 é alto demais).
     * GIFs: 2–3 por vídeo, nas folhas, relacionados ao assunto da fala daquele instante (Tenor: tenor.com/search/<termo>-gifs, mp4 direto, -g 10, raio 28), em área livre e sem cobrir texto; GIFs variados, sem repetir; fonte em imagens/gifs_fontes.json.
     * Legenda amarela tamanho 62. CTA final (seguir + comentar a palavra) em folha desenhada em TELA CHEIA. No encerramento entra o vídeo do Instalivros (app com fundo verde, midias[].chroma) sobre o Davi: procure o arquivo real; se não achar, termine no CTA e AVISE no resumo (nunca invente demonstração).
     * Todo ajuste novo que o Davi pedir na conversa: aplique, ANOTE como regra (aprender.py anotar) e, se for fixo, ele passa a valer aqui na 1ª versão do próximo vídeo.
   - PADRÃO INSTALIVROS (reel Dd4zAcSiWmV, aprovado pelo Davi em 19/10; aprendizado SIGA SEMPRE): sem pinturas, sem cantos arredondados, sem música clássica.
     * Zooms (pedido do Davi em 20/10): o expert sempre mais perto e vários zooms. Em "zooms", blocos colados cobrindo o vídeo TODO, base z=1.18 ({{"tipo":"seco","z":1.18}}); zoom in = {{"tipo":"lento","de":1.18,"z":1.28–1.30}} em frase que cresce; zoom out = {{"tipo":"lento","de":1.30,"z":1.18}} logo depois; zoom seco = {{"tipo":"seco","z":1.32–1.36}} de 2–4 s nas frases fortes (CTA, lista, conclusão). Um movimento a cada ~6–10 s, máximo 1.36.
     * "estilo": "instalivros" e "formato": "classico" no escolhas.json (o montar leva pro projeto.json; se não levar, ponha no projeto.json).
     * Abertura (~5 s, enquanto fala o gancho): "tela_dividida": {{"inicio": <t>, "fim": <t>}} (o apresentador desce pra metade de baixo) + em "midias" um VÍDEO de apoio ligado ao tema na metade de cima: {{"tipo":"video","arquivo":...,"inicio","fim","x":0,"y":0,"w":1080,"h":960,"raio":0}}. Vídeo livre (Wikimedia Commons, Pexels/Pixabay se der pra baixar sem login), fonte em imagens/fontes.json. Se não achar vídeo, use uma FOTO realista (tipo imagem, raio 0) no mesmo lugar.
     * Headline em PAPEL RASGADO no meio da tela: `python3 scripts/danilo/instalivros.py papel {pasta}/imagens/headline.png "linha 1" "linha 2" "linha 3"` (fala exata do gancho, 3 linhas) e em "midias" {{"tipo":"imagem","alfa":true,"arquivo":".../headline.png","inicio","fim" (= tela dividida),"x":40,"y":960-h/2,"w":1000,"h":<o 2º número que o comando imprime>}}. Com o papel, ponha "palavras_head": 0 (sem headline amarela por cima) ou apague as legendas tipo head do projeto.json; as legendas normais só entram depois da abertura.
     * Legendas: amarelas, pequenas, 3 a 6 palavras, no meio (o estilo já deixa menores).
     * Livros: quando ele citar cada livro, a CAPA certa no centro embaixo da legenda e o contador em cima, os dois com os MESMOS tempos (3–5 s): capa {{"tipo":"imagem","raio":0,"x":(1080-w)/2,"y":1180,"w":420,"h":620}} e contador `python3 scripts/danilo/instalivros.py contador {pasta}/imagens/livro1.png "LIVRO 1/3"` como {{"tipo":"imagem","alfa":true,"x":(1080-w)/2,"y":1100,"w" e "h": os números que o comando imprime}}. Capa: Open Library (https://covers.openlibrary.org/b/isbn/<isbn>-L.jpg), Google Books ou a editora; edição brasileira de preferência; registre a fonte em imagens/fontes.json. Se só achar edição em outro idioma, diga no resumo. Nunca contador sem capa.
     * Fotos de apoio: poucas (2 ou 3 no vídeo), REALISTAS, cobrindo a TELA INTEIRA 2–3 s, com a legenda por cima: {{"tipo":"imagem","raio":0,"x":0,"y":0,"w":1080,"h":1920}}. Fotos livres (Wikimedia Commons/Pexels/Unsplash), que casem com a frase; fonte em imagens/fontes.json. Nada repetido.
     * Sem "musica" (ou uma trilha livre bem baixa só se ajudar; diga qual e a licença). "destaques": [] (o reel de referência não tem INSTALIVROS fixo na tela).""",
    },
}


def editar(arquivo, e):
    nome = arquivo.name
    log("bruto novo:", nome)
    id_ = danilo.preparar(arquivo, log=log)
    ctx = json.loads((danilo.pasta(id_) / "contexto.json").read_text())
    titulo = (ctx.get("card") or {}).get("titulo") or nome
    no_lote(e, id_, nome, titulo)
    if danilo.ESTILO:     # projeto com padrão próprio (ex.: Instalivros): não pergunta o formato, já edita
        danilo.db("UPDATE public.edicoes_video SET formato = 'classico', status = 'na_fila', atualizado_em = now() WHERE id = %s",
                  (id_,))
        log("na fila para editar no estilo", danilo.ESTILO + ":", titulo)
        return id_
    if not danilo.PRINCIPAL:
        danilo.perguntar_formato(id_)          # outros projetos: o Davi escolhe clássico ou papel animado (18/10)
        log("esperando o Davi escolher o formato:", titulo)
        return id_
    # Eu.davi: desde o piloto IMG_2106 aprovado (26/10) não pergunta mais o formato: "classico" = quadro preto
    # animado (PASSO_QUADRO). O papel antigo só se o Davi pedir (formato 'papel' na edição).
    danilo.db("UPDATE public.edicoes_video SET formato = 'classico', status = 'na_fila', atualizado_em = now() WHERE id = %s",
              (id_,))
    log("na fila para editar no padrão aprovado (quadro preto):", titulo)
    return id_


def editar_no_formato(id_, e):
    """O Davi escolheu o formato: agora o Claude edita (e, no papel, desenha as cenas)."""
    pasta = danilo.pasta(id_)
    ctx = json.loads((pasta / "contexto.json").read_text())
    nome = ctx.get("bruto") or id_
    titulo = (ctx.get("card") or {}).get("titulo") or nome
    formato = danilo.db("SELECT formato FROM public.edicoes_video WHERE id = %s", (id_,))[0][0] or "classico"
    estilo = ESTILOS.get(danilo.ESTILO)
    quadro = formato == "classico" and not estilo and danilo.PRINCIPAL     # Eu.davi: o padrão do piloto IMG_2106
    danilo.db("UPDATE public.edicoes_video SET preparando_desde = now() WHERE id = %s", (id_,))
    log("editando", titulo, "no formato", "quadro" if quadro else formato)
    danilo._msg(id_, "Danilo editando: retomadas, headline, " + ("cenas do papel…" if formato == "papel" else
                                                                 "quadro preto animado…" if quadro else "pinturas…"))
    prompt = PROMPT_EDICAO.format(
        id=id_, pasta=pasta, cliente=danilo.CLIENTE, referencia=_referencia(e),
        formato_midias=(estilo["midias"].format(id=id_, pasta=pasta) if estilo else
                        MIDIAS_PAPEL if formato == "papel" else MIDIAS_QUADRO if quadro else MIDIAS_CLASSICO.format(id=id_)),
        formato_passo=(PASSO_PAPEL.format(pasta=pasta) if formato == "papel" and not estilo else
                       PASSO_QUADRO.format(pasta=pasta) if quadro else ""))
    if estilo:
        prompt = estilo["topo"].format(cliente=danilo.CLIENTE) + prompt.split("\n", 1)[1].replace(
            ", imagens/musica.ogg (Gymnopédie nº 1, CC0, já aprovada)", "").replace(
            '   - "musica": {{"arquivo": "{pasta}/imagens/musica.ogg", "volume": 0.12, "abaixar": 0.35}}.\n'.format(pasta=pasta), "").replace(
            '   - "enfases": 2 ou 3 tempos de frases de impacto (zoom seco).\n', "").replace(
            '   - "destaques": se falar INSTALIVROS: [{"texto": "INSTALIVROS", "inicio": <1ª menção>}].\n', "")
    ok, texto = rodar_claude(prompt, minutos=150 if quadro else 90,
        atividade=danilo.db("SELECT atividade_id FROM public.edicoes_video WHERE id = %s", (id_,))[0][0] or e.get("atividade"))
    if not ok or f"PRONTO: {id_}" not in texto:
        raise RuntimeError(f"o Claude não terminou a edição: {(texto or '')[-250:]}")
    resumo = re.sub(r"\n?PRONTO:.*$", "", texto.strip()).strip()
    log("claude:", resumo[:400])
    proj = json.loads((pasta / "projeto.json").read_text())
    if proj.get("formato") != formato:               # garante o formato escolhido (o motor decide por ele)
        proj["formato"] = formato
        (pasta / "projeto.json").write_text(json.dumps(proj, ensure_ascii=False, indent=1))
    if quadro and not (proj.get("tela_dividida") and any(m["id"].startswith("folhas-") for m in proj.get("midias", []))):
        raise RuntimeError("a edição saiu sem o quadro preto animado (padrão do IMG_2106): faltou o folhas.py aplicar")
    st = danilo.nova_versao(id_)
    if st[0] == "erro":
        raise RuntimeError(st[1] or "a prévia falhou")
    aviso = "" if ctx.get("card") else " Não achei o card deste vídeo pela fala: me diga qual é."
    if "comprimido" in nome.lower():   # veio pelo WhatsApp como vídeo, não como documento (~720p)
        aviso += (" ⚠️ Este bruto veio comprimido pelo WhatsApp (uns 720p): o final fica com menos qualidade."
                  " Para Full HD, mande no grupo como Documento.")
    danilo.db("UPDATE public.edicoes_video SET mensagem = %s WHERE id = %s", (f"Danilo: {resumo[:500]}{aviso}", id_))
    danilo.db("UPDATE public.edicoes_video SET preparando_desde = NULL, atualizado_em = now() WHERE id = %s", (id_,))
    danilo.ligar_tarefas()
    log("pronto para revisão:", titulo)


def atender_formato():
    """Edição com o formato escolhido pelo Davi (status 'na_fila' + formato): edita."""
    linha = danilo.db("""UPDATE public.edicoes_video e SET status = 'editando', atualizado_em = now()
                         WHERE e.id = (SELECT id FROM public.edicoes_video WHERE cliente_id = %s AND status = 'na_fila'
                                       AND formato IS NOT NULL ORDER BY atualizado_em LIMIT 1 FOR UPDATE SKIP LOCKED)
                         RETURNING e.id""", (danilo.CLIENTE,))
    if not linha:
        return False
    id_ = str(linha[0][0])
    try:
        editar_no_formato(id_, estado())
    except Exception as erro:
        log("edição falhou:", id_, traceback.format_exc()[-600:])
        danilo.db("UPDATE public.edicoes_video SET status = 'erro', preparando_desde = NULL, mensagem = %s WHERE id = %s",
                  (f"Danilo não conseguiu editar sozinho: {str(erro)[:250]}", id_))
    return True


LIVRE_MIN_GB = 3    # folga pra prévias e o final; se o bruto ainda não está no Mac, soma 2× o tamanho dele


def espaco_ok(e, bruto):
    """Sem espaço o Drive não entrega o bruto e a cópia fica esperando à toa.
    Então nem pega o vídeo: avisa na tarefa do lote (uma vez) e tenta no próximo ciclo."""
    import shutil
    livre = shutil.disk_usage(Path.home()).free / 1e9
    if isinstance(bruto, danilo.Remoto):        # vem pelo rclone: precisa caber a cópia
        precisa = LIVRE_MIN_GB + 1.2 * bruto.tamanho / 1e9
    else:
        precisa = LIVRE_MIN_GB + (0 if danilo.no_mac(bruto) else 2 * bruto.stat().st_size / 1e9)
    if livre >= precisa:
        if e.pop("sem_espaco", None):
            salvar_estado(e)
            log(f"espaço ok de novo ({livre:.0f} GB livres): seguindo")
        return True
    if not e.get("sem_espaco"):
        e["sem_espaco"] = True
        salvar_estado(e)
        log(f"parado: só {livre:.1f} GB livres no Mac (preciso de {precisa:.0f})")
        progresso(e.get("atividade"), None if not e.get("total") else int(20 + 80 * e.get("feitos", 0) / e["total"]),
                  f"⚠️ Parado: o Mac está com só {livre:.0f} GB livres e não cabe baixar e editar o próximo bruto. "
                  f"Libere uns {precisa - livre + 2:.0f} GB que eu continuo sozinho ({bruto.name.replace(danilo.EM_EDICAO, '')} é o próximo).")
    return False


def avisar_quebrados(e):
    """Bruto que chegou cortado é avisado logo que aparece no Mac, com o motivo,
    e não espera o resto do lote (antes o aviso só saía no fim, horas depois).
    O aviso fica no topo da observação da tarefa do lote até o Davi reenviar."""
    global _alerta
    for q in [q for q in danilo._quebrados if not Path(q).exists()]:
        danilo._quebrados.pop(q)                 # apagado ou trocado: some do aviso
    itens = [f"{Path(q).stem.replace(danilo.EM_EDICAO, '')} ({m})" for q, m in sorted(danilo._quebrados.items())]
    _alerta = (f"{ALERTA} {', '.join(itens)}. Mande de novo do celular e deixe o app do Drive aberto até "
               "terminar o envio (ou use AirDrop para a pasta Para o Danilo, na Mesa). Enquanto isso sigo com os outros."
               ) if itens else ""
    if _alerta == e.get("aviso_quebrados", ""):
        return
    e["aviso_quebrados"] = _alerta
    salvar_estado(e)
    log("brutos quebrados:", itens or "nenhum (reenviados)")
    if not e.get("atividade"):
        return
    r = danilo.db("SELECT coalesce(observacao, '') FROM public.atividades WHERE id = %s", (e["atividade"],))
    linhas = (r[0][0] if r else "").split("\n")
    if linhas[0].startswith(ALERTA):
        linhas = linhas[1:]                      # troca o aviso anterior pelo novo
    danilo.db("UPDATE public.atividades SET observacao = %s WHERE id = %s",
              ("\n".join(([_alerta] if _alerta else []) + linhas).strip()[:900], e["atividade"]))


def _mtime(f):
    """Quando o arquivo chegou (mais novo primeiro). Entrada do Drive sem stat: vai por último."""
    try:
        return f.stat().st_mtime
    except Exception:  # noqa: BLE001
        return 0


def atender_drive():
    """Um bruto por vez, o mais novo primeiro. Edição em revisão não segura a fila (18/11)."""
    e = estado()
    brutos = danilo.novos()          # antes da espera do piloto: o bruto quebrado é avisado na hora
    avisar_quebrados(e)
    # 18/11 (Davi: "não pode ter isso: se está em revisão, ele já pula para o próximo e assim vai"): o Danilo NÃO espera mais a aprovação do
    # piloto. Edição em "revisar" fica à espera do Davi e ele segue para o vídeo seguinte, do mais novo para o mais antigo.
    if e.get("aguardando_piloto"):
        e = {}
        salvar_estado(e)
        log("fim da espera por aprovação de piloto: seguindo com os vídeos da pasta")
    brutos.sort(key=lambda f: -_mtime(f))
    if not brutos and danilo._quebrados and e.get("atividade"):
        # Os outros estão prontos: o lote só espera o reenvio (o aviso já saiu em avisar_quebrados).
        if not e.get("esperando_reenvio"):
            e["esperando_reenvio"] = True
            salvar_estado(e)
            log("parado: esperando o reenvio dos brutos quebrados")
            progresso(e["atividade"], int(20 + 80 * e.get("feitos", 0) / max(e.get("total", 0) + len(danilo._quebrados), 1)),
                      f"{e.get('feitos', 0)} prontos em Revisar edição. Só falta o reenvio dos vídeos acima; edito sozinho quando chegarem.",
                      "andamento")
        return False
    if e.pop("esperando_reenvio", None):
        salvar_estado(e)
    # Processo do launchd não consegue fazer o Drive baixar (a leitura trava ou
    # dá timeout). A pasta Precisa de edição fica "disponível off-line": o
    # próprio Drive baixa, e o Danilo só pega o bruto que já está no Mac.
    baixados = [b for b in brutos if danilo.no_mac(b)]
    if brutos and not baixados:
        if not e.get("esperando_drive"):
            e["esperando_drive"] = True
            salvar_estado(e)
            log(f"esperando o Google Drive baixar {len(brutos)} bruto(s) (pasta off-line)")
            progresso(e.get("atividade"), None if not e.get("total") else int(20 + 80 * e.get("feitos", 0) / e["total"]),
                      f"Esperando o Google Drive baixar os brutos no Mac ({len(brutos)} na fila). "
                      "Se demorar, confira se o Drive está aberto e se a pasta Precisa de edição está disponível off-line "
                      "(ou mande por AirDrop e arraste para a pasta Para o Danilo, na Mesa).",
                      faltam_videos=e.get("total", 0) - e.get("feitos", 0), espera_min=10)
        return False
    if e.pop("esperando_drive", None):
        salvar_estado(e)
    brutos = baixados + [b for b in brutos if b not in baixados]
    if brutos and not espaco_ok(e, brutos[0]):
        return False
    if not brutos:
        # Só fecha o lote quando todos foram editados de verdade (bruto com erro
        # ou ainda subindo não conta: a tarefa continua em andamento).
        if (e.get("piloto") or e.get("atividade")) and e.get("feitos", 0) >= e.get("total", 0):
            progresso(e.get("atividade"), 100, "Lote editado: todos os vídeos estão em Precisa de você › Revisar edição.",
                      "aguardando_aprovacao")
            salvar_estado({})
            # Todos já aprovados? Conclui aqui (senão, o último "Aprovar" conclui no servidor).
            if e.get("atividade") and not danilo.db("""SELECT 1 FROM public.edicoes_video WHERE atividade_id = %s
                                                         AND status NOT IN ('aprovado', 'cancelado') LIMIT 1""", (e["atividade"],)):
                danilo.db("UPDATE public.atividades SET situacao = 'concluida', concluida = true WHERE id = %s", (e["atividade"],))
        return False
    piloto = False      # sem piloto: ver o comentário no começo de atender_drive
    try:
        id_ = editar(brutos[0], e)
    except Exception as erro:
        log("edição falhou:", brutos[0].name, traceback.format_exc()[-600:])
        r = danilo.db("SELECT id FROM public.edicoes_video WHERE bruto_drive LIKE %s ORDER BY criado_em DESC LIMIT 1",
                      (f"%{brutos[0].name}",))
        if r:
            danilo.db("UPDATE public.edicoes_video SET status = 'erro', mensagem = %s WHERE id = %s",
                      (f"Danilo não conseguiu editar sozinho: {str(erro)[:450]}", r[0][0]))
        return True
    e["feitos"] = e.get("feitos", 0) + 1
    e.setdefault("total", e["feitos"] + len(brutos) - 1)
    if piloto:
        e["aguardando_piloto"] = id_
        log("piloto do lote em revisão; os outros", len(brutos) - 1, "esperam a aprovação")
    salvar_estado(e)
    if e.get("atividade"):
        if piloto:
            progresso(e["atividade"], 20, "Piloto pronto em Precisa de você › Revisar edição. Quando aprovar, edito os outros "
                      "com os mesmos ajustes.", "aguardando_aprovacao")
        else:
            # 31/10: no estilo do projeto, editar() só põe na fila (atender_formato edita depois): não é "pronto"
            # ainda — a tarefa ficava em 100% "fazendo agora" com o vídeo fora de Revisar edição.
            na_fila = danilo.db("SELECT 1 FROM public.edicoes_video WHERE id = %s AND status = 'na_fila'", (id_,))
            if na_fila:
                progresso(e["atividade"], min(90, int(20 + 80 * (e["feitos"] - 1) / max(e["total"], 1))),
                          f"Editando o vídeo {e['feitos']} de {e['total']}. Quando ficar pronto, aparece em Revisar edição.",
                          faltam_videos=max(e["total"] - e["feitos"] + 1, 0))
            else:
                progresso(e["atividade"], int(20 + 80 * e["feitos"] / max(e["total"], 1)),
                          f"Agora: {e['feitos']} de {e['total']} prontos em Revisar edição; começando o próximo.",
                          faltam_videos=max(e["total"] - e["feitos"], 0))
    return True


# ---------------------------------------------------------------- tarefas do Danilo
PROMPT_TAREFA = """Você é o Danilo, o editor de vídeos (IA) do projeto {projeto} (Infopro Hub, cliente {cliente}). Está rodando em segundo plano: o Davi não vê este terminal.

Leia primeiro docs/agentes/danilo-editor.md inteiro e os seus aprendizados: `python3 scripts/inteligencia/ler.py --cliente {cliente} --agente danilo`.

O Davi te passou esta tarefa no Infopro:
---
{titulo}
{descricao}
---

{drive}Para outros pedidos (ex.: refazer algo numa edição existente em ~/.infopro-hub/danilo/edicoes/<id>/), use `python3 scripts/danilo/danilo.py` (montar, conferir, ouvir, pintura…).
Vídeo novo que você fizer (dark, por exemplo) precisa chegar ao Davi com o player para aprovar: registre cada um com `python3 scripts/danilo/danilo.py registrar-dark <pasta> "<título>" --tarefa {tarefa}` (vai para Precisa de você › Revisar edição). Deixar só numa pasta do Mac não vale: o Davi não vê.
Não publique nada e não mande mensagem para ninguém.
Cada passo seu aparece sozinho para o Davi na tarefa: escreva a descrição de cada comando (campo description) em português simples, dizendo o que está fazendo.

No fim, escreva 1 ou 2 frases simples em português para o Davi dizendo o que você fez."""

PROMPT_DRIVE = ("Editar brutos que estão em Eu.davi › Precisa de edição NÃO é com você aqui: o serviço do Danilo pega "
                "sozinho (piloto primeiro). Se a tarefa for só isso, não faça nada e responda que o serviço já está cuidando.\n")
PROMPT_OUTRO_PROJETO = ("Você é o Danilo DESTE projeto: use só o que é dele (cards, roteiros, aprendizados com --cliente {cliente}). "
                        "Nada do Eu.davi/Davi Queiroz vale aqui (voz, Drive, CTA, estilo): o manual vale como técnica de edição.\n")

_tentadas = set()


def _nome_projeto():
    r = danilo.db("SELECT nome_especialista FROM public.clientes WHERE id = %s", (danilo.CLIENTE,))
    return r[0][0] if r else danilo.CLIENTE


def atender_tarefa():
    did = _danilo_id()
    if not did:
        return False
    linha = danilo.db("""UPDATE public.atividades a SET situacao = 'andamento', progresso = 5,
                           observacao = 'Danilo começou: lendo a tarefa…'
                         WHERE a.id = (SELECT a2.id FROM public.atividades a2
                                       WHERE a2.cliente_id = %s AND a2.responsavel_id = %s AND a2.deleted_at IS NULL
                                         AND NOT a2.concluida AND coalesce(a2.situacao, 'fila') = 'fila'
                                         -- "Começar agora" (▶️, botão da fila do Davi): tenta de novo mesmo se já falhou.
                                         AND (NOT (a2.id = ANY(%s::uuid[])) OR coalesce(a2.observacao, '') LIKE '▶️%%')
                                         -- "Editar: <vídeo>" é do laço do Drive (danilo.ligar_tarefas).
                                         AND NOT (coalesce(a2.tipo, '') = 'edicao' AND a2.video_vertical_id IS NOT NULL)
                                       ORDER BY a2.created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
                         RETURNING a.id, a.titulo, a.descricao""", (danilo.CLIENTE, did, list(_tentadas)))
    if not linha:
        return False
    aid, titulo, descricao = str(linha[0][0]), linha[0][1], linha[0][2] or ""
    log("tarefa:", titulo[:150])
    # Pedido de editar os brutos da pasta: o laço do Drive faz; a tarefa acompanha o lote.
    if danilo.PRINCIPAL and re.search(r"precisa de edi[cç][aã]o", f"{titulo} {descricao}", re.I) and re.search(r"edit", titulo, re.I):
        e = estado()
        e["atividade"] = aid
        salvar_estado(e)
        progresso(aid, 10, "Agora: editando os brutos da pasta Precisa de edição (piloto primeiro).")
        return True
    try:
        ok, texto = rodar_claude(PROMPT_TAREFA.format(titulo=titulo, descricao=descricao, cliente=danilo.CLIENTE, projeto=_nome_projeto(), tarefa=aid,
                                                      drive=PROMPT_DRIVE if danilo.PRINCIPAL
                                                      else PROMPT_OUTRO_PROJETO.format(cliente=danilo.CLIENTE)),
                                 minutos=45, turnos=80, atividade=aid)
        if not ok:
            raise RuntimeError(texto)
        progresso(aid, 100, f"Danilo: {texto.strip()[:800]}", "aguardando_aprovacao")
    except Exception as erro:
        _tentadas.add(aid)
        log("tarefa falhou:", titulo[:80], traceback.format_exc()[-500:])
        danilo.db("""UPDATE public.atividades SET situacao = 'fila', progresso = NULL, observacao = %s
                     WHERE id = %s AND situacao = 'andamento'""", (f"⚠️ Não consegui fazer sozinho: {str(erro).strip()[:400]}", aid))
    return True


# Último sinal (16/10): a cada minuto, numa thread própria (o laço principal fica
# preso enquanto o Claude trabalha). A Visão geral mostra "Danilo parado desde
# HH:MM" quando passa de 3 min sem sinal.
_iniciado_em = datetime.now(timezone.utc)


def gravar_sinal():
    reusar_nesta_thread()
    while True:
        try:
            danilo.db("""INSERT INTO public.servicos_sinal (user_id, servico, ultimo_sinal, iniciado_em)
                       SELECT user_id, 'danilo', now(), %s FROM public.clientes WHERE id = %s
                       ON CONFLICT (user_id, servico) DO UPDATE
                       SET ultimo_sinal = now(), iniciado_em = EXCLUDED.iniciado_em""", (_iniciado_em, danilo.CLIENTE))
        except Exception as e:  # rede caiu etc.: tenta de novo na próxima volta
            log("sinal: erro —", repr(e)[:200])
        time.sleep(60)


# ---------------------------------------------------------------- editor pela web
def atender_pedido():
    """Pedido feito no navegador (edicoes_pedidos): 'versao' traz o projeto mexido
    → nova versão pelo servidor; 'aprovar' → Full HD, Drive e Dalila. Depois sobe
    a prévia/projeto pra nuvem."""
    linha = danilo.db("""UPDATE public.edicoes_pedidos p SET status = 'fazendo', atualizado_em = now()
                         WHERE p.id = (SELECT id FROM public.edicoes_pedidos WHERE status = 'na_fila'
                                       ORDER BY criado_em LIMIT 1 FOR UPDATE SKIP LOCKED)
                         RETURNING p.id, p.edicao_id, p.tipo, p.projeto""")
    if not linha:
        return False
    pid, eid, tipo, projeto = str(linha[0][0]), str(linha[0][1]), linha[0][2], linha[0][3]
    log("pedido da web:", tipo, eid)
    try:
        if not (danilo.pasta(eid) / "projeto.json").exists():
            raise RuntimeError("a pasta desta edição não está neste Mac")
        if tipo == "versao":
            st, msg = danilo.nova_versao(eid, projeto=projeto if isinstance(projeto, dict) else json.loads(projeto))
        else:
            st, msg = danilo.aprovar_pelo_servidor(eid)
        if st == "erro":
            raise RuntimeError(msg or "o servidor deu erro")
        danilo.sincronizar_nuvem(eid)
        danilo.db("UPDATE public.edicoes_pedidos SET status = 'feito', atualizado_em = now() WHERE id = %s", (pid,))
    except Exception as erro:
        log("pedido falhou:", pid, traceback.format_exc()[-400:])
        danilo.db("UPDATE public.edicoes_pedidos SET status = 'erro', mensagem = %s, atualizado_em = now() WHERE id = %s",
                  (str(erro)[:300], pid))
    return True


def sincronizar():
    """Versão nova feita no Mac (mini editor, chat do Danilo, edição automática)
    que ainda não subiu: sobe o projeto, a prévia e a onda (uma por vez)."""
    for (eid,) in danilo.db("""SELECT id FROM public.edicoes_video
                               WHERE status IN ('revisar', 'aprovado') AND atualizado_em > now() - interval '30 days'
                                 AND (previa_url IS NULL OR previa_url NOT LIKE '%%/previa-v' || versao || '.mp4'
                                      OR projeto_em IS NULL OR projeto_em < atualizado_em)
                               ORDER BY atualizado_em DESC LIMIT 5"""):
        try:
            if danilo.sincronizar_nuvem(str(eid)):
                return True
        except Exception as erro:
            log("nuvem: não subi", eid, str(erro)[:200])
    return False


def reenfileirar():
    """Ao ligar: o que ficou pela metade quando o serviço caiu/reiniciou volta pra fila
    (20/10: um "aprovar" ficou 5 h em 'fazendo' e o Davi achou que o Danilo parou).
    Só este serviço anda com esses pedidos e edições, então ao ligar nada está em curso."""
    # Pedidos do editor web: só o principal atende (são de qualquer projeto).
    pedidos = danilo.db("""UPDATE public.edicoes_pedidos SET status = 'na_fila', atualizado_em = now(),
                             mensagem = 'Retomado: o serviço do Danilo reiniciou no meio'
                           WHERE status = 'fazendo' RETURNING id, tipo, edicao_id""") if danilo.PRINCIPAL else []
    # Edição já no formato escolhido, cortada no meio: o Claude refaz do começo.
    danilo.db("UPDATE public.edicoes_video SET preparando_desde = NULL WHERE cliente_id = %s AND preparando_desde IS NOT NULL AND status <> 'editando'", (danilo.CLIENTE,))
    edicoes = danilo.db("""UPDATE public.edicoes_video SET status = 'na_fila', atualizado_em = now(),
                             mensagem = 'Retomando a edição (o serviço do Danilo reiniciou no meio)…'
                           WHERE cliente_id = %s AND status = 'editando' AND formato IS NOT NULL RETURNING id""", (danilo.CLIENTE,))
    # Bruto que estava sendo preparado (baixando/transcrevendo): a edição sai e o bruto,
    # ainda "[EM EDIÇÃO]" e sem edição registrada, é pego de novo como órfão.
    preparo = danilo.db("""UPDATE public.edicoes_video SET status = 'cancelado', atualizado_em = now(),
                             mensagem = 'Refeito: o serviço do Danilo reiniciou enquanto preparava o bruto'
                           WHERE cliente_id = %s AND status = 'editando' AND formato IS NULL RETURNING id""", (danilo.CLIENTE,))
    for nome, linhas in (("pedidos", pedidos), ("edições", edicoes), ("preparos", preparo)):
        if linhas:
            log(f"retomando {len(linhas)} {nome} que ficaram pela metade:", ", ".join(str(l[0])[:8] for l in linhas))


def laco_web():
    reusar_nesta_thread()
    while True:
        try:
            if atender_pedido() or sincronizar():
                continue
        except Exception as erro:
            log("erro no laço da web:", repr(erro)[:300])
            time.sleep(30)
        time.sleep(10)


if __name__ == "__main__":
    if "--uma-vez" in sys.argv:
        danilo.ligar_tarefas()
        while atender_tarefa() or atender_drive():
            pass
        sys.exit(0)
    # 20/10: uma conexão por laço, reaberta só quando cai (com 4 Danilos, abrir uma por consulta
    # pesava no servidor do banco e deixava o app lento).
    reusar_nesta_thread()
    log("serviço do Danilo iniciado" + ("" if danilo.PRINCIPAL else f" (projeto {_nome_projeto()})"))
    try:
        reenfileirar()
    except Exception as erro:
        log("não consegui retomar o que ficou pela metade:", repr(erro)[:200])
    if danilo.PRINCIPAL:   # sinal do Mac e editor web: um só serviço (o do Davi) para todos os projetos
        threading.Thread(target=gravar_sinal, daemon=True).start()
        threading.Thread(target=laco_web, daemon=True).start()   # pedidos do editor web não esperam a edição automática
    ultima_drive = 0.0
    while True:
        try:
            danilo.ligar_tarefas()
            if danilo.PRINCIPAL:
                danilo.guardar_editados(log)
            # Vídeo que já está na fila vem antes de tarefa nova (31/10: um piloto passou na frente da edição).
            if atender_formato():
                continue
            if atender_tarefa():
                continue
            if danilo.OLHA_DRIVE and time.time() - ultima_drive > 60:       # a cada minuto olha as pastas de entrada
                ultima_drive = time.time()
                if atender_drive():
                    ultima_drive = 0.0                # editou um: já olha o próximo
        except OSError as erro:
            log("Drive/rede:", str(erro)[:200])
            time.sleep(60)
        except Exception as erro:
            log("erro no laço:", repr(erro)[:300])
            time.sleep(30)
        time.sleep(20)
