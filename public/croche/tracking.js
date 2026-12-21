(function () {
  'use strict';
  var PIXEL_ID = '1214352214584641';
  var KEY = 'croche-marketing-consent-v1';
  var state = '';
  var initialized = false;
  var banner = document.getElementById('cookie-consent');
  var preference = document.getElementById('cookie-preference');
  var trackedParams = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','utm_source_platform','utm_creative_format','utm_marketing_tactic','src','sck'];
  function readConsent() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function storeConsent(value) { try { localStorage.setItem(KEY,value); } catch(e) {} }
  function decorateCheckout() {
    var current = new URLSearchParams(location.search);
    document.querySelectorAll('a.purchase').forEach(function(link) {
      var target = new URL('https://pay.cakto.com.br/3bvruah_1519041');
      trackedParams.forEach(function(key) { if (current.has(key)) target.searchParams.set(key,current.get(key)); });
      if (state === 'granted' && current.has('fbclid')) target.searchParams.set('fbclid',current.get('fbclid'));
      link.href = target.toString();
    });
  }
  function startPixel() {
    if (initialized) return;
    initialized = true;
    (function(f,b,e,v,n,t,s) {
      if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];
      t=b.createElement(e);t.async=true;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s);
    })(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('consent','grant');
    window.fbq('init',PIXEL_ID);
    window.fbq('track','PageView');
    window.fbq('track','ViewContent',{content_name:'50 Vestidos de Crochê',content_type:'product',content_ids:['3bvruah_1519041'],value:13.90,currency:'BRL'});
  }
  function choose(value) {
    state = value;
    storeConsent(value);
    decorateCheckout();
    banner.hidden = true;
    if (state === 'granted') {
      if (initialized && typeof window.fbq === 'function') window.fbq('consent','grant');
      else startPixel();
    } else if (initialized && typeof window.fbq === 'function') {
      window.fbq('consent','revoke');
    }
  }
  document.getElementById('cookie-accept').addEventListener('click',function(){choose('granted');});
  document.getElementById('cookie-decline').addEventListener('click',function(){choose('denied');});
  preference.addEventListener('click',function(){banner.hidden=false;document.getElementById('cookie-accept').focus();});
  state=readConsent();
  decorateCheckout();
  if(state==='granted')startPixel();
  else if(state!=='denied')banner.hidden=false;
})();
