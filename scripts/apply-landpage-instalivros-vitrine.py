"""Cria (ou atualiza o RASCUNHO) da land page do Instalivros no estilo vitrine. Não publica: `publicada` e `status` ficam como estão.

Uso: python3 scripts/apply-landpage-instalivros-vitrine.py
"""
import json
from migration_db import connect

CLIENTE = 'e354f4be-8a8d-4c34-8f47-f85e5981b8d3'
NOME = 'Instalivros · Oferta'
SLUG = 'instalivros-oferta'
ARMAZEM = 'https://ucjyobemrxqfcoopkcgb.supabase.co/storage/v1/object/public/quiz-imagens/roy'
APP = '/quiz/instalivros'
AZUL = 'linear-gradient(100deg,#27B6FF 0%,#1788F5 50%,#0A68E0 100%)'
FUNDO = ('linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px) 0 0/64px 64px, '
         'linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px) 0 0/64px 64px, #030A18')

visual = {
    'ok': '#3DDC97', 'base': '#030A18', 'card': '#0C1830', 'barra': '#030A18', 'botao': AZUL, 'botao_texto': '#FFFFFF',
    'texto': '#F2F6FF', 'texto_2': '#A9B6D1', 'destaque': '#4DB3FF', 'borda_card': '#1C2D4F', 'fundo_css': FUNDO,
    'cartao': {'raio': 24, 'borda': '#1C2D4F', 'fundo': '#0C1830', 'sombra': '0 18px 50px rgba(0,0,0,.45)'},
    'fontes_url': 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=DM+Sans:ital,wght@0,400;0,500;0,700;1,400&display=swap',
    'fonte_texto': '"DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
    'fonte_titulo': '"Bricolage Grotesque", "Trebuchet MS", system-ui, sans-serif',
    'marca': {'antes': 'Insta', 'destaque': 'livros', 'rodape': '© Instalivros · CNPJ 34.278.071/0001-72',
              'imagem': f'{ARMAZEM}/5e78e624-f95c-40a8-b815-86901e731699/9d9f59a8-98f6-4b27-a11c-081aa3ce2739/logo-instalivros.png'},
}


def todos_os_depoimentos(q):
    """Depoimentos reais: os mesmos que já estão na oferta publicada do quiz instalivros-v3."""
    q.execute("select estrutura_publicada->'oferta'->'depoimentos' from quizzes where slug = 'instalivros-v3'")
    d = q.fetchone()[0]
    return json.loads(d) if isinstance(d, str) else d


def depoimentos(q):
    """Na página vão quatro; os outros aparecem na tela dos planos."""
    d = todos_os_depoimentos(q)
    escolhidos = ('Bruno Pereira', 'FalaLucao', 'Perfeito pra escutar', 'Gabriel Venicio')
    return [x for x in d if any(k in x['nome'] + x['texto'] for k in escolhidos)]


