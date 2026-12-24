(function(){'use strict';
  // RASCUNHO: preencher quando tiver o Pixel e o checkout.
  var PIXEL_ID = '';            // id do Pixel da Meta
  var CHECKOUT = 'https://pay.cakto.com.br/uemjia2_1539592';            // link do checkout (Cakto)
  var trackedParams = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','utm_source_platform','utm_creative_format','utm_marketing_tactic','src','sck','fbclid'];
  function decorateCheckout(){ if(!CHECKOUT) return; var cur=new URLSearchParams(location.search);
    document.querySelectorAll('a.purchase').forEach(function(l){ var t=new URL(CHECKOUT); trackedParams.forEach(function(k){ if(cur.has(k)) t.searchParams.set(k,cur.get(k)); }); l.href=t.toString(); }); }
  decorateCheckout();
})();
