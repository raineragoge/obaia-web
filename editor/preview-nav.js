(() => {
 'use strict';
 document.title = 'Vista previa · ' + document.title;
 function keepPreview(anchor) {
  if (!anchor?.hasAttribute('href') || anchor.hasAttribute('download')) return;
  const href = anchor.getAttribute('href');
  if (href.startsWith('#')) return;
  const url = new URL(href, location.origin + '/');
  if (url.origin !== location.origin) return;
  if (['/','/index.html'].includes(url.pathname)) url.pathname = '/preview/inicio';
  else if (/^\/brunch(?:\.html)?\/?$/.test(url.pathname)) url.pathname = '/preview/brunch';
  else if (/^\/carta(?:\.html)?\/?$/.test(url.pathname)) url.pathname = '/preview/carta';
  else return;
  anchor.setAttribute('href',url.pathname+url.search+url.hash);
 }
 const refresh = () => document.querySelectorAll('a[href]').forEach(keepPreview);
 refresh();
 new MutationObserver(refresh).observe(document.body,{childList:true,subtree:true});
 document.addEventListener('click',event=>keepPreview(event.target.closest?.('a[href]')),true);
})();