oferta = {
    'titulo': 'Desbloqueie o acesso completo ao Instalivros e termine 1 livro por dia, usando menos de 20 minutos por dia, onde você estiver.',
    'prova_social': 'Mais de 950 resumos em áudio e texto, direto no seu celular. 📲',
    'cta_texto': 'Quero ter acesso ao Instalivros',
    'cta_url': 'https://pay.kiwify.com.br/8yXfEl7',   # cada plano tem o seu link; este é o do anual
    'video': {'titulo': 'Veja o Instalivros por dentro',
              'url': f'{ARMAZEM}/dccceb2d-e90d-4d86-be86-1aae7597de10/714e4b90-b5a5-47d4-a3cc-abff47b16e5c/oferta-nova.mp4',
              'poster': f'{ARMAZEM}/dccceb2d-e90d-4d86-be86-1aae7597de10/54c24f6a-21ba-4976-85cf-0636a6149839/oferta-nova-capa.webp'},
    'recebe_titulo': 'Tudo o que você desbloqueia 🔓',
    'bonus_titulo': 'No plano anual, você leva 2 bônus 🎁',
    'bonus': [
        {'titulo': 'Leitura Express', 'texto': 'Aprenda leitura dinâmica na prática, para avançar mais rápido também nos livros que você ler inteiros.'},
        {'titulo': 'MindHacker', 'texto': 'Videoaulas com o método de aprendizado do Dr. Ângelo Thomaz para memorizar melhor o que você lê.'},
    ],
    'comparativo': {
        'titulo': '“Tá, mas por que não ler o livro inteiro?”',
        'colunas': {'comum': 'Jeito comum', 'nosso': 'No Instalivros'},
        'linhas': [
            {'comum': 'Semanas no mesmo livro', 'nosso': '1 livro por dia em menos de 20 minutos'},
            {'comum': 'Precisa parar para ler', 'nosso': 'Ouve no trânsito ou no treino'},
            {'comum': 'Comprar sem saber se vale', 'nosso': 'Conhece antes de escolher o que ler inteiro'},
        ],
        'fecho': 'O resumo não substitui o livro. Ele te ajuda a começar.',
    },
    'objecao': {
        'titulo': 'Já comprou livro que está parado até hoje?',
        'texto': 'Então não precisa acreditar na gente agora. **Teste e tire sua própria conclusão.**',
        'passos': ['Escolha um livro de um assunto que você precisa agora', 'Ouça ou leia o resumo', 'Em até 30 dias, decida se é pra você'],
        'garantia': '**Não gostou? Peça o reembolso** e devolvemos o seu dinheiro.',
    },
    'preco_rotulo': 'ACESSO COMPLETO',
    'preco_sub': 'Escolha entre o trimestral, o semestral e o anual.',
    'selos': ['Pagamento seguro', '30 dias de garantia', '950+ livros', 'Áudio e texto'],
    'depoimentos_titulo': 'Quem usa o Instalivros conta',
    'faq': [
        {'pergunta': 'O que eu recebo?', 'resposta': 'Acesso a mais de 950 resumos de livros no app, em áudio e em texto.'},
        {'pergunta': 'O resumo substitui o livro completo?', 'resposta': 'Não. Ele é para aproveitar o tempo livre e aprender as ideias principais. Se um livro te marcar, vale ler a versão completa.'},
        {'pergunta': 'Dá para usar sem internet?', 'resposta': 'Sim. Você tem acesso offline para ler ou ouvir.'},
        {'pergunta': 'É mensalidade?', 'resposta': 'A assinatura vale pelo período do plano escolhido e renova ao fim dele. Toque em “Quero ter acesso ao Instalivros” para ver as opções.'},
        {'pergunta': 'E se eu não gostar?', 'resposta': 'Você tem 30 dias de garantia.'},
        {'pergunta': 'Onde faço o pagamento?', 'resposta': 'Em um checkout seguro, que abre quando você escolhe o plano.'},
    ],
    'fechamento_titulo': 'Seu próximo livro está a um toque',
    'fechamento': 'Hoje você ainda vai ter um tempo parado. Desbloqueie o Instalivros e use parte dele para aprender.',
    'garantia': 'Garantia de 30 dias. Se não gostar, devolvemos o seu dinheiro.',
    'vitrine': {
        'selo': '🔓 Seu acesso ao Instalivros',
        'destaque': 'termine 1 livro por dia, usando menos de 20 minutos por dia',
        'chamada': 'Veja tudo o que você desbloqueia',
        'preco_titulo': 'Desbloqueie agora',
        'botao_curto': 'Desbloquear 🔓',
        'barra_rotulo': 'Acesso completo',
        'botao_planos': 'Quero ter acesso ao Instalivros',
        'usuarios': '+ de 36 mil usuários',
        'depois_dos_planos': {
            'garantia': {'titulo': '30 dias de garantia para testar sem risco',
                         'texto': 'Entre, escolha seus livros, ouça e leia. Se em até 30 dias você achar que não é para você, peça o reembolso e devolvemos o seu dinheiro.'},
            'depoimentos_titulo': 'Quem já usa o Instalivros',
            'faq_titulo': 'Ficou com alguma dúvida?',
            'faq': [
                {'pergunta': 'Como funciona a garantia de 30 dias?', 'resposta': 'Você tem 30 dias para testar. Se não gostar, peça o reembolso pelo e-mail suporte@instalivros.com e devolvemos o seu dinheiro.'},
                {'pergunta': 'Como recebo o acesso?', 'resposta': 'Depois que o pagamento é aprovado, você recebe por e-mail as informações para entrar no app. Use um e-mail que você acessa.'},
                {'pergunta': 'Quais são as formas de pagamento?', 'resposta': 'Você paga no cartão ou no Pix, em um checkout seguro.'},
                {'pergunta': 'Qual a diferença entre os planos?', 'resposta': 'O que muda é o período de acesso e o valor por mês. O anual é o mais vantajoso e é nele que vêm os 2 bônus.'},
                {'pergunta': 'A assinatura renova?', 'resposta': 'Sim, ela renova ao fim de cada período. Se tiver dúvida sobre cancelamento, fale com a gente em suporte@instalivros.com.'},
                {'pergunta': 'Dá para usar sem internet?', 'resposta': 'Sim. O app tem acesso offline para ler ou ouvir.'},
            ],
        },
        # Valores conferidos nos checkouts em 01/12/2026. O Davi vai ajustar; valor aqui e no checkout têm que ser o mesmo.
        'planos': [
            {'id': 'trimestral', 'nome': 'Trimestral', 'meses': 3, 'preco': 'R$ 39,90', 'detalhe': 'ou 3x de R$ 14,24', 'cta_url': 'https://chk.eduzz.com/7WXGJPDG0A'},
            {'id': 'semestral', 'nome': 'Semestral', 'meses': 6, 'preco': 'R$ 77,90', 'detalhe': 'ou 6x de R$ 14,61', 'cta_url': 'https://chk.eduzz.com/KW8ZR26K01'},
            {'id': 'anual', 'nome': 'Anual', 'meses': 12, 'preco': 'R$ 97,00', 'detalhe': 'ou 12x de R$ 10,03', 'cta_url': 'https://pay.kiwify.com.br/8yXfEl7',
             'destaque': True, 'selo': 'Mais vantajoso', 'extra': '🎁 Com os 2 bônus'},
        ],
        'faixa': {'titulo': 'Sua condição especial foi aplicada!', 'nome': 'Condição especial Instalivros', 'selo': 'Ativa'},
        'cores': {'degrade': AZUL, 'a': '0,124,232', 'b': '0,71,194', 'claro': '77,179,255', 'forte': '#0062C4', 'painel': '#08142B', 'barra': 'rgba(6,16,36,.94)'},
        'telas': [
            {'url': f'{APP}/app-inicio.jpg', 'legenda': 'Um livro grátis por dia'},
            {'url': f'{APP}/app-biblioteca.jpg', 'legenda': 'Escolha o assunto'},
            {'url': f'{APP}/app-livro.jpg', 'legenda': 'Leia ou dê o play'},
            {'url': f'{APP}/app-ouvir.jpg', 'legenda': 'Ouça onde estiver'},
        ],
        'como': {
            'titulo': 'Como funciona o Instalivros',
            'itens': [
                {'icone': '🎯', 'titulo': 'Você escolhe o que quer melhorar', 'texto': 'Marketing, negócios, o lado emocional, a mente: você seleciona o que quer melhorar na sua vida.'},
                {'icone': '📚', 'titulo': 'Os melhores livros para você', 'texto': 'Com base na sua escolha, os melhores livros são selecionados para você.'},
                {'icone': '🔍', 'titulo': 'Nossa equipe extrai as melhores ideias', 'texto': 'De cada livro, a equipe tira o que há de melhor, com base na neurociência do aprendizado.'},
                {'icone': '🧠', 'titulo': 'Para você lembrar depois', 'texto': 'As informações são organizadas para você conseguir lembrar delas mesmo 3 meses depois.'},
            ],
        },
        'porque': {
            'titulo': 'Por que aprender com resumos funciona?',
            'abertura': 'Pensa em quantas vezes você disse que ia ler. **O difícil quase sempre é começar.**',
            'itens': [
                {'icone': '⏱️', 'titulo': 'Cabe no seu dia', 'texto': 'Menos de 20 minutos cabem numa ida ao trabalho, num treino ou antes de dormir.'},
                {'icone': '🎧', 'titulo': 'Dá para ouvir', 'texto': 'Com o áudio, você aprende mesmo com as mãos e os olhos ocupados.'},
                {'icone': '🎯', 'titulo': 'Você vai direto ao que precisa', 'texto': 'Dinheiro, foco, hábitos, carreira: escolha o assunto que resolve a sua fase.'},
                {'icone': '🔁', 'titulo': 'É curto para repetir', 'texto': 'Gostou de uma ideia? Ouça de novo quantas vezes quiser.'},
            ],
            'fecho': '**Mas só ouvir não basta.** Escolha uma ideia de cada resumo e **aplique no mesmo dia.**',
        },
        'recursos': [
            {'icone': '📚', 'titulo': '950+ livros resumidos', 'texto': 'Produtividade, marketing, empreendedorismo e desenvolvimento pessoal.', 'imagem': f'{APP}/app-biblioteca.jpg', 'foco': 40},
            {'icone': '🎧', 'titulo': 'Áudio e texto', 'texto': 'Ouça ou leia o mesmo livro, do jeito que combinar com a hora.', 'imagem': f'{APP}/app-ouvir.jpg', 'foco': 22},
            {'icone': '🎁', 'titulo': 'Livro grátis do dia', 'texto': 'Abra o app e comece pela indicação do dia.', 'imagem': f'{APP}/app-inicio.jpg', 'foco': 28},
            {'icone': '✈️', 'titulo': 'Funciona offline', 'texto': 'Leia ou ouça em qualquer lugar, mesmo sem internet.'},
            {'icone': '🆕', 'titulo': 'Resumos novos todo mês', 'texto': 'Sem pagar a mais por eles.'},
            {'icone': '💬', 'titulo': 'Suporte pelo WhatsApp', 'texto': 'Para tirar suas dúvidas.'},
        ],
    },
}

