(() => {
 'use strict';
 const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const languages={es:'Español',en:'English',eu:'Euskara',fr:'Français'},empty=()=>({es:'',en:'',eu:'',fr:''});
 const modules={dashboard:'Inicio',products:'Productos',categories:'Categorías',extras:'Extras y suplementos',highlights:'Sugerencia de OBAIA',seasonal:'Destacados de temporada',gallery:'Galería',translations:'Traducciones',settings:'Configuración',history:'Recuperar cambios'};
 let workspace,data,revision,csrf,section='categories',dirty=false,unpublished=false,canUndo=false,search='',busy=false,generation=0;
 const main=()=>$('#admin-main'),dialog=$('#editor');let noticeTimer;
 let initialDialogValues = '';

 function dialogValues() {
  const form = $('form',dialog);
  if (!form) return '';
  return JSON.stringify([...new FormData(form)].map(([key,value]) => [
   key, typeof value === 'string' ? value : value.name
  ]));
 }

 function dismissDialog() {
  if (!dialog.open) return;
  if (dialogValues() !== initialDialogValues &&
      !confirm('Hay cambios sin aplicar. ¿Cerrar esta ventana y descartarlos?')) return;
  dialog.close();
 }

 function clickedBackdrop(event) {
  if (event.target !== dialog) return false;
  const bounds = dialog.getBoundingClientRect();
  return event.clientX < bounds.left || event.clientX >= bounds.right ||
   event.clientY < bounds.top || event.clientY >= bounds.bottom;
 }

 window.obaiaOnOutsideTap(dialog, clickedBackdrop, dismissDialog);
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  document.documentElement.classList.remove('oe-modal-open');
  if(dialogOpener?.isConnected)dialogOpener.focus({preventScroll:true});
  else {
   const replacement=dialogControl&&$(dialogControl);
   if(replacement)replacement.focus({preventScroll:true});
   else if(!$('#tools').hidden)main()?.focus({preventScroll:true});
  }
 });
 dialog.addEventListener('cancel',event => {
  event.preventDefault();
  dismissDialog();
 });
 function notice(message,error=false){const targets=[$('#notice'),$('#tools-notice')].filter(Boolean);for(const n of targets){n.textContent=message;n.hidden=false;n.setAttribute('role',error?'alert':'status');n.classList.toggle('oe-error-notice',error);}clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>targets.forEach(n=>n.hidden=true),error?10000:5500);}
 async function api(url,method='GET',body){
  const options={method,headers:{}};if(method!=='GET')options.headers['X-CSRF-Token']=csrf||'';
  if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
  const res=await fetch(url,options),result=await res.json();
  if(!res.ok){if(res.status===401) location.assign('/admin');throw Error(result.error||'No se pudo completar la operación.');}return result;
 }
 function mark(){generation++;dirty=true;status();}
 function status(){const message=dirty?'Cambios sin guardar':unpublished?'Borrador guardado · pendiente de publicar':'Borrador y página publicada iguales';for(const el of [$('#save-status'),$('#draft-state')])if(el)el.textContent=message;}
 async function load(){const result=await api('/api/content');workspace=result.data;data=editingCarta?workspace.carta:workspace;revision=result.revision;unpublished=result.unpublished;canUndo=!!result.canUndo;dirty=false;}
 async function save(silent=false){
  if(!dirty){if(!silent)notice('El borrador ya está guardado.');return;}
  const savedGeneration=generation;
  const r=await api('/api/content','PUT',{data:workspace,revision});revision=r.revision;dirty=generation!==savedGeneration;unpublished=r.unpublished;status();if(!silent)notice(dirty?'Borrador guardado. Hay cambios posteriores pendientes de guardar.':'Borrador guardado. Todavía no está publicado.');
 }
 async function guarded(fn){if(busy)return;busy=true;$$('[data-top-action]').forEach(b=>b.disabled=true);try{await fn();}catch(e){notice(e.message,true);if(dialog.open){let error=$('.oe-dialog-error',dialog);if(!error){error=document.createElement('p');error.className='oe-dialog-error';error.setAttribute('role','alert');dialog.append(error);}error.textContent=e.message;}}finally{busy=false;$$('[data-top-action]').forEach(b=>b.disabled=false);}}
 const name=x=>x?.name?.es||x?.caption?.es||x?.name||'Sin nombre';
 const sorted=a=>[...a].sort((a,b)=>(a.order||0)-(b.order||0));
 const media=id=>data.media.find(m=>m.id===id);
 const money=n=>n===null?'Por tamaño':new Intl.NumberFormat('es',{minimumFractionDigits:2}).format(n/100);
 const active=x=>x.available!==false&&(!x.start||Date.parse(x.start)<=Date.now())&&(!x.end||Date.parse(x.end)>Date.now());
 const missing=x=>['name','description','subtitle','caption','alt'].some(k=>x[k]?.es&&Object.keys(languages).some(l=>!x[k][l]));
 const btn=(label,action,attrs='',cls='')=>`<button class="admin-button ${cls}" type="button" data-action="${action}" ${attrs}>${label}</button>`;
 const badge=(text,pending=false)=>`<span class="admin-status ${pending?'pending':''}">${esc(text)}</span>`;
 const productLabels = {'':'Sin etiqueta','best-seller':'Best seller',favorite:'Favorito',new:'Nuevo',seasonal:'De temporada',custom:'Otra etiqueta'};
 const opts=(list,value,none=true)=>`${none?'<option value="">Sin asignar</option>':''}${list.map(x=>`<option value="${esc(x.id)}" ${x.id===value?'selected':''}>${esc(name(x))}</option>`).join('')}`;
 let resolveReady,rejectReady; const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
 const surface=location.pathname.split('/').at(-1);
 const editingHome=surface==='inicio',editingCarta=surface==='carta';
 const publicPaths={inicio:'/',brunch:'/brunch',carta:'/carta'};
 const editorPaths=new Map([['/','/editor/inicio'],['/index','/editor/inicio'],['/brunch','/editor/brunch'],['/carta','/editor/carta']]);
 const drawData=()=>{const c=structuredClone(data);c.settings.seasonEnabled=true;c.settings.galleryEnabled=true;return c;};
 window.ObaiaEditor={catalogue:async()=>{await ready;return drawData();}};
 const publishedLink=()=>publicPaths[surface]+location.hash;
 const previewLink=()=>'/preview/'+surface+location.hash;
 const editorLinks = [
  ['inicio', 'Editar inicio'],
  ['brunch', 'Editar Brunch'],
  ['carta', 'Editar take away']
 ];
 const switchPage = () => editorLinks
  .filter(([page]) => page !== surface)
  .map(([page, label]) => `<a class="admin-button" href="/editor/${page}">${label}</a>`)
  .join('');

 function editorDestination(link) {
  const href=link?.getAttribute('href');
  if(!href||href.startsWith('#')||link.hasAttribute('download')||['preview-link','client-link','backup-preview-link'].includes(link.id))return null;
  const url=new URL(href,location.href);
  if(url.origin!==location.origin||!['http:','https:'].includes(url.protocol))return null;
  const route=editorPaths.get(url.pathname.replace(/\/+$/,'').replace(/\.html$/,'')||'/');
  if(route)url.pathname=route;
  return url;
 }
 function rewriteEditorLinks(root) {
  const links=root.matches?.('a[href]')?[root]:[];
  links.push(...(root.querySelectorAll?.('a[href]')||[]));
  for(const link of links) {
   const url=editorDestination(link);
   if(!url?.pathname.startsWith('/editor/'))continue;
   const href=url.pathname+url.search+url.hash;
   if(link.getAttribute('href')!==href)link.setAttribute('href',href);
  }
 }
 function hasPendingSizes() {
  const form=$('#settings-form');
  return form&&!$('#tools').hidden&&data.acai.sizes.some((size,i)=>{
   const price=form.elements['size-'+i];
   return price.value===''||!price.validity.valid||Math.round(Number(price.value)*100)!==size.price;
  });
 }
 function handleEditorLink(event) {
  const link=event.target.closest('a[href]'),destination=editorDestination(link);
  if(!destination||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  if(/^\/politicas\/[^/]+\.pdf$/i.test(destination.pathname)){
   event.preventDefault();
   event.stopImmediatePropagation();
   const title=link.textContent.trim();
   openDialog(title,`<iframe class="admin-preview" title="${esc(title)}" src="${esc(destination.pathname)}"></iframe>`);
   return;
  }
  if(!destination.pathname.startsWith('/editor/')){
   event.preventDefault();
   notice('Este enlace no está disponible desde el editor.',true);
   return;
  }
  if(link.target==='_blank')return;
  const samePage=destination.pathname===location.pathname&&destination.search===location.search;
  if(samePage&&destination.hash)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(samePage){
   if(location.hash){
    const oldURL=location.href;
    history.pushState(null,'',destination);
    window.dispatchEvent(new HashChangeEvent('hashchange',{oldURL,newURL:location.href}));
   }
   window.scrollTo(0,0);
   return;
  }
  if(busy)return;
  if(hasPendingSizes()){
   notice('Aplica los cambios de tamaños antes de cambiar de página.',true);
   return;
  }
  if(!dirty){location.assign(destination);return;}
  guarded(async()=>{
   await save(true);
   if(dirty)throw Error('Hay cambios nuevos. Vuelve a pulsar el enlace para guardarlos antes de navegar.');
   location.assign(destination);
  });
 }
 rewriteEditorLinks(document);
 // Capture editor links before the public page can start its exit animation.
 document.addEventListener('click',handleEditorLink,true);
 new MutationObserver(records=>{
  for(const record of records) {
   if(record.type==='attributes')rewriteEditorLinks(record.target);
   else for(const node of record.addedNodes)rewriteEditorLinks(node);
  }
 }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
 window.addEventListener('pageshow',event=>{if(event.persisted&&!dirty)location.reload();});
 function shell(){
  document.body.classList.add('oe-mode');
  $('#admin-app').innerHTML=`<section class="oe-bar" aria-label="Edición visual OBAIA"><div class="oe-top"><strong>OBAIA · Editor</strong><span id="save-status" role="status"></span></div><div class="oe-preview-actions"><a class="admin-button oe-preview-primary" id="preview-link" target="_blank" rel="noopener" href="${previewLink()}"><span aria-hidden="true">◉</span> Vista previa: ver como cliente <span aria-hidden="true">↗</span></a><a class="admin-button oe-preview-live" id="client-link" target="_blank" rel="noopener" href="${publishedLink()}">Ver página publicada ↗</a></div><div class="oe-actions oe-work-actions">${switchPage()}<button type="button" class="admin-button" data-top-action="save">Guardar borrador</button><button type="button" class="admin-button" id="history-link">Ajustes</button><button type="button" class="admin-button primary" data-top-action="publish">Publicar</button></div><p id="notice" class="oe-notice" hidden></p></section><aside class="oe-tools" id="tools" hidden><div class="oe-tools-top"><strong id="tools-title">Edición</strong><button class="admin-button" id="close-tools">Cerrar</button><p id="tools-notice" class="oe-tools-notice" hidden></p></div><main class="admin-main" id="admin-main" tabindex="-1"></main></aside>`;
  $('#preview-link').onclick=e=>{if(busy){e.preventDefault();return;}if(!dirty)return;e.preventDefault();if(!confirm('Para ver tus últimos cambios, guardaremos el borrador. No se publicará nada. ¿Continuar?'))return;const href=e.currentTarget.href;const tab=window.open('about:blank','_blank');if(tab){tab.opener=null;tab.document.body.textContent='Guardando borrador para mostrar la vista previa…';}guarded(async()=>{try{await save(true);if(dirty)throw Error('Hay cambios nuevos. Guarda de nuevo antes de abrir la vista previa.');if(tab&&!tab.closed)tab.location.href=href;else notice('Borrador guardado. Pulsa de nuevo Vista previa: ver como cliente.');}catch(error){if(tab&&!tab.closed)tab.close();throw error;}});};
  $('#history-link').onclick=()=>showPanel('history','Ajustes');$('#close-tools').onclick=closeTools;
  window.obaiaOnOutsideTap(document,event=>!$('#tools').hidden&&!$('#tools').contains(event.target)&&!dialog.open,closeTools);
  window.addEventListener('keydown',event=>{if(event.key==='Escape'&&!dialog.open&&!$('#tools').hidden){event.preventDefault();closeTools();}});
  $$('[data-top-action]').forEach(b=>b.onclick=()=>guarded(async()=>{if(b.dataset.topAction==='save')await save();if(b.dataset.topAction==='publish'){if(dirty)throw Error('Guarda el borrador antes de publicar.');await review();}if(b.dataset.topAction==='undo'){if(dirty)throw Error('Guarda primero los cambios.');if(!confirm('¿Restaurar lo publicado anteriormente? El borrador se conserva.'))return;await api('/api/undo','POST',{revision});await load();render();notice('Publicación deshecha.');}}));
  window.addEventListener('hashchange',()=>{$('#client-link').href=publishedLink();$('#preview-link').href=previewLink();});
  window.addEventListener('obaia:editor-ready',decorate);
  new MutationObserver(decorate).observe(document.body,{childList:true,subtree:true});status();resolveReady();
 }
 function review(){return (async()=>{const result=await api('/api/diff');if(result.revision!==revision)throw Error('Recarga antes de publicar.');if(!result.changes.length)throw Error('No hay cambios pendientes.');
 const labels={name:'Nombre',description:'Descripción',price:'Precio',available:'Visibilidad',order:'Orden',category:'Categoría',subcategory:'Subcategoría',scope:'Ámbito',categories:'Categorías',products:'Productos',image:'Foto',caption:'Descripción de foto',featured:'Protagonista',start:'Inicio',end:'Final',brand:'Marca',productLabel:'Etiqueta',product:'Producto asociado',galleryEnabled:'Mostrar galería',seasonEnabled:'Mostrar temporada',galleryTitle:'Título de galería',gallerySubtitle:'Presentación',homeCopy:'Texto de inicio',sizes:'Tamaños',note:'Nota de toppings'};
 const display=(v,k)=>v==null?'No existe / consultar':k==='price'?money(v)+' €':typeof v==='boolean'?(v?'Sí':'No'):typeof v==='object'?Object.entries(v).map(([key,val])=>`${labels[key]||languages[key]||key}: ${display(val,key)}`).join(' · '):String(v);
 const changeCard=x=>{const [coll,id]=x.key.split(' / '),a=x.before,b=x.after;const entity=a&&typeof a==='object'&&a.id||b&&typeof b==='object'&&b.id;let rows=[];if(entity){const keys=new Set([...Object.keys(a||{}),...Object.keys(b||{})]);for(const k of keys)if(k!=='id'&&JSON.stringify(a?.[k])!==JSON.stringify(b?.[k]))rows.push([labels[k]||k,a?.[k],b?.[k],k]);}else if(coll==='settings'&&id==='homeCopy'){for(const k of new Set([...Object.keys(a||{}),...Object.keys(b||{})]))if(JSON.stringify(a?.[k])!==JSON.stringify(b?.[k]))rows.push([k,a?.[k],b?.[k],k]);}else rows.push([labels[id]||id,a,b,id]);return `<details class="oe-change" open><summary>${esc((modules[coll]||coll)+' · '+(entity?name(b||a):id)+(a===null?' · Nuevo':b===null?' · Eliminado':''))}</summary>${rows.map(([label,old,next,k])=>`<div class="oe-diff-field"><strong>${esc(label)}</strong><div><small>Antes</small> ${esc(display(old,k))}</div><div><small>Después</small> ${esc(display(next,k))}</div></div>`).join('')}</details>`;};
 const pageLabels={inicio:'Inicio',brunch:'Brunch',carta:'Carta de Açaí'};
 const changes=Object.entries(pageLabels).map(([key,label])=>{
  const pageChanges=result.changes.filter(change=>change.page===key);
  return pageChanges.length?`<section class="oe-review-page"><h3>${label}</h3>${pageChanges.map(changeCard).join('')}</section>`:'';
 }).join('');
 openDialog('Revisar publicación',`<p>Estos cambios se aplicarán a la página que ven los clientes.</p><div class="oe-diff">${changes}</div><div class="admin-savebar"><button class="admin-button" data-close>Cancelar</button><button class="admin-button primary" id="confirm-publish">Confirmar publicación</button></div>`);$('#confirm-publish').onclick=()=>guarded(async()=>{if(dirty||result.revision!==revision)throw Error('El borrador cambió; vuelve a revisar.');await api('/api/publish','POST',{revision});await load();dialog.close();render();notice('Cambios publicados.');});})();}
 function inlineButton(label,action){const b=document.createElement('button');b.type='button';b.className='admin-button oe-inline';b.textContent=label;b.onclick=e=>{e.preventDefault();e.stopPropagation();action();};return b;}
 function attach(node,key,label,action){if(!node)return;const existing=node.querySelector(':scope > [data-oe-control="'+key+'"]');if(existing){if(existing.textContent!==label)existing.textContent=label;return;}const b=inlineButton(label,action);b.dataset.oeControl=key;node.append(b);}
 function sibling(node,key,label,action){if(!node||node.nextElementSibling?.dataset.oeControl===key)return;const b=inlineButton(label,action);b.dataset.oeControl=key;node.after(b);}
 let toolsOpener, dialogOpener, dialogControl;
 function closeTools(){
  const tools=$('#tools');
  if(tools.hidden)return;
  if(hasPendingSizes()&&!confirm('Hay cambios de tamaños sin aplicar. ¿Cerrar y descartarlos?'))return;
  tools.hidden=true;
  toolsOpener?.focus({preventScroll:true});
 }
 function showPanel(id,title){
  if($('#tools').hidden)toolsOpener=document.activeElement;
  $('#tools-title').textContent=title;$('#tools').hidden=false;navigate(id);
 }
 function before(node,key,label,action){if(!node)return;const existing=node.previousElementSibling;if(existing?.dataset.oeControl===key)return;const b=inlineButton(label,action);b.dataset.oeControl=key;node.before(b);}
 function addListOrder(row, target, collection, id) {
  if (target.querySelector(':scope > .oe-list-order')) return;
  const isProduct = collection === 'products';
  const selector = isProduct ? '[data-product-id]' : '[data-oe-collection="extras"]';
  const readId = element => isProduct ? element.dataset.productId : element.dataset.oeId;
  const peers = Array.from(row.parentElement.children).filter(element => element.matches(selector));
  if (peers.length < 2) return;
  const index = peers.indexOf(row);
  const controls = document.createElement('span');
  controls.className = 'oe-list-order';
  for (const [label, offset] of [['Subir', -1], ['Bajar', 1]]) {
   const neighbour = peers[index + offset];
   const button = inlineButton(label, () => {
    const items = data[collection];
    const current = items.find(item => item.id === id);
    const other = items.find(item => item.id === readId(neighbour));
    // Products have a separate order in each list. Shared supplements have one catalogue order.
    const ordered = sorted(isProduct ? items.filter(item => item.category === current.category &&
     (item.subcategory || '') === (current.subcategory || '')) : items);
    const from = ordered.indexOf(current), to = ordered.indexOf(other);
    if (from < 0 || to < 0) return;
    if (current.order === other.order || ordered.some((item, i) => i && item.order === ordered[i - 1].order)) {
     ordered.forEach((item, i) => { item.order = i; });
    }
    [current.order, other.order] = [other.order, current.order];
    const section = row.closest('.menu-section')?.id;
    const product = !isProduct && row.closest('[data-product-id]')?.dataset.productId;
    mark();
    render();
    requestAnimationFrame(() => {
     const scope = product ? document.querySelector('[data-product-id="' + CSS.escape(product) + '"]') :
      section ? document.getElementById(section) : document;
     const moved = $$(selector, scope || document).find(element => readId(element) === id);
     const buttons = moved?.querySelectorAll(':scope > .oe-list-order button, :scope > .product-actions > .oe-list-order button');
     const preferred = buttons?.[offset < 0 ? 0 : 1];
     (preferred?.disabled ? Array.from(buttons).find(control => !control.disabled) : preferred)?.focus();
    });
   });
   button.disabled = !neighbour;
   controls.append(button);
  }
  target.append(controls);
 }
 function decorate(){if(!data)return;
  for(const row of $$('[data-product-id]')){const p=data.products.find(x=>x.id===row.dataset.productId);if(!p)continue;row.classList.toggle('oe-hidden-item',p.available===false);attach($('.product-actions',row)||row,'product','Editar',()=>editor('products',p.id));addListOrder(row,$('.product-actions',row)||row,'products',p.id);}
  for(const row of $$('[data-oe-collection]')){const c=row.dataset.oeCollection,id=row.dataset.oeId,x=data[c]?.find(y=>y.id===id);if(!x)continue;row.classList.toggle('oe-hidden-item',x.available===false);row.classList.toggle('oe-scheduled-item',['highlights','seasonal'].includes(c)&&x.available!==false&&!active(x));attach(row,'entity','Editar',()=>editor(c,id));if(c==='extras')addListOrder(row,row,c,id);}
  for(const a of $$('.menu-category-nav a')){const c=data.categories.find(x=>x.id===a.hash.slice(1));if(c)a.classList.toggle('oe-hidden-item',c.available===false);}
  const menus=$$('.menu-section').filter(menu=>data.categories.some(category=>category.id===menu.id));
  for(const menu of menus){
   const cat=data.categories.find(category=>category.id===menu.id);
   const root=editingCarta?$('.section-content',menu):menu;
   const groups=$$('[data-oe-group]',root),direct=$(':scope > .product-list',root);
   if(direct&&(!groups.length||direct.querySelector('[data-product-id]')))before(direct,'new-product','+ Añadir producto',()=>editor('products',null,{category:cat.id}));
   for(const g of groups){const id=g.dataset.oeGroup,list=$('.product-list',g),anchor=list||$('.category-empty',g);if(anchor)before(anchor,'group-product','+ Añadir producto',()=>editor('products',null,{category:cat.id,subcategory:id}));}
   for(const block of $$('[data-oe-extra-scope="category"]',root)){const sub=block.dataset.oeExtraGroup||'';attach($('h3',block)||block,'new-extra','+ Añadir suplemento',()=>editor('extras',null,{category:cat.id,subcategory:sub}));}
   if(cat.id==='bowls')before($('.bowl-sizes',root),'acai','Editar tamaños y toppings',()=>showPanel('settings','Açaí'));
  }
  if(editingCarta||(!menus.length&&$('#v2-menu'))){
   const nav=$('.menu-category-nav');
   if(nav){
    let bar=nav.previousElementSibling;
    if(!bar?.classList.contains('oe-overview-actions')){bar=document.createElement('div');bar.className='oe-overview-actions';nav.before(bar);}
    attach(bar,'manage-categories','Gestionar categorías',()=>showPanel('categories','Categorías'));
    if(!editingCarta)attach(bar,'manage-gallery','Editar galería',()=>showPanel('gallery','Galería'));
   }
   if(!editingCarta){
    const suggestions=$('#sugerencias');
    if(suggestions)attach($('h2',suggestions)||suggestions,'new-highlight','+ Añadir sugerencia',()=>editor('highlights'));
    else attach($('.menu-intro'),'new-highlight','+ Añadir sugerencia',()=>editor('highlights'));
   }
  }
  const gallery=$('#v2-home-gallery');if(gallery){before(gallery,'manage-gallery','Editar galería',()=>showPanel('gallery','Galería'));for(const g of $$('[data-gallery-photo]',gallery)){const item=data.gallery.find(x=>x.id===g.dataset.galleryPhoto);if(item)g.classList.toggle('oe-hidden-item',item.available===false);}}
  const season=$('#temporada');if(season){if(season.hidden)season.hidden=false;const slider=$('.season-slider',season);before(slider,'new-season','+ Añadir propuesta',()=>editor('seasonal'));attach($('.season-header',season)||$('h2',season)||season,'toggle-season',data.settings.seasonEnabled===false?'Mostrar temporada':'Ocultar temporada',()=>{data.settings.seasonEnabled=data.settings.seasonEnabled===false;mark();render();});}
  // Los textos estructurales del inicio no tienen controles de edición.
 }
 function navigate(id){section=id;search='';render(false);main().focus({preventScroll:true});}
 function heading(title,action=''){return `<div class="admin-heading"><h1>${esc(title)}</h1>${action}</div>`;}
 function render(updateSurface=true){
  if(data&&updateSurface)window.dispatchEvent(new CustomEvent('obaia:editor-render',{detail:drawData()}));
  if($('#tools')?.hidden){status();return;}
  if(section==='categories')listCategories();
  else if(section==='gallery')gallery();
  else if(section==='settings')settings();
  else if(section==='history')recovery();
  bind();status();
 }
 const expandedCategories = new Set();

 function listCategories(){
  main().innerHTML = heading('Categorías',btn('Añadir categoría','new','data-collection="categories"','primary')) +
   `<div class="admin-filters"><input type="search" id="search" aria-label="Buscar" placeholder="Buscar por nombre…" value="${esc(search)}"></div><div id="entity-list"></div>`;
  updateCategories();
  $('#search').oninput = event => {
   search = event.target.value;
   updateCategories();
   bindRows();
  };
 }

 function updateCategories(){
  const query = search.trim().toLowerCase();
  const matches = item => name(item).toLowerCase().includes(query);
  const list = $('#entity-list');
  list.innerHTML = sorted(data.categories).map(category => {
   const groups = sorted(data.subcategories.filter(group => group.category === category.id));
   if (!matches(category) && !groups.some(matches)) return '';
   return `<details class="admin-category-detail" data-category-detail="${category.id}" ${expandedCategories.has(category.id) || query ? 'open' : ''}>
    <summary><strong>${esc(name(category))}</strong><span>${groups.length} ${groups.length === 1 ? 'subcategoría' : 'subcategorías'}</span></summary>
    <div class="admin-category-detail-body">
     ${row(category,'categories')}
     <div class="admin-heading"><h3>Subcategorías</h3>${btn('Añadir subcategoría','new',`data-collection="subcategories" data-category="${category.id}"`)}</div>
     ${groups.length ? groups.map(group => row(group,'subcategories')).join('') : '<p class="admin-help">Todavía no hay subcategorías.</p>'}
    </div>
   </details>`;
  }).join('');
  for (const detail of $$('[data-category-detail]',list)) {
   detail.ontoggle = () => {
    if (!detail.isConnected || query) return;
    if (detail.open) expandedCategories.add(detail.dataset.categoryDetail);
    else expandedCategories.delete(detail.dataset.categoryDetail);
   };
  }
 }
 function row(x,collection){
  const attributes=`data-collection="${collection}" data-id="${x.id}"`,m=media(x.image);
  const detail=collection==='extras'?x.scope==='global'?'Toda la carta':x.scope==='product'?'Productos seleccionados':x.categories.map(id=>name(data.categories.find(c=>c.id===id))).join(', '):x.category?name(data.categories.find(c=>c.id===x.category)):'';
  return `<article class="admin-row">${m?`<img class="admin-thumb" src="${esc(m.small||m.url)}" alt="">`:''}<div class="admin-row-copy"><h2>${esc(name(x))}</h2><p>${esc(detail)} ${'price'in x?' · '+money(x.price):''}</p>${badge(x.available!==false?'Visible':'Oculto',x.available===false)}</div>${btn('Editar','edit',attributes)}${btn('Subir','up',attributes)}${btn('Bajar','down',attributes)}</article>`;
 }
 function gallery(){
  main().innerHTML=heading('Momentos OBAIA',btn('+ Añadir fotografía','new','data-collection="gallery"','primary'))+`<div class="admin-panel"><label class="admin-check"><input type="checkbox" id="gallery-enabled" ${data.settings.galleryEnabled!==false?'checked':''}>Mostrar galería</label>${editingHome?'':'<p><a class="oe-link" href="/editor/inicio#momentos">Ver galería en el inicio</a></p>'}<p class="admin-help">Canva: 1067 × 1600 px (vertical 2:3). Deja margen alrededor del motivo.</p></div><div class="admin-gallery-grid">${sorted(data.gallery).map(g=>{const m=media(g.image);return `<article class="admin-gallery-card">${m?`<img src="${esc(m.small||m.url)}" alt="${esc(g.caption.es)}" loading="lazy">`:''}<div><h2>${esc(g.caption.es||m?.name)}</h2>${badge(g.available!==false?'Visible':'Oculta',g.available===false)}${g.featured?badge('Protagonista'):''}${btn('Editar','edit',`data-collection="gallery" data-id="${g.id}"`)}${btn('Subir','up',`data-collection="gallery" data-id="${g.id}"`)}${btn('Bajar','down',`data-collection="gallery" data-id="${g.id}"`)}</div></article>`;}).join('')}</div>`;
  $('#gallery-enabled').onchange=e=>{data.settings.galleryEnabled=e.target.checked;mark();render();};
 }
 const TEXT_LIMITS={"name":90,"description":350,"subtitle":100,"caption":150,"brand":80,"note":180};
 const limitFor=key=>TEXT_LIMITS[key.split('.')[0]]||(/^size\d+$/.test(key.split('.')[0])?90:0);
 function field(label,key,value,type='text',help='',override){const max=override??limitFor(key),limit=max?`maxlength="${max}"`:'';return `<label class="admin-field"><span>${label}</span>${type==='textarea'?`<textarea name="${key}" ${limit}>${esc(value)}</textarea>`:`<input name="${key}" type="${type}" value="${esc(value)}" ${limit} ${type==='number'?'step="0.01" min="0" max="10000"':''}>`}${max?`<small>Máximo ${max} caracteres.</small>`:''}${help?`<small>${help}</small>`:''}</label>`;}
 function localizedFields(fields,item,collection){return fields.map(([key,label])=>field(label,`${key}.es`,item[key]?.es||'',key==='name'?'text':'textarea','',collection==='extras'&&key==='name'?160:undefined)).join('');}
 function readLocalized(form,fields,item,collection){for(const [key,label] of fields){const previous=item[key]||empty(),next=form.elements[`${key}.es`].value.trim(),max=collection==='extras'&&key==='name'?160:limitFor(key);if(next!==previous.es&&max&&next.length>max)throw Error(`${label}: máximo ${max} caracteres.`);item[key]=next===previous.es?{...previous,es:next}:{...previous,es:next,en:'',eu:'',fr:''};}}
 const photoAdvice={products:'1600 × 1067 px (horizontal 3:2) para el visor; centra el producto.',categories:'1600 × 800 px (horizontal 2:1); en escritorio se recorta a 21:8. Centra el motivo y deja margen arriba y abajo.',highlights:'1450 × 1000 px (horizontal 1,45:1), como la postal de la carta.',seasonal:'1067 × 1600 px (vertical 2:3), con el motivo centrado.',gallery:'1067 × 1600 px (vertical 2:3); el mosaico recorta de forma diferente según la pantalla.'};
 function imageField(item,collection){
  const photo = media(item.image);
  return `<input type="hidden" name="image" value="${esc(item.image || '')}">
   <img class="admin-editor-image" id="editor-image" ${photo ? `src="${esc(photo.url)}"` : 'hidden'} alt="Vista de la fotografía seleccionada">
   <label class="admin-field"><span>${photo ? 'Sustituir fotografía' : 'Subir fotografía'}</span>
    <input type="file" name="image-upload" accept="image/jpeg,image/png,image/webp">
    <small><strong>Canva:</strong> ${esc(photoAdvice[collection]||photoAdvice.products)} Exporta JPG, PNG o WebP · Máximo 10 MB. ${photo?`Foto actual: ${photo.width} × ${photo.height} px.`:""}</small>
   </label>
   <button class="admin-button" type="button" id="remove-image" ${photo ? '' : 'hidden'}>Quitar fotografía</button>`;
 }
 function scheduleFields(item){return `<div class="admin-form-grid">${field('Inicio (opcional)','start',toMadrid(item.start),'datetime-local')}${field('Final (opcional)','end',toMadrid(item.end),'datetime-local')}</div><p class="admin-help">Zona horaria: Europe/Madrid. Sin fechas, se muestra mientras esté activo. Al terminar, se oculta automáticamente.</p>`;}
 function toMadrid(iso){if(!iso)return '';const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));return parts.replace(' ','T');}
 function fromMadrid(local){
  if(!local)return '';const naive=Date.parse(local+'Z');if(!Number.isFinite(naive))throw Error('Fecha no válida.');
  const matches=[naive-3600000,naive-7200000].filter(x=>toMadrid(new Date(x).toISOString())===local);
  if(matches.length!==1)throw Error('Esta hora coincide con el cambio de horario. Selecciona una hora distinta.');return new Date(matches[0]).toISOString();
 }
 const madridDisplay=iso=>new Intl.DateTimeFormat('es',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'}).format(new Date(iso));
 function defaultItem(collection){const id=collection.slice(0,10)+'-'+crypto.randomUUID().slice(0,8),common={id,available:true,order:Math.max(-1,...data[collection].map(x=>x.order||0))+1};
  if(collection==='products')return {...common,name:empty(),description:empty(),price:0,image:'',category:data.categories[0]?.id||'',subcategory:'',brand:''};
  if(collection==='categories')return {...common,name:empty(),subtitle:empty(),image:''};
  if(collection==='subcategories')return {...common,name:empty(),category:data.categories[0]?.id||''};
  if(collection==='extras')return {...common,name:empty(),price:0,scope:'category',categories:[],products:[]};
  if(collection==='highlights')return {...common,name:empty(),description:empty(),price:0,image:'',product:'',start:'',end:''};
  if(collection==='seasonal')return {...common,name:empty(),description:empty(),image:''};
  if(collection==='gallery')return {...common,image:'',caption:empty(),featured:false};
 }
 function productLabelFields(item) {
  const selected = item.productLabel ?? (item.best ? 'favorite' : '');
  const options = Object.entries(productLabels).map(([id,label]) =>
   `<option value="${id}" ${selected === id ? 'selected' : ''}>${esc(label)}</option>`).join('');
  return `<label class="admin-field"><span>Etiqueta en la carta (opcional)</span><select name="productLabel">${options}</select></label>
   <label class="admin-field" id="custom-product-label" ${selected === 'custom' ? '' : 'hidden'}>
    <span>Texto de la etiqueta</span><input name="productLabelText" maxlength="32" value="${esc(item.productLabelText || '')}">
   </label>`;
 }

 function extraTargets(item) {
  const choices = (key,items) => items.map(target => `<label class="admin-check admin-target-option">
   <input type="checkbox" name="${key}" value="${target.id}" ${item[key].includes(target.id) ? 'checked' : ''}> ${esc(name(target))}
  </label>`).join('');
  const categories = sorted(data.categories);
  const productGroups = categories.map(category => {
   const products = sorted(data.products.filter(product => product.category === category.id));
   return products.length ? `<div class="admin-target-group"><strong>${esc(name(category))}</strong>${choices('products',products)}</div>` : '';
  }).join('');
  return `<label class="admin-field"><span>Se aplica a</span>
   <select name="scope">
    ${item.scope==='global'?'<option value="global" selected>Toda la carta (existente)</option>':''}
    <option value="category" ${item.scope === 'category' ? 'selected' : ''}>Categorías</option>
    <option value="product" ${item.scope === 'product' ? 'selected' : ''}>Productos concretos</option>
   </select>
  </label>
  <fieldset class="admin-targets" id="extra-categories" ${item.scope === 'category' ? '' : 'hidden'}>
   <legend>Marca las categorías</legend>${choices('categories',categories)}
  </fieldset>
  <fieldset class="admin-targets" id="extra-products" ${item.scope === 'product' ? '' : 'hidden'}>
   <legend>Marca los productos</legend>${productGroups}
  </fieldset>`;
 }
 function editor(collection,id,context={}){
  const existing=data[collection].find(x=>x.id===id),item=structuredClone(existing||defaultItem(collection));
  if (!existing && collection==='extras'){if(context.scope)item.scope=context.scope;if(context.category){item.categories=[context.category];if(context.subcategory)item.subcategoryByCategory={[context.category]:context.subcategory};}}
   if (!existing && context.category && collection!=='extras') {
   item.category = context.category;
   if (collection === 'products') item.subcategory = context.subcategory || '';
  }
  let pendingPhoto;
  const localized={products:[['name','Nombre'],['description','Descripción']],categories:[['name','Nombre'],['subtitle','Subtítulo']],subcategories:[['name','Nombre']],extras:[['name','Nombre']],highlights:[['name','Nombre'],['description','Descripción']],seasonal:[['name','Nombre'],['description','Descripción']],gallery:[['caption','Descripción de la fotografía']]}[collection];
  let controls='';
  if(['products','extras','highlights'].includes(collection))controls+=field('Precio en euros','price',item.price===null?'':(item.price/100).toFixed(2),'number',collection==='products'?'Déjalo vacío para consultar en barra. En açaí se usan los tamaños.':'');
  if(['products','categories','highlights','gallery','seasonal'].includes(collection))controls+=imageField(item,collection);
  if(collection==='subcategories')controls+=`<label class="admin-field"><span>Categoría</span><select name="category">${opts(data.categories,item.category,false)}</select></label>`;
  if(collection==='products')controls+=`<details class="oe-advanced"><summary>Más opciones del producto</summary><label class="admin-field"><span>Categoría</span><select name="category">${opts(data.categories,item.category,false)}</select></label><label class="admin-field"><span>Subcategoría (opcional)</span><select name="subcategory">${opts(data.subcategories.filter(x=>x.category===item.category),item.subcategory)}</select></label>${field('Marca (opcional)','brand',item.brand)}${productLabelFields(item)}</details>`;
  if(collection==='seasonal')controls+=scheduleFields(item);
  if(collection==='highlights')controls=`<label class="admin-field"><span>Producto existente (opcional)</span><select name="product">${opts(data.products,item.product)}</select><small>Al seleccionarlo se copian sus textos y precio. Puedes personalizarlos.</small></label>`+controls+scheduleFields(item);
  if(collection==='extras')controls+=`<details class="oe-advanced"><summary>Ámbito del suplemento</summary>${extraTargets(item)}<div class="admin-panel"><strong>Subcategoría por categoría (opcional)</strong>${sorted(data.categories).filter(c=>data.subcategories.some(s=>s.category===c.id)).map(c=>`<label class="admin-field"><span>${esc(name(c))}</span><select name="subtarget.${c.id}">${opts(data.subcategories.filter(s=>s.category===c.id),item.subcategoryByCategory?.[c.id]||'')}</select></label>`).join('')}</div></details>`;
  if(collection==='gallery')controls+=`<label class="admin-check"><input type="checkbox" name="featured" ${item.featured?'checked':''}>Fotografía protagonista</label>`;
  controls+=`<label class="admin-check"><input name="available" type="checkbox" ${item.available!==false?'checked':''}>${collection==='highlights'?'Activar destacado':'Visible en la web'}</label>`;
  const contextLine=collection==='products'||collection==='subcategories'?name(data.categories.find(c=>c.id===item.category))+(item.subcategory?' · '+name(data.subcategories.find(g=>g.id===item.subcategory)):''):collection==='extras'?(item.scope==='category'?item.categories.map(c=>name(data.categories.find(x=>x.id===c))).join(', '):item.scope==='global'?'Suplemento existente de toda la carta':'Productos concretos'):'';
  openDialog(`${existing?'Editar':'Añadir'} · ${existing?name(existing):modules[collection]||'Subcategoría'}`,`${contextLine?`<p class="admin-help">${esc(contextLine)}${collection==='extras'&&(item.scope==='global'||item.categories.length>1||item.products.length>1)?' · Los cambios afectan a todos los destinos de este suplemento.':''}</p>`:''}<form id="entity-form">${localizedFields(localized,item,collection)}${controls}<p class="admin-help" id="form-error" role="alert"></p><div class="admin-savebar">${existing&&collection==='extras'&&!editingCarta?'':existing?btn('Eliminar','delete',`data-collection="${esc(collection)}" data-id="${esc(id)}"`,'danger'):'<button class="admin-button" type="button" data-close>Cancelar</button>'}<button class="admin-button primary" type="submit">Aplicar al borrador</button></div></form>`);
  const form=$('#entity-form',dialog);if(form.elements.price)form.elements.price.step='0.01';
   if(existing&&!['products','extras'].includes(collection)){const ops=document.createElement('details');ops.className='oe-advanced oe-entity-actions';const attrs=`data-collection="${esc(collection)}" data-id="${esc(id)}"`;ops.innerHTML='<summary>Orden y otras acciones</summary><div class="admin-actions">'+btn('Subir en el orden','up',attrs)+btn('Bajar en el orden','down',attrs)+(collection==='highlights'?btn('Duplicar sugerencia','duplicate',attrs):'')+'</div>';$('.admin-savebar',form).before(ops);}
  bindRows(dialog);

  form.elements.productLabel?.addEventListener('change',() => {
   $('#custom-product-label',form).hidden = form.elements.productLabel.value !== 'custom';
  });
  const preview = () => {
   const id = form.elements.image?.value;
   const photo = pendingPhoto?.id === id ? pendingPhoto : media(id);
   const img = $('#editor-image',form);
   if (!img) return;
   img.hidden = !photo;
   if (photo) img.src = photo.url;
   else img.removeAttribute('src');
   $('#remove-image',form).hidden = !photo;
  };
  $('#remove-image',form)?.addEventListener('click',() => {
   form.elements.image.value = '';
   form.elements['image-upload'].value = '';
   pendingPhoto = undefined;
   preview();
  });
  form.elements['image-upload']?.addEventListener('change',event => guarded(async () => {
   const file = event.target.files[0];
   if (!file) return;
   const submit = $('button[type=submit]',form);
   submit.disabled = true;
   try {
    pendingPhoto = await upload(file);
    form.elements.image.value = pendingPhoto.id;
    preview();
   } catch (error) {
    $('#form-error',form).textContent = error.message;
   } finally {
    submit.disabled = false;
   }
  }));
  form.elements.category?.addEventListener('change',()=>{if(form.elements.subcategory)form.elements.subcategory.innerHTML=opts(data.subcategories.filter(x=>x.category===form.elements.category.value),'');});
  if(form.elements.scope){const update=()=>{$('#extra-categories').hidden=form.elements.scope.value!=='category';$('#extra-products').hidden=form.elements.scope.value!=='product';};form.elements.scope.onchange=update;update();}
  form.elements.product?.addEventListener('change',()=>{const p=data.products.find(x=>x.id===form.elements.product.value);if(!p)return;for(const key of ['name','description']){item[key]=structuredClone(p[key]);form.elements[`${key}.es`].value=p[key].es||'';}form.elements.price.value=p.price===null?'':(p.price/100).toFixed(2);form.elements.image.value=p.image;preview();});
  form.onsubmit=e=>{
   e.preventDefault();try{
    readLocalized(form,localized,item,collection);
    for(const key of ['category','subcategory','brand','image','product','scope'])if(form.elements[key])item[key]=form.elements[key].value;
    if(form.elements.brand&&item.brand.length>80&&item.brand!==existing?.brand)throw Error('Marca: máximo 80 caracteres.');
    if(form.elements.price){const value=form.elements.price.value;item.price=value===''?null:Math.round(Number(value)*100);if(value===''&&collection!=='products'&&!item.product)throw Error('Indica el precio.');}
    if(form.elements.available)item.available=form.elements.available.checked;
    if(form.elements.featured)item.featured=form.elements.featured.checked;
    if(form.elements.start){item.start=fromMadrid(form.elements.start.value);item.end=fromMadrid(form.elements.end.value);if(item.start&&item.end&&item.start>=item.end)throw Error('El final debe ser posterior al inicio.');}
    if(collection==='products'){
     item.productLabel = form.elements.productLabel.value;
     if (item.productLabel === 'custom') {
      item.productLabelText = form.elements.productLabelText.value.trim();
      if (!item.productLabelText) throw Error('Escribe el texto de la etiqueta.');
     } else {
      delete item.productLabelText;
     }
     delete item.best;
    }
    if(collection==='extras'){
     const selection = new FormData(form);
     item.categories = item.scope === 'category' ? selection.getAll('categories') : [];
     item.products = item.scope === 'product' ? selection.getAll('products') : [];
      item.subcategoryByCategory=Object.fromEntries(item.categories.map(c=>[c,form.elements['subtarget.'+c]?.value||'']).filter(([,v])=>v));if(!Object.keys(item.subcategoryByCategory).length)delete item.subcategoryByCategory;
     if(item.scope==='category'&&!item.categories.length)throw Error('Selecciona al menos una categoría.');
     if(item.scope==='product'&&!item.products.length)throw Error('Selecciona al menos un producto.');
    }
    if(collection==='gallery'){if(!item.image||!item.caption.es)throw Error('Selecciona una fotografía y añade su descripción.');}
    else if(!item.name.es)throw Error('Indica el nombre en español.');
    if (pendingPhoto?.id === item.image && pendingPhoto && !media(item.image)) data.media.push(pendingPhoto);
    if(existing)data[collection][data[collection].indexOf(existing)]=item;else data[collection].push(item);
    mark();dialog.close();render();notice('Aplicado al borrador. Guarda para conservar los cambios.');
   }catch(err){$('#form-error',dialog).textContent=err.message;}
  };
 }
 function openDialog(title,content){
  dialogOpener=document.activeElement;
  const item=dialogOpener?.closest('[data-product-id],[data-oe-collection],[data-oe-group],.menu-section[id]');
  const control=dialogOpener?.dataset.oeControl;
  const identifier=['data-product-id','data-oe-id','data-oe-group','id'].find(attr=>item?.hasAttribute(attr));
  dialogControl=control&&identifier
   ? item.tagName+'['+identifier+'="'+CSS.escape(item.getAttribute(identifier))+'"] [data-oe-control="'+CSS.escape(control)+'"]'
   : null;
  dialog.innerHTML=`<div class="admin-editor-top"><h2 id="editor-title">${esc(title)}</h2><button class="admin-button subtle" type="button" data-close aria-label="Cerrar editor">×</button></div>${content}`;
  $$('[data-close]',dialog).forEach(button => button.onclick = dismissDialog);
  initialDialogValues = dialogValues();
  dialog.showModal();document.documentElement.classList.add('oe-modal-open');
 }
 async function uploadWebP(bytes){
  const res=await fetch('/api/media',{method:'POST',headers:{'X-CSRF-Token':csrf,'Content-Type':'application/octet-stream'},body:bytes});
  const photo=await res.json();
  if(!res.ok)throw Error(photo.error);
  return photo;
 }
 async function stageBackupPhotos(snapshot, files, progress){
  if(!snapshot||typeof snapshot!=='object'||!files||typeof files!=='object')
   throw Error('Elige un archivo de copia de seguridad de OBAIA.');
  const images=new Set();
  for(const menu of [snapshot,snapshot.carta].filter(Boolean)){
   const used=new Set(['categories','subcategories','products','extras','highlights','seasonal','gallery']
    .flatMap(key=>Array.isArray(menu[key])?menu[key].map(item=>item?.image):[]));
   if(!Array.isArray(menu.media))throw Error('El archivo de copia está incompleto.');
   for(const photo of menu.media)if(used.has(photo?.id)&&/^\/media\/upload-[a-f0-9]{24}\.webp$/.test(photo.url))images.add(photo.id);
  }
  for(const id of images)if(typeof files[id]!=='string')throw Error('Falta una fotografía en la copia de seguridad.');
  let count=0;
  for(const id of images){
   progress.textContent=`Verificando fotografía ${++count} de ${images.size}…`;
   const bytes=Uint8Array.from(atob(files[id]),char=>char.charCodeAt(0));
   if((await uploadWebP(bytes)).id!==id)throw Error('Una fotografía de la copia está dañada.');
  }
 }
 async function upload(file){
  if(file.size>10*1024*1024)throw Error('La imagen supera los 10 MB.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Elige una imagen JPG, PNG o WebP.');
  const bitmap=await createImageBitmap(file);const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(bitmap,0,0,width,height);bitmap.close();let optimized=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.9));
  if(optimized?.size>1450000)optimized=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.76));if(!optimized||optimized.type!=='image/webp')throw Error('Este navegador no pudo preparar la fotografía.');const m=await uploadWebP(optimized);
  const existing=data.media.find(x=>x.id===m.id);if(existing)return existing;
  const label=file.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ');
  const item={...m,name:label,alt:{es:label,en:'',eu:'',fr:''},tag:'Nuevas fotografías'};
  return item;
 }
 function settings(){
  main().innerHTML=heading('Configuración')+`<p>Tamaños de açaí. Los precios se indican en euros e incluyen IVA.</p><form id="settings-form" class="admin-settings"><div class="admin-panel"><h2>Tamaños de açaí</h2>${data.acai.sizes.map((s,i)=>field(s.name.es,`size-${i}`,(s.price/100).toFixed(2),'number')).join('')}</div><div class="admin-actions"><button class="admin-button primary" type="submit">Aplicar al borrador</button>${btn('Editar texto de toppings de açaí','acai-copy')}</div></form>`;
  $('#settings-form').onsubmit=e=>{e.preventDefault();data.acai.sizes.forEach((s,i)=>s.price=Math.round(Number(e.target.elements['size-'+i].value)*100));mark();render();notice('Configuración aplicada al borrador.');};
 }
 async function recovery(){
  main().innerHTML=`<div class="oe-settings-intro"><h1>Tu web, bajo control</h1><p>Prepara cambios sin afectar a la página que ven los clientes.</p></div>
  <section class="admin-panel oe-settings-card" aria-labelledby="draft-heading"><div class="oe-settings-eyebrow">01 · TRABAJO ACTUAL</div><h2 id="draft-heading">Tu borrador</h2><p>Es la página que estás preparando. Puedes guardarla y revisarla tantas veces como quieras sin publicarla.</p><div class="oe-draft-state" id="draft-state" role="status"></div><p>Cuando esté lista, pulsa <strong>Publicar</strong> para revisar los cambios y aplicarlos a la página publicada.</p></section>
  <section class="admin-panel oe-settings-card" aria-labelledby="versions-heading"><div class="oe-settings-eyebrow">02 · PARA OTRA OCASIÓN</div><h2 id="versions-heading">Mis versiones guardadas</h2><p>Guarda hasta siete cartas de temporada con sus fotos. Puedes marcar una como predeterminada y usarla cuando quieras.</p><form id="named-form"><label class="admin-field"><span>¿Cómo quieres llamar a esta versión?</span><input name="name" required maxlength="80" placeholder="Ej. Carta de invierno 2026"></label><button class="admin-button primary" type="submit">Guardar como nueva versión</button></form><p class="oe-settings-subhead" id="named-count">Versiones disponibles</p><div id="named-list" aria-live="polite">Cargando versiones…</div><p class="oe-settings-note">Al pulsar <strong>Usar esta versión</strong>, se carga como borrador. La página publicada permanece igual. Puedes recuperar el borrador anterior desde el historial.</p></section>
  <section class="admin-panel oe-settings-card" aria-labelledby="backup-heading">
   <h2 id="backup-heading">Copia de seguridad</h2>
   <p>Descarga la web publicada, el borrador y sus fotos en un archivo. Las cartas guardadas siguen disponibles arriba.</p>
   <button class="admin-button primary oe-full-button" id="backup-download" type="button">Descargar copia de seguridad</button>
   <div class="oe-restore-box">
    <p>Elige una copia para recuperar su contenido como borrador. Puedes revisarlo antes de publicar.</p>
    <button class="admin-button oe-full-button" id="backup-select" type="button">Recuperar copia de seguridad</button>
    <input type="file" id="backup-import" accept="application/json,.json" hidden>
    <div id="backup-result"></div>
   </div>
  </section>
  <details class="oe-advanced"><summary>Historial y recuperación de cambios</summary><p>Recupera uno de los últimos 50 estados guardados automáticamente. Si te equivocaste al publicar, puedes volver a la publicación anterior.</p><div class="admin-actions"><button class="admin-button" type="button" data-action="undo-publication" ${canUndo?'':'disabled'}>Deshacer última publicación</button></div><div id="history-list">Cargando historial…</div><details class="oe-advanced oe-technical"><summary>Opciones técnicas (solo catálogo)</summary><p>Estos archivos no incluyen las fotografías. Para proteger todo, usa la copia de seguridad.</p><div class="admin-actions"><a class="admin-button" href="/api/export" download>Exportar borrador (JSON)</a><a class="admin-button" href="/api/export-published" download>Exportar publicado (JSON)</a><button class="admin-button" id="catalogue-select" type="button">Importar catálogo (JSON)</button><input type="file" id="import-catalogue" accept="application/json,.json" hidden></div></details></details>`;
  main().insertAdjacentHTML('beforeend','<div class="admin-actions"><button type="button" class="admin-button" id="logout">Cerrar sesión</button></div>');
  $('#logout').onclick=()=>guarded(async()=>{
   if(dirty&&!confirm('Hay cambios sin guardar. ¿Cerrar sesión y descartarlos?'))return;
   await api('/api/logout','POST');dirty=false;location.replace('/admin');
  });
  status();$('#backup-select').onclick=()=>$('#backup-import').click();$('#catalogue-select').onclick=()=>$('#import-catalogue').click();
  $('#named-form').onsubmit=e=>{e.preventDefault();const title=e.target.elements.name.value.trim();guarded(async()=>{await save(true);await api('/api/copies','POST',{revision,name:title});await load();render();notice('Versión guardada. Puedes volver a usarla cuando quieras.');});};
  $('#backup-download').onclick=()=>guarded(async()=>{
   await save(true);
   const response=await fetch('/api/backup');
   if(!response.ok)throw Error((await response.json()).error||'No se pudo descargar la copia.');
   const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');
   link.href=url;link.download='OBAIA-copia-'+new Date().toISOString().slice(0,10)+'.json';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),2000);
   notice('Copia de seguridad descargada. Consérvala para poder recuperar la web.');
  });
  $('#backup-import').onchange=event=>{
   const file=event.target.files[0];
   event.target.value='';
   if(!file)return;
   $('#backup-select').focus();
   guarded(async()=>{
    if(file.size>24*1024*1024)throw Error('Este archivo supera los 24 MiB admitidos.');
    let backup;
    try{backup=JSON.parse(await file.text());}catch{throw Error('Elige el archivo de copia de seguridad descargado desde el editor.');}
    if(!['obaia-editor-current-v2','obaia-editor-backup-v1'].includes(backup?.format))
     throw Error('Elige un archivo de copia de seguridad de OBAIA.');
    const choices=[['live','Web publicada en la copia'],['draft','Borrador de la copia']];
    if(backup.format==='obaia-editor-backup-v1'){
     if(backup.previous)choices.push(['previous','Publicación anterior de la copia']);
     if(Array.isArray(backup.copies))backup.copies.forEach((entry,index)=>{
      choices.push(['copies:'+index,String(entry?.name||'Versión guardada')]);
     });
     if(Array.isArray(backup.history))backup.history.forEach((entry,index)=>{
      choices.push(['history:'+index,String(entry?.kind||'Revisión')+' · '+String(entry?.created||'').slice(0,10)]);
     });
    }
    openDialog('Recuperar copia de seguridad',`<form id="recover-backup">
     <p>Elige qué quieres recuperar de «${esc(file.name)}». Se cargará como borrador para que puedas revisarlo.</p>
     <label class="admin-field"><span>Contenido a recuperar</span><select name="source">${choices.map(([value,label])=>`<option value="${value}">${esc(label)}</option>`).join('')}</select></label>
     <p id="backup-progress" role="status"></p><div class="admin-savebar"><button class="admin-button" type="button" data-close>Cancelar</button>
     <button class="admin-button primary" type="submit">Recuperar como borrador</button></div>
    </form>`);
    const form=$('#recover-backup',dialog);
    form.elements.source.onchange=()=>{initialDialogValues=dialogValues();};
    form.onsubmit=event=>{
     event.preventDefault();
     guarded(async()=>{
      const source=form.elements.source.value;
      const [group,index]=source.split(':');
      const selected=index===undefined?backup[source]:backup[group][Number(index)]?.data;
      const submit=$('button[type=submit]',form),progress=$('#backup-progress',form);
      submit.disabled=true;
      try{
       await stageBackupPhotos(selected,backup.files,progress);
       if(!form.isConnected||!dialog.open)return;
       await save(true);
       if(!form.isConnected||!dialog.open)return;
       await api('/api/backup','POST',{revision,staged:true,backup:{format:'obaia-editor-current-v2',draft:selected,files:{}}});
      }finally{submit.disabled=false;progress.textContent='';}
      dialog.close();
      await load();render();
      const result=$('#backup-result');
      if(!result){notice('Copia recuperada. Abre Vista previa para revisar el borrador.');return;}
      result.innerHTML=`<p role="status">Copia recuperada como borrador. Pulsa Publicar cuando hayas revisado el contenido.</p>
       <a class="admin-button primary" id="backup-preview-link" href="/preview/${surface}" target="_blank" rel="noopener">Revisar contenido recuperado ↗</a>`;
      requestAnimationFrame(()=>$('a',result)?.focus());
     });
    };
   });
  };
  $('#import-catalogue').onchange=e=>guarded(async()=>{const file=e.target.files[0];e.target.value='';if(!file)return;if(!confirm('¿Importar el catálogo como borrador? Se conservará la versión anterior y los textos fijos actuales.'))return;await save(true);await api('/api/import','POST',{data:JSON.parse(await file.text()),revision});await load();render();notice('Catálogo importado como borrador.');});
  const panel=$('#named-list'),history=$('#history-list');
  try{
   const [copies,hist]=await Promise.all([api('/api/copies'),api('/api/history')]);
   if(!panel.isConnected)return;
   $('#named-count').textContent=`${copies.items.length} de ${copies.limit} cartas guardadas`;
   const full=copies.items.length>=copies.limit;
   const submit=$('#named-form button[type=submit]');
   submit.disabled=full;
   if(full)submit.textContent='Elimina una versión para guardar otra';
   panel.innerHTML=copies.items.length?copies.items.map(copy=>{
    const standard=copy.id===copies.defaultId;
    const attrs=`data-copy="${esc(copy.id)}"`;
    return `<div class="admin-row"><div class="admin-row-copy"><strong>${esc(copy.name)}</strong>
     ${standard?badge('Predeterminada'):''}<p>${madridDisplay(copy.created)}</p></div><div class="admin-actions">
     ${btn(standard?'Usar carta predeterminada':'Usar esta versión','restore-copy',attrs)}
     ${standard?'':btn('Marcar como predeterminada','default-copy',attrs)}
     ${btn('Eliminar','delete-copy',attrs,'danger')}</div></div>`;
   }).join(''):'<p class="admin-help">Guarda tu primera carta para volver a usarla cuando quieras.</p>';
   history.innerHTML=hist.items.length?hist.items.map(x=>`<div class="admin-recovery-row"><span>${madridDisplay(x.created)} · ${esc(x.kind)}</span>${btn('Recuperar','restore',`data-version="${esc(x.id)}"`)}</div>`).join(''):'Todavía no hay versiones anteriores.';
   bindRows();
  }catch(e){notice(e.message,true);}
 }
 function bind(){bindRows();}
 function bindRows(root=main()){$$('[data-action]',root).forEach(b=>b.onclick=()=>guarded(async()=>{
  const action=b.dataset.action,collection=b.dataset.collection,id=b.dataset.id,x=collection?data[collection].find(x=>x.id===id):null;
   if(root===dialog&&action!=='delete'){if(dialogValues()!==initialDialogValues&&!confirm('Hay cambios sin aplicar. ¿Descartarlos y continuar?'))return;dialog.close();}
  if(action==='new'||action==='edit')return editor(collection,id,b.dataset);
  if(action==='toggle'){x.available=x.available===false;mark();render();}
  if(action==='up'||action==='down'){const peers=data[collection].filter(item =>
    collection==='products' ? item.category===x.category && item.subcategory===x.subcategory :
    collection==='subcategories' ? item.category===x.category : true);
   const list=sorted(peers),i=list.indexOf(x),j=i+(action==='up'?-1:1);if(j<0||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];list.forEach((item,index)=>item.order=index);mark();render();}
  if(action==='delete'){
   if(collection==='extras'&&!editingCarta)throw Error('Puedes ocultar este suplemento para conservarlo en el catálogo.');
   if(collection==='categories'&&(data.products.some(p=>p.category===id)||data.subcategories.some(s=>s.category===id)||data.extras.some(e=>e.categories.includes(id))))throw Error('Esta categoría tiene productos, subcategorías o suplementos. Reasígnalos antes de eliminarla.');
   if(collection==='subcategories'&&data.products.some(p=>p.subcategory===id))throw Error('Reasigna sus productos antes de eliminar la subcategoría.');
   if(collection==='products'&&(data.highlights.some(h=>h.product===id)||data.extras.some(e=>e.products.includes(id))))throw Error('Este producto está en uso en destacados o suplementos. Reasígnalos antes de eliminarlo.');
   if(!confirm(`¿Eliminar «${name(x)}» del borrador? Podrás recuperarlo en las versiones guardadas.`))return;
   if(collection==='subcategories'&&data.extras.some(e=>Object.values(e.subcategoryByCategory||{}).includes(id)))throw Error('Reasigna los suplementos de esta subcategoría primero.');data[collection]=data[collection].filter(item=>item!==x);mark();if(root===dialog)dialog.close();render();notice('Eliminado del borrador. Guarda para conservar el cambio.');
  }
  if(action==='undo-publication'){if(dirty)throw Error('Guarda primero los cambios.');if(!confirm('¿Restaurar lo publicado anteriormente? El borrador se conserva.'))return;await api('/api/undo','POST',{revision});await load();render();notice('Publicación deshecha.');}
  if(action==='default-copy'){
   await save(true);
   await api('/api/copies/default','POST',{revision,id:b.dataset.copy});
   await load();render();notice('Carta predeterminada guardada.');
  }
  if(action==='restore-copy'||action==='delete-copy'){
   if(!confirm(action==='restore-copy'?'¿Usar esta versión como borrador? Guardaremos el borrador anterior en el historial. La página publicada no cambiará.':'¿Eliminar esta copia guardada? No cambia el borrador ni la vista cliente.'))return;
   await save(true);await api('/api/copies/'+(action==='restore-copy'?'restore':'delete'),'POST',{revision,id:b.dataset.copy});await load();if(action==='restore-copy')closeTools();render();notice(action==='restore-copy'?'Versión cargada en tu borrador. Pulsa Vista previa: ver como cliente para revisarla.':'Versión eliminada.');
  }
  if(action==='restore'){
   if(dirty&&!confirm('Hay cambios sin guardar. ¿Guardarlos antes de recuperar una versión?'))return;
   await save(true);if(!confirm('¿Recuperar esta versión como borrador? Lo publicado se mantiene.'))return;
   await api('/api/restore','POST',{id:b.dataset.version,revision});await load();render();notice('Versión recuperada como borrador.');
  }
  if(action==='acai-copy'){
   const item={note:data.acai.note};data.acai.sizes.forEach((s,i)=>item['size'+i]=s.name);
   const fields=[['note','Salsa y topping'],...data.acai.sizes.map((_,i)=>['size'+i,'Tamaño '+(i+1)])];
   openDialog('Textos de açaí',`<form id="acai-form">${localizedFields(fields,item)}<div class="admin-savebar"><button class="admin-button primary" type="submit">Aplicar al borrador</button></div></form>`);
   $('#acai-form').onsubmit=e=>{e.preventDefault();try{readLocalized(e.target,fields,item);data.acai.note=item.note;data.acai.sizes.forEach((s,i)=>s.name=item['size'+i]);mark();dialog.close();render();}catch(err){let el=$('.oe-dialog-error',dialog);if(!el){el=document.createElement('p');el.className='oe-dialog-error';el.setAttribute('role','alert');dialog.append(el);}el.textContent=err.message;}};
  }
 }));}
 window.addEventListener('beforeunload',e=>{if(dirty||hasPendingSizes()||(dialog.open&&dialogValues()!==initialDialogValues)){e.preventDefault();e.returnValue='';}});
 (async()=>{try{const session=await api('/api/session');csrf=session.csrf;await load();shell();}catch(e){rejectReady(e);$('#admin-app').textContent='No se pudo abrir el editor. '+e.message;}})();
})();
