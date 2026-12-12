(() => {
 'use strict';
 const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const langs=['es','en','eu','fr'],names={es:'Español',en:'English',eu:'Euskara',fr:'Français'};
 const copy={
 title:['Pedido en barra','Order at the counter','Eskatu barran','Commande au comptoir'],choose:['Elige qué te apetece.','What would you like?','Zer nahi duzu?','Qu’est-ce qui vous fait envie ?'],back:['Ver categorías','All categories','Kategoriak ikusi','Toutes les catégories'],extras:['Extras y suplementos','Extras & supplements','Gehigarriak','Suppléments'],legal:['Precios en euros · IVA incluido','Prices in euros · VAT included','Prezioak eurotan · BEZa barne','Prix en euros · TVA comprise'],allergens:['Información sobre alérgenos disponible: consulta a nuestro equipo.','Allergen information available: ask our team.','Alergenoei buruzko informazioa eskuragarri: galdetu gure taldeari.','Pour les informations sur les allergènes, consultez notre équipe.'],suggestions:['Sugerencia de OBAIA','OBAIA recommendation','OBAIAren gomendioa','À la une chez OBAIA'],emptyGroup:['Próximamente','Coming soon','Laster','Bientôt'],photo:['Ver foto','View photo','Ikusi argazkia','Voir la photo'],close:['Cerrar fotografía','Close photo','Itxi argazkia','Fermer la photo'],prev:['Fotografía anterior','Previous photo','Aurreko argazkia','Photo précédente'],next:['Fotografía siguiente','Next photo','Hurrengo argazkia','Photo suivante'],base:['Elige tu base','Choose your base','Aukeratu oinarria','Choisissez votre base'],combo:['Elige tu combo','Choose your combo','Aukeratu konbinazioa','Choisissez votre combo'],sauce:['Salsa y topping','Sauce and topping','Saltsa eta toppinga','Sauce et garniture'],vegan:['Vegano','Vegan','Beganoa','Végan'],gluten:['Sin gluten','Gluten-free','Glutenik gabe','Sans gluten'],brunch:['Un buen brunch para todos','A good brunch for everyone','Brunch on bat guztiontzat','Un bon brunch pour tous'],inclusive:['Todas nuestras tostadas tienen opción sin gluten. Y en la vitrina, bizcochos caseros sin gluten y veganos.','All our toasts have a gluten-free option. And in our display, homemade gluten-free and vegan cakes.','Gure tostada guztiek glutenik gabeko aukera dute. Eta erakusleihoan, etxeko glutenik gabeko bizkotxoak eta beganoak.','Toutes nos tartines ont une option sans gluten. Et en vitrine, des gâteaux maison sans gluten et véganes.']};
 let lang='es', data, activeCategory='',media=[],photoIndex=0,opener;
 const isBrunch = /^\/(?:(?:editor|preview)\/)?brunch(?:\.html)?\/?$/.test(location.pathname);
 const editing = Boolean(window.ObaiaEditor);
 const preview = location.pathname.startsWith('/preview/');
 const editAttr = (key, value) => editing ? ' data-oe-' + key + '="' + esc(value) + '"' : '';
 const plazaBilbaoReview = 'https://search.google.com/local/writereview?placeid=ChIJcWVzXrmlUQ0Rv8jiQhvOcak';
 const reviewLabel = ['Déjanos tu reseña en Google', 'Leave us a Google review', 'Utzi zure iritzia Googlen', 'Laissez-nous votre avis sur Google'];
 const t=k=>copy[k]?.[langs.indexOf(lang)]||k,local=v=>typeof v==='string'?v:(v?.[lang]||v?.es||'');
 const sorted=a=>[...a].sort((a,b)=>(a.order||0)-(b.order||0));
 const price=n=>n===null?'':new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);
 const imageBy=id=>data.media.find(m=>m.id===id);
 function image(id,alt,attrs=''){
  const m=imageBy(id);if(!m)return '';
  return `<img src="${esc(m.url)}" ${m.small?`srcset="${esc(m.small)} 640w, ${esc(m.url)} ${m.width}w" sizes="(max-width:600px) 90vw, 45vw"`:''} width="${m.width}" height="${m.height}" alt="${esc(alt||local(m.alt))}" loading="lazy" decoding="async" ${attrs}>`;
 }
 function flag(code){
  const parts={es:'<path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/>',fr:'<path fill="#002395" d="M0 0h10v20H0z"/><path fill="#fff" d="M10 0h10v20H10z"/><path fill="#ed2939" d="M20 0h10v20H20z"/>',en:'<path fill="#012169" d="M0 0h30v20H0z"/><path stroke="#fff" stroke-width="5" d="m0 0 30 20m0-20L0 20"/><path stroke="#c8102e" stroke-width="2" d="m0 0 30 20m0-20L0 20"/><path stroke="#fff" stroke-width="7" d="M15 0v20M0 10h30"/><path stroke="#c8102e" stroke-width="4" d="M15 0v20M0 10h30"/>',eu:'<path fill="#d52b1e" d="M0 0h30v20H0z"/><path stroke="#009b48" stroke-width="5" d="m0 0 30 20m0-20L0 20"/><path stroke="#fff" stroke-width="4" d="M15 0v20M0 10h30"/>'};
  return `<svg class="flag" viewBox="0 0 30 20" aria-hidden="true">${parts[code]}</svg>`;
 }
 function languageControl(){
  const box=document.createElement('div');box.className='v2-language';
  box.innerHTML=`<button class="v2-language-toggle" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="v2-language-list" aria-label="Idioma / Language / Hizkuntza / Langue"></button><ul class="v2-language-list" id="v2-language-list" role="listbox" aria-label="Idioma / Language / Hizkuntza / Langue" hidden>${langs.map(code=>`<li role="presentation"><button type="button" role="option" data-language="${code}">${flag(code)}${names[code]}</button></li>`).join('')}</ul>`;
  const old=$('.lang-btns');if(old)old.replaceWith(box);else $('#nav-inner')?.append(box);
  const toggle=$('.v2-language-toggle',box),list=$('ul',box),options=$$('button[role=option]',box);
  const open=()=>{list.hidden=false;toggle.setAttribute('aria-expanded','true');options[langs.indexOf(lang)].focus();};
  const close=(focus=false)=>{list.hidden=true;toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus();};
  toggle.onclick=()=>list.hidden?open():close();
  options.forEach(b=>b.onclick=()=>{setLanguage(b.dataset.language,true);close(true);});
  window.obaiaOnOutsideTap(document, event => !list.hidden && !box.contains(event.target), () => close());
  box.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();close(true);}
   if(e.key==='Tab')close();
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
    e.preventDefault();if(list.hidden){open();return;}
    let i=options.indexOf(document.activeElement);i=e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowDown'?1:-1)+4)%4;options[i].focus();
   }
  });
 }
 function updateLanguage(){
  const b=$('.v2-language-toggle');if(!b)return;
  b.innerHTML=`${flag(lang)}<span>${lang.toUpperCase()}</span><i class="chevron" aria-hidden="true"></i>`;
  $$('[data-language]').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.language===lang)));
 }
 function setLanguage(next,manual=false){
  lang=langs.includes(next)?next:'es';document.documentElement.lang=lang;
  if(manual)try{localStorage.setItem('obaia_lang',lang);}catch{}
  if(!$('#v2-menu')&&typeof window.changeLanguage==='function')window.changeLanguage(lang);
  updateLanguage();if(data)render();
 }
 function extras(scope,id,part='all',groupId=''){
  const toppings = new Set(['granola-casera-sin-gluten', 'salsas-caseras']);
  const list = sorted(data.extras.filter(extra => {
   if (extra.scope !== scope) return false;
   if (scope === 'global') return true;
   const targets = scope === 'category' ? extra.categories : extra.products;
   if (!targets.includes(id)) return false;
   if (scope === 'category' && (extra.subcategoryByCategory?.[id] || '') !== groupId) return false;
   if (part === 'all') return true;
   return toppings.has(extra.id) === (part === 'toppings');
  }));
  if(!list.length && !(editing && scope==='category' && part!=='toppings'))return '';
  return `<aside class="v2-extras ${scope==='product'?'v2-extras--product':''}"${editAttr("extra-scope",part==='toppings'?'toppings':scope)}${editAttr("extra-group",groupId)}><h3>${t('extras')}</h3><ul>${list.map(x=>`<li${editAttr("collection","extras")}${editAttr("id",x.id)}>${esc(local(x.name))}<strong>+${price(x.price)}</strong></li>`).join('')}</ul></aside>`;
 }
 const productLabels = {
  'best-seller': ['Best seller','Best seller','Salduena','Meilleure vente'],
  favorite: ['Favorito','Favourite','Gogokoena','Favori'],
  new: ['Nuevo','New','Berria','Nouveau'],
  seasonal: ['De temporada','Seasonal','Garaikoa','De saison']
 };

 function productLabel(product) {
  const label = product.productLabel ?? (product.best ? 'favorite' : '');
  const title = label === 'custom' ? product.productLabelText : productLabels[label]?.[langs.indexOf(lang)];
  return title ? `<span class="menu-bestseller">${esc(title)}</span>` : '';
 }

 function product(p){
  return `<article class="product-item" data-product-id="${p.id}"><div class="product-info"><h3>${esc(local(p.name))}</h3>${productLabel(p)}${p.brand?`<p class="v2-brand">${esc(p.brand)}</p>`:''}${local(p.description)?`<p class="product-desc">${esc(local(p.description))}</p>`:''}${extras('product',p.id)}</div><div class="product-actions"><span class="product-price">${p.price===null && p.category!=='bowls' ? ({es:'Consulta en barra',en:'Ask at the counter',eu:'Galdetu barran',fr:'Demandez au comptoir'}[lang]) : price(p.price)}</span>${p.image?`<button class="product-photo-trigger" data-photo="${p.image}" type="button" aria-haspopup="dialog" aria-label="${esc(t('photo')+' · '+local(p.name))}"><span class="product-photo-cue"><svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path d="M8 5.5 9.5 3h5L16 5.5h3A2 2 0 0 1 21 7.5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z"/><circle cx="12" cy="12.5" r="3.5"/></svg><span class="product-photo-label">${t('photo')}</span></span></button>`:''}</div></article>`;
 }
 function acai(){
  return `<div class="bowl-sizes">${data.acai.sizes.map(s=>`<div><span>${esc(local(s.name))}</span><strong>${price(s.price)}</strong></div>`).join('')}</div><h3 class="bowl-step">1 · ${t('combo')}</h3>`;
 }
 function categoryGroup(category, group) {
  const products = sorted(data.products.filter(product => product.category === category.id && product.subcategory === group.id));
  return `<section${editAttr("group",group.id)}><h2 class="v2-subtitle">${esc(local(group.name))}</h2>
   ${extras('category',category.id,'all',group.id)}
   ${products.length ? `<div class="product-list">${products.map(product).join('')}</div>` : `<p class="menu-section-note category-empty">${t('emptyGroup')}</p>`}
  </section>`;
 }
 function categoryMenu(category) {
  const isAcai = category.id === 'bowls';
  const products = sorted(data.products.filter(product => product.category === category.id && !product.subcategory));
  const groups = sorted(data.subcategories.filter(group => group.category === category.id));
  return `<section class="menu-section" id="${category.id}" aria-labelledby="category-title">
   ${category.image ? `<figure class="category-hero">${image(category.image, isAcai ? local(category.name) : '')}</figure>` : ''}
   <h1 class="section-title" id="category-title" tabindex="-1">${esc(local(category.name))}</h1>
   <p class="menu-section-note category-subtitle">${esc(local(category.subtitle))}</p>
   ${extras('category',category.id,isAcai ? 'before' : 'all')}
   ${isAcai ? acai() : ''}
   <div class="product-list">${products.map(product).join('')}</div>
   ${groups.map(group => categoryGroup(category,group)).join('')}
   ${isAcai ? `<h3 class="bowl-step">2 · ${t('sauce')}</h3>
    <p class="v2-base">${esc(local(data.acai.note))}</p>${extras('category',category.id,'toppings')}` : ''}
  </section>`;
 }
 function renderMenu(){
  const category = data.categories.find(item => item.id === activeCategory);
  const categories = sorted(data.categories);
  const globalExtras = extras('global','');
  const overview = `<div class="menu-intro"><h1 id="menu-choice-title" tabindex="-1">${t('title')}</h1><p>${t('choose')}</p></div>
   ${globalExtras ? `<div class="container v2-global-extras">${globalExtras}</div>` : ''}
   <nav class="menu-category-nav" aria-labelledby="menu-choice-title"><div class="category-scroll">
   ${categories.map(item => `<a href="#${item.id}"><span class="category-caption">${esc(local(item.name))}
    <small>${esc(local(item.subtitle))}</small></span><i class="category-chevron" aria-hidden="true"></i></a>`).join('')}
   </div></nav>`;
  const back = `<div class="category-return"><a class="categories-button" href="#categorias">‹ ${t('back')}</a></div>`;
  $('#v2-menu').innerHTML = `${category ? back : overview}
   <div class="container complete-menu">
    ${category ? globalExtras + categoryMenu(category) : isBrunch ? suggestions() : ''}
    <p class="menu-legal">${t('legal')}<br>${t('allergens')}</p>
    ${isBrunch ? renderBrunchReview() : ''}
   </div>`;
  document.body.classList.toggle('menu-overview',!category);
 }
 function renderBrunchReview(){
  return `<div class="v2-brunch-review"><a href="${plazaBilbaoReview}" target="_blank" rel="noopener noreferrer">
    <img src="/assets/brand/google-g.svg" width="19" height="19" alt="">
    ${reviewLabel[langs.indexOf(lang)]}
   </a><p>Plaza Bilbao, 2</p></div>`;
 }
 function suggestions(){
  if(!data.highlights.length)return '';
  const cards = sorted(data.highlights).map(highlight => {
   const product = data.products.find(item => item.id === highlight.product);
   const name = local(highlight.name) || local(product?.name);
   const ingredients = local(highlight.description) || local(product?.description);
   const amount = highlight.price ?? product?.price ?? null;
   const photo = image(highlight.image || product?.image, '');
   return `<article${editAttr("collection","highlights")}${editAttr("id",highlight.id)} class="v2-highlight${photo ? ' has-photo' : ''}">
    ${photo ? `<div class="v2-highlight-postcard">${photo}</div>` : ''}
    <div class="v2-highlight-title">
     <h3>${esc(name)}</h3>
     ${amount !== null ? `<strong>${price(amount)}</strong>` : ''}
    </div>
    ${ingredients ? `<div class="v2-highlight-details"><p>${esc(ingredients)}</p></div>` : ''}
   </article>`;
  });
  return `<section class="v2-suggestions" id="sugerencias" aria-labelledby="suggestions-title">
   <h2 id="suggestions-title">${t('suggestions')}</h2>${cards.join('')}
  </section>`;
 }
 function renderSeason(){
  const section=$('#temporada');if(!section)return;
  const items=sorted(data.seasonal||[]);
  section.hidden=data.settings.seasonEnabled===false||!items.length;
  $$('a[href="#temporada"]').forEach(a=>a.hidden=section.hidden);
  $('.season-slider',section).innerHTML=items.map(item=>`<article class="season-card"${editAttr("collection","seasonal")}${editAttr("id",item.id)}><div class="season-img-wrap">${image(item.image,local(item.name))}</div><div class="season-info"><h3 class="season-name">${esc(local(item.name))}</h3><p class="season-desc">${esc(local(item.description))}</p></div></article>`).join('');
 }
 function renderHome(){
  renderSeason();
  if(data.settings.homeCopy){
   for(const [key,value] of Object.entries(data.settings.homeCopy)){
    $$(`[data-i18n="${key}"],[data-i18n-html="${key}"]`).forEach(el=>{const text=local(value);if(el.hasAttribute('data-i18n-html'))el.innerHTML=esc(text).replace(/&lt;br\s*\/?&gt;/gi,'<br>');else el.textContent=text;});
   }
  }
  $('#v2-home-gallery').innerHTML=`${data.gallery.length?`<section class="v2-gallery" id="momentos" aria-labelledby="moments-title"><header><h2 id="moments-title">${esc(local(data.settings.galleryTitle))}</h2><p>${esc(local(data.settings.gallerySubtitle))}</p></header><div class="v2-collage">${sorted(data.gallery).map(g=>`<button class="v2-gallery-photo ${g.featured?'is-featured':''}" type="button" data-gallery-photo="${g.id}" aria-label="${esc(local(g.caption))}">${image(g.image)}<span class="v2-caption">${esc(local(g.caption))}</span></button>`).join('')}</div></section>`:''}`;
  $('#v2-home-additions').innerHTML=`<section class="v2-inclusive"><div class="v2-inclusive-poster">${image('brunch-para-todos-detalle')}</div><div class="v2-inclusive-copy"><div class="v2-tags"><span>${t('vegan')}</span><span>${t('gluten')}</span></div><h2>${t('brunch')}</h2><p>${t('inclusive')}</p></div></section>`;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.animate([{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'translateY(0)'}],{duration:500,easing:'cubic-bezier(.16,1,.3,1)'});observer.unobserve(e.target);}}),{threshold:.08});
   $$('.v2-gallery-photo').forEach(el=>observer.observe(el));
  }
  if(location.hash==='#momentos')document.fonts.ready.then(()=>requestAnimationFrame(()=>$('#momentos')?.scrollIntoView({block:'start',behavior:'instant'})));
 }
 function render(){
  if ($('#v2-menu')) renderMenu();
  else renderHome();
 }
 const aliases={'acais':'bowls','acai':'bowls','tostadas':'salados','desayunos':'salados','cafes':'bebidas','cafe':'bebidas','super-zumos':'zumos','batidos':'smoothies','yogur':'dulces'};
 function route(focus=false){
  let hash='';try{hash=decodeURIComponent(location.hash.slice(1));}catch{}
  activeCategory = hash === 'sugerencias'
   ? ''
   : aliases[hash] || hash;
  if(data&&$('#v2-menu')){renderMenu();if(focus){window.scrollTo(0,0);($('#category-title')||$('#menu-choice-title'))?.focus({preventScroll:true});const main=$('#v2-menu');if(!matchMedia('(prefers-reduced-motion: reduce)').matches)main.animate([{opacity:.3,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:300,easing:'ease-out'});}}
 }
 const dialog=document.createElement('dialog');dialog.className='v2-dialog';dialog.setAttribute('aria-label','Fotografía OBAIA');
 dialog.innerHTML='<button class="v2-close" type="button">×</button><button class="v2-prev" type="button">‹</button><figure><img alt=""><figcaption></figcaption></figure><button class="v2-next" type="button">›</button>';
 document.body.append(dialog);
 const close=()=>dialog.close();$('.v2-close',dialog).onclick=close;
 window.obaiaOnOutsideTap(dialog, event => !event.target.closest('img, figcaption, button'), close);
 function showPhoto(){const item=media[photoIndex];const img=$('img',dialog);img.src=item.url;img.alt=local(item.alt);$('figcaption',dialog).textContent=`${local(item.caption||item.alt)}${media.length>1?` · ${photoIndex+1} / ${media.length}`:''}`;$('.v2-close',dialog).setAttribute('aria-label',t('close'));$('.v2-prev',dialog).setAttribute('aria-label',t('prev'));$('.v2-next',dialog).setAttribute('aria-label',t('next'));$$('.v2-prev,.v2-next',dialog).forEach(b=>b.hidden=media.length<2);}
 const advance=n=>{photoIndex=(photoIndex+n+media.length)%media.length;showPhoto();};
 $('.v2-prev',dialog).onclick=()=>advance(-1);$('.v2-next',dialog).onclick=()=>advance(1);
 dialog.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();advance(1);}if(e.key==='ArrowLeft'){e.preventDefault();advance(-1);}});
 let touchX=0;dialog.addEventListener('touchstart',e=>touchX=e.changedTouches[0].clientX,{passive:true});dialog.addEventListener('touchend',e=>{const d=e.changedTouches[0].clientX-touchX;if(Math.abs(d)>50)advance(d<0?1:-1);},{passive:true});
 let previousPhotoOverflow = '';
 dialog.addEventListener('close',()=>{
  document.documentElement.style.overflow = previousPhotoOverflow;
  opener?.focus({preventScroll:true});
 });
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-photo],[data-gallery-photo]');if(!b||!data)return;
  opener=b;
  if(b.dataset.galleryPhoto){const gallery=sorted(data.gallery);media=gallery.map(g=>({...imageBy(g.image),caption:g.caption}));photoIndex=gallery.findIndex(g=>g.id===b.dataset.galleryPhoto);}
  else{media=[imageBy(b.dataset.photo)];photoIndex=0;}
  previousPhotoOverflow = document.documentElement.style.overflow;
  showPhoto();dialog.showModal();document.documentElement.style.overflow='hidden';$('.v2-close',dialog).focus();
 });
 const reviewPicker = $('.review-picker');
 if (reviewPicker) {
  window.obaiaOnOutsideTap(document, event => reviewPicker.open && !reviewPicker.contains(event.target), () => {
   reviewPicker.open = false;
  });
  reviewPicker.addEventListener('keydown', event => {
   if (event.key !== 'Escape' || !reviewPicker.open) return;
   event.preventDefault();
   reviewPicker.open = false;
   $('summary', reviewPicker).focus();
  });
 }
 if (isBrunch) languageControl();
 let saved;
 if (isBrunch) try { saved = localStorage.getItem('obaia_lang'); } catch {}
 const browser = (navigator.languages || [navigator.language])
  .map(code => code.split('-')[0]).find(code => langs.includes(code));
 setLanguage(langs.includes(saved) ? saved : browser || 'es');

 async function loadCatalogue(){
  try {
   if (editing) data = await window.ObaiaEditor.catalogue();
   else {
    const response = await fetch(preview ? '/api/preview' : '/catalogo.json', {cache:'no-store'});
    if (response.status === 401 && preview) { location.replace('/admin'); return; }
    if (!response.ok) throw new Error('No se pudo cargar el catálogo');
    const next = await response.json();
    if (data && JSON.stringify(data) === JSON.stringify(next)) return;
    data = next;
   }
   if ($('#v2-menu')) route();
   else renderHome();
   if (location.hash === '#sugerencias') {
    document.fonts.ready.then(() => $('#sugerencias')?.scrollIntoView({block:'start',behavior:'instant'}));
   }
  } catch {
   const menu = $('#v2-menu');
   if (menu) menu.innerHTML = '<p class="v2-menu-error">No se ha podido cargar la carta. <a href="">Volver a intentar</a></p>';
  }
 }
 window.addEventListener('hashchange',()=>route(true));
 if (editing) window.addEventListener('obaia:editor-render',event=>{data=event.detail;render();});
 loadCatalogue();
 if (!editing) setInterval(loadCatalogue,30000);
})();