c = connect()
try:
    q = c.cursor()
    oferta['depoimentos'] = depoimentos(q)
    oferta['vitrine']['depois_dos_planos']['depoimentos'] = [x for x in todos_os_depoimentos(q) if x not in oferta['depoimentos']]
    config = {'escuro': True, 'fundo': FUNDO, 'cor': '#007CE8',
              'blocos': [{'id': 'vitrine1', 'tipo': 'vitrine', 'titulo': 'Oferta do Instalivros', 'vitrine': {'visual': visual, 'oferta': oferta}}]}
    texto = json.dumps(config, ensure_ascii=False)
    q.execute('select id, cliente_id from landpages where slug = %s', (SLUG,))
    existe = q.fetchone()
    if existe:
        assert str(existe[1]) == CLIENTE, 'esse link é de outro projeto'
        q.execute('update landpages set config = %s::jsonb where id = %s', (texto, existe[0]))
    else:
        q.execute('insert into landpages (cliente_id, user_id, nome, slug, config) select id, user_id, %s, %s, %s::jsonb from clientes where id = %s', (NOME, SLUG, texto, CLIENTE))
    q.execute('select nome, slug, status, publicada is null, user_id is not null, jsonb_array_length(config->\'blocos\') from landpages where slug = %s', (SLUG,))
    print('RASCUNHO_OK', q.fetchone(), 'depoimentos:', len(oferta['depoimentos']))
    c.commit()
except Exception:
    c.rollback()
    raise
finally:
    c.close()
