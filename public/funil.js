/* Funil da Operação low ticket: registra os passos da pessoa nas páginas (sem nome, e-mail ou telefone).
   Uso: <script src="/funil.js" data-projeto="<id do projeto>" data-pagina="venda|insta|livros" defer></script>
   Para suas visitas não contarem, abra uma vez com ?nao_contar=1 (volta a contar com ?nao_contar=0). */
(function () {
  var eu = document.currentScript, projeto = eu.getAttribute('data-projeto'), pagina = eu.getAttribute('data-pagina');
  var SB = 'https://ucjyobemrxqfcoopkcgb.supabase.co', CHAVE = 'sb_publishable_Dk8OEOFtfB49sU2EYrUEEg_0-eUs64C';
  var CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  var q = new URLSearchParams(location.search), guarda;
  try { guarda = window.localStorage; guarda.getItem('x'); } catch (e) { var m = {}; guarda = { getItem: function (k) { return m[k] || null; }, setItem: function (k, v) { m[k] = v; }, removeItem: function (k) { delete m[k]; } }; }
  if (q.get('nao_contar') === '1') guarda.setItem('funil_nao_contar', '1');
  if (q.get('nao_contar') === '0') guarda.removeItem('funil_nao_contar');
  if (guarda.getItem('funil_nao_contar') || !/\.vercel\.app$/.test(location.hostname)) return;

  var sessao = guarda.getItem('funil_sessao_' + projeto);
  if (!sessao) { sessao = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)); guarda.setItem('funil_sessao_' + projeto, sessao); }
  var utm = {};
  CAMPOS.forEach(function (c) { var v = q.get(c); if (v) utm[c] = v; });
  if (Object.keys(utm).length) guarda.setItem('funil_utm_' + projeto, JSON.stringify(utm));
  else { try { utm = JSON.parse(guarda.getItem('funil_utm_' + projeto) || '{}'); } catch (e) { utm = {}; } }

  var feito = {};
  function passo(nome) {
    if (feito[nome]) return; feito[nome] = 1;
    try {
      fetch(SB + '/rest/v1/rpc/funil_registrar', { method: 'POST', keepalive: true,
        headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_projeto: projeto, p_sessao: sessao, p_passo: nome, p_utm: utm }) }).catch(function () {});
    } catch (e) {}
  }

  passo(pagina === 'venda' ? 'pagina_abriu' : pagina + '_abriu');

  document.addEventListener('click', function (e) {
    var caminho = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < caminho.length; i++) {
      var el = caminho[i], tag = el && el.tagName;
      if (tag === 'CAKTO-UPSELL-ACCEPT') { passo(pagina + '_sim'); return; }
      if (tag === 'CAKTO-UPSELL-REJECT') { passo(pagina + '_nao'); return; }
      if (pagina === 'venda' && tag === 'A' && el.classList.contains('purchase')) { passo(el.closest('.offer-basic') ? 'checkout_basico' : 'checkout_completo'); return; }
    }
  }, true);

  if (pagina === 'venda') {
    var planos = document.querySelector('.offers');
    if (planos && 'IntersectionObserver' in window) {
      var olho = new IntersectionObserver(function (l) { if (l.some(function (x) { return x.isIntersecting; })) { passo('pagina_planos'); olho.disconnect(); } });
      olho.observe(planos);
    }
  }
  if (pagina === 'livros') {
    var v = document.getElementById('v');
    if (!v) passo('livros_oferta');   /* página em texto: a oferta aparece ao abrir */
    else {
      var oferta = +v.getAttribute('data-oferta') || 336.8;   /* segundo em que os botões aparecem */
      passo('livros_d' + Math.round(oferta));
      v.addEventListener('timeupdate', function () {
        if (v.muted) return;   /* o vídeo começa mudo sozinho: só conta depois que a pessoa liga o som */
        passo('livros_video');
        /* retenção: marca cada 5 segundos alcançados (a página não deixa pular o vídeo) */
        for (var t = 0; t <= v.currentTime && t <= 5400; t += 5) passo('livros_s' + t);
        if (v.currentTime >= oferta) passo('livros_oferta');
      });
    }
  }
})();
