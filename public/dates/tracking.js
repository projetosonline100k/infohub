(function(){'use strict';
  // Pixel e checkout da oferta.
  var PIXEL_ID = '29815092898107541'; // Pixel "107 Dates" (BM Instalivros)
  var CHECKOUT = 'https://pay.cakto.com.br/uemjia2_1539592';            // link do checkout (Cakto)
  var trackedParams = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','utm_source_platform','utm_creative_format','utm_marketing_tactic','src','sck','fbclid'];
  function decorateCheckout(){ if(!CHECKOUT) return; var cur=new URLSearchParams(location.search);
    document.querySelectorAll('a.purchase').forEach(function(l){ var t=new URL(l.getAttribute('data-checkout')||CHECKOUT); trackedParams.forEach(function(k){ if(cur.has(k)) t.searchParams.set(k,cur.get(k)); }); l.href=t.toString(); }); }
  decorateCheckout();

  // Pixel: PageView ao abrir e InitiateCheckout no clique de compra. Sem id, não faz nada.
  if(!PIXEL_ID) return;
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
  fbq('init',PIXEL_ID);
  fbq('track','PageView');
  document.addEventListener('click',function(e){
    if(e.target.closest && e.target.closest('a.purchase')) fbq('track','InitiateCheckout',{value:parseFloat(e.target.closest('a.purchase').getAttribute('data-valor')||'17.90'),currency:'BRL'});
  });
})();
