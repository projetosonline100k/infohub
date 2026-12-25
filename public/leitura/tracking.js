(function () {
  'use strict';
  var PIXEL_ID = '1166715096279371';
  var trackedParams = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','utm_source_platform','utm_creative_format','utm_marketing_tactic','src','sck','fbclid'];
  // Repassa as UTMs (e o fbclid) da página para o checkout da Cakto.
  function decorateCheckout() {
    var current = new URLSearchParams(location.search);
    document.querySelectorAll('a.purchase').forEach(function(link) {
      var url = link.getAttribute('data-checkout'); if (!url) return;
      var target = new URL(url);
      trackedParams.forEach(function(key) { if (current.has(key)) target.searchParams.set(key,current.get(key)); });
      link.href = target.toString();
    });
  }
  // Pixel da Meta: liga sem banner de cookies (decisão do Davi, 21/12/2026), logo depois do carregamento.
  function startPixel() {
    (function(f,b,e,v,n,t,s) {
      if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];
      t=b.createElement(e);t.async=true;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s);
    })(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init',PIXEL_ID);
    window.fbq('track','PageView');
    window.fbq('track','ViewContent',{content_name:'Leitura Speed',content_type:'product',content_ids:['ckxkr4w_1500508'],value:19.90,currency:'BRL'});
  }
  decorateCheckout();
  // O Pixel entra depois que a página já apareceu (não disputa processamento com a imagem principal). Dispara no máximo
  // 1,5 s após o carregamento, ou antes se a pessoa já mexer na página (rolar, tocar ou clicar).
  var iniciado = false;
  function iniciar() {
    if (iniciado) return; iniciado = true;
    ['scroll','touchstart','pointerdown','keydown'].forEach(function(e){ removeEventListener(e, iniciar); });
    startPixel();
  }
  function agendar() {
    ['scroll','touchstart','pointerdown','keydown'].forEach(function(e){ addEventListener(e, iniciar, { passive: true, once: true }); });
    setTimeout(iniciar, 1500);
  }
  if (document.readyState === 'complete') agendar(); else addEventListener('load', agendar);
})();
