(() => {
 'use strict';
 const $=(selector,root=document)=>root.querySelector(selector);
 const $$=(selector,root=document)=>[...root.querySelectorAll(selector)];
 const main=$('.complete-menu'),nav=$('.menu-category-nav .category-scroll');
 if(!main||!nav)return;

 const editing=Boolean(window.ObaiaEditor),preview=location.pathname.startsWith('/preview/');
 const templates=new Map($$('.menu-section',main).map(section=>[section.id,section.cloneNode(true)]));
 const navigation=new Map($$('a',nav).map(link=>[link.hash.slice(1),link.textContent]));
 const photoButton=$('[data-product-photo]',main).cloneNode(true);
 const boost=$('.menu-boost',main).cloneNode(true),legal=$('.menu-legal',main).cloneNode(true);
 const sorted=items=>items.slice().sort((a,b)=>a.order-b.order);
 const element=(tag,className,value)=>{
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(value!==undefined)node.textContent=value;
  return node;
 };
 const lang=()=>document.documentElement.lang.slice(0,2)||'es';
 const staticText=text=>window.obaiaCartaText?.(text,lang())??text;
 const local=value=>value?.[lang()]||value?.es||'';
 const price=value=>new Intl.NumberFormat(lang(),{style:'currency',currency:'EUR'}).format(value/100);
 let data;

 function translateStatic(root) {
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
   const node=walker.currentNode,text=node.textContent.trim(),translated=staticText(text);
   if(text!==translated)node.textContent=node.textContent.replace(text,translated);
  }
  return root;
 }

 function picture(id) {
  const image=data.media.find(entry=>entry.id===id);
  if(!image)return null;
  const node=element('img');
  node.src=image.url;node.alt=local(image.alt);node.loading='lazy';
  node.width=image.width;node.height=image.height;
  return node;
 }

 function extraItem(extra) {
  const item=element('span','extra-option');
  item.append(element('span','',local(extra.name)),document.createTextNode(' '),element('span','extra-price','+'+price(extra.price)));
  if(editing){item.dataset.oeCollection='extras';item.dataset.oeId=extra.id;}
  return item;
 }

 function extras(scope,id,group='') {
  const matches=sorted(data.extras.filter(extra=>{
   if(extra.id==='superalimentos-organicos'&&featuredBoost(extra))return false;
   if(extra.scope!==scope)return false;
   if(scope==='global')return true;
   if(scope==='product')return extra.products.includes(id);
   return extra.categories.includes(id)&&(extra.subcategoryByCategory?.[id]||'')===group;
  }));
  if(!matches.length&&!(editing&&scope==='category'))return null;
  const block=element('div','menu-extra'+(matches.length?'':' oe-empty-extras'));
  if(editing&&scope==='category'){
   block.dataset.oeExtraScope='category';block.dataset.oeExtraGroup=group;
   if(!matches.length)block.append(element('strong','','Suplementos'));
  }
  for(const [index,extra] of matches.entries()){
   if(index)block.append(document.createTextNode(' · '));
   block.append(extraItem(extra));
  }
  return block;
 }

 const labels={'best-seller':'Best seller',favorite:'Favorito',new:'Nuevo',seasonal:'De temporada'};
 function product(item) {
  const row=element('article','product-item');
  if(editing)row.dataset.productId=item.id;
  const info=element('div','product-info'),actions=element('div','product-actions');
  info.append(element('h3','photo-product-name',local(item.name)));
  const label=item.productLabel==='custom'?item.productLabelText:labels[item.productLabel];
  if(label)info.append(element('span','menu-bestseller',staticText(label)));
  if(item.brand)info.append(element('p','product-desc',item.brand));
  if(local(item.description))info.append(element('p','product-desc',local(item.description)));
  const related=extras('product',item.id);
  if(related)info.append(related);
  if(item.price!==null)actions.append(element('span','product-price',price(item.price)));
  else if(item.category!=='bowls')actions.append(element('span','product-price',staticText('Consulta en barra')));
  const photo=data.media.find(entry=>entry.id===item.image);
  if(photo){
   const trigger=photoButton.cloneNode(true);
   trigger.dataset.productPhoto=item.id;trigger.dataset.photoSrc=photo.url;
   if(item.productLabel!=='best-seller')delete trigger.dataset.bestSeller;
   actions.append(trigger);
  }
  row.append(info,actions);
  return row;
 }

 function list(category,group='') {
  const node=element('div','product-list');
  for(const item of sorted(data.products.filter(product=>product.category===category&&(product.subcategory||'')===group)))
   node.append(product(item));
  return node;
 }

 function sectionFor(category) {
  const template=templates.get(category.id);
  const section=template?.cloneNode(true)||element('section','menu-section menu-text-section');
  section.id=category.id;section.setAttribute('aria-labelledby','title-'+category.id);
  let layout=$('.section-layout',section),content=$('.section-content',section);
  if(!layout){
   layout=element('div','section-layout');content=element('div','section-content');
   layout.append(content);section.append(layout);
  }
  let visual=$('.section-visual,.category-hero',section);
  const photo=picture(category.image);
  if(photo){
   if(!visual){visual=element('div','section-visual');layout.prepend(visual);}
   visual.replaceChildren(photo);
  } else visual?.remove();
  const heading=$('h2',content)||element('h2','section-title');
  heading.textContent=local(category.name);heading.id='title-'+category.id;heading.tabIndex=-1;
  const direct=list(category.id);direct.dataset.cartaGroup='direct';
  const options=extras('category',category.id);
  if(category.id==='bowls'&&template){
   const sizes=$('.bowl-sizes',content),sizeTemplate=sizes.firstElementChild.cloneNode(true);
   const originals=$$('.bowl-sizes > div',template);
   sizes.replaceChildren(...data.acai.sizes.map((size,index)=>{
    const node=(originals[index]||sizeTemplate).cloneNode(true);
    $('span',node).textContent=local(size.name);$('strong',node).textContent=price(size.price);
    return node;
   }));
   translateStatic($('.menu-eyebrow',content));
   for(const node of $$('.bowl-step,.bowl-bases,.bowl-extras-heading',content))translateStatic(node);
   $('.product-list',content).replaceWith(direct);
   $('.section-content > .product-desc',section).textContent=local(data.acai.note);
   const original=$('.menu-extra',content);
   if(options)original.replaceWith(options);
   else {original.remove();$('.bowl-extras-heading',content).remove();}
  } else {
   const note=local(category.subtitle);
   content.replaceChildren(heading);
   if(note)content.append(element('p','menu-section-note',note));
   content.append(direct);
   if(options)content.append(options);
  }
  let anchor=direct;
  for(const group of sorted(data.subcategories.filter(item=>item.category===category.id))){
   const el=element('section','carta-subcategory');
   if(editing){
    el.dataset.oeGroup=group.id;
    if(group.available===false)el.classList.add('oe-hidden-item');
   }
   el.append(element('h3','menu-section-note',local(group.name)),list(category.id,group.id));
   const added=extras('category',category.id,group.id);
   if(added)el.append(added);
   anchor.after(el);anchor=el;
  }
  if(editing&&category.available===false)section.classList.add('oe-hidden-item');
  return section;
 }

 function featuredBoost(extra) {
  return extra.scope==='category'&&extra.categories.length===2&&extra.categories.includes('smoothies')&&extra.categories.includes('batidos')&&!Object.keys(extra.subcategoryByCategory||{}).length;
 }

 function render(initial=false) {
  const categories=sorted(data.categories);
  nav.replaceChildren(...categories.map(category=>{
   const original=templates.get(category.id);
   const title=original&&$('h2',original).textContent.trim();
   const label=navigation.get(category.id);
   const link=element('a','',label&&category.name.es===title?staticText(label):local(category.name));
   link.href='#'+category.id;
   return link;
  }));
  const sections=categories.map(sectionFor);
  const global=extras('global','');
  if(global)sections.unshift(global);
  const special=data.extras.find(extra=>extra.id==='superalimentos-organicos'&&featuredBoost(extra));
  if(special){
   const block=translateStatic(boost.cloneNode(true));
   const heading=$('h2',block);
   heading.replaceChildren(document.createTextNode(local(special.name)+' '),element('span','','+'+price(special.price)));
   if(editing){block.dataset.oeCollection='extras';block.dataset.oeId=special.id;}
   sections.push(block);
  }
  main.replaceChildren(...sections,translateStatic(legal.cloneNode(true)));
  main.lang=lang();
  window.dispatchEvent(new CustomEvent('obaia:carta-render',{detail:{initial}}));
 }

 async function load() {
  try {
   let next;
   if(editing)next=await window.ObaiaEditor.catalogue();
   else {
    const response=await fetch(preview?'/api/preview?carta=1':'/catalogo.json?carta=1',{cache:'no-store'});
    if(response.status===401&&preview){location.replace('/admin');return;}
    if(!response.ok)return;
    next=await response.json();
   }
   if(data&&JSON.stringify(data)===JSON.stringify(next))return;
   const initial=!data;
   data=next;render(initial);
  } catch(error) {
   if(editing)console.error('No se pudo cargar Carta.',error);
  }
 }
 if(editing)window.addEventListener('obaia:editor-render',event=>{data=event.detail;render();});
 new MutationObserver(()=>{if(data)render();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 load();
 if(!editing)setInterval(load,30000);
})();
