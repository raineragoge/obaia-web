(() => {
 'use strict';
 document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('.menu-category-nav');
  const intro = document.querySelector('.menu-intro');
  const backRow = document.querySelector('.category-return');
  const back = backRow.querySelector('button');
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const sections = links.map(a => document.getElementById(a.hash.slice(1)));
  const boost = document.querySelector('.menu-boost');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const aliases = {acais:'bowls',desayunos:'salados',cafes:'bebidas',tostadas:'salados'};
  const copy = {
   es:{back:'Ver categorías',title:'Nuestra carta',choose:'Elige qué te apetece.'},
   en:{back:'All categories',title:'Our menu',choose:'What would you like?'},
   eu:{back:'Kategoriak ikusi',title:'Gure karta',choose:'Zer nahi duzu?'}
  };
  const ease = 'cubic-bezier(.16,1,.3,1)';
  let lastCategory = '';
  let current = null;      // null until the first render, '' = overview, otherwise a section id
  let run = 0;             // increments on every navigation so stale animations stop early
  let running = [];

  function language() {
   const lang = document.documentElement.lang.slice(0,2);
   const text = copy[lang] || copy.es;
   document.querySelectorAll('[data-menu-copy]').forEach(el => {el.textContent = text[el.dataset.menuCopy];});
   document.querySelectorAll('.lang-btn').forEach(button => button.setAttribute('aria-pressed',String(button.id === `btn-${lang}`)));
  }

  function resolve() {
   let hash;
   try { hash = decodeURIComponent(location.hash.slice(1)); } catch { hash = ''; }
   const id = aliases[hash] || hash;
   return sections.find(section => section.id === id) || null;
  }

  // What is on screen for a given state, in reading order.
  function visible(active) {
   if(!active) return [intro, nav];
   const extra = boost && ['smoothies','batidos'].includes(active.id) ? [boost] : [];
   return [backRow, active, ...extra];
  }

  function apply(active) {
   document.body.classList.toggle('menu-overview',!active);
   sections.forEach(section => { section.hidden = section !== active; });
   nav.hidden = !!active;
   intro.hidden = !!active;
   backRow.hidden = !active;
   boost.hidden = !active || !['smoothies','batidos'].includes(active.id);
   if(active) lastCategory = active.id;
   current = active ? active.id : '';
   window.scrollTo({top:0,behavior:'instant'});
  }

  function focusTarget(active) {
   const target = active ? active.querySelector('h2') : links.find(link=>link.hash === '#'+lastCategory) || intro.querySelector('h1');
   target?.focus({preventScroll:true});
  }

  function play(el, frames, options) {
   const animation = el.animate(frames, {fill:'backwards', ...options});
   running.push(animation);
   return animation;
  }

  function stopRunning() {
   running.forEach(animation => animation.cancel());
   running = [];
  }

  // Outgoing view: a short fade that drifts in the direction of travel.
  function leave(nodes, forward) {
   const shift = forward ? -14 : 14;
   const animations = nodes.filter(Boolean).map(el => play(el,
    [{opacity:1,transform:'translate3d(0,0,0)'},{opacity:0,transform:`translate3d(0,${shift}px,0)`}],
    {duration:190,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}));
   // Never wait on the animation alone: hidden tabs can pause it indefinitely.
   const timeout = new Promise(resolve => setTimeout(resolve, 260));
   return Promise.race([Promise.all(animations.map(a => a.finished.catch(() => {}))), timeout]);
  }

  // Incoming view: photo settles, title and rows follow in a short cascade.
  function enter(active, forward) {
   const from = forward ? 18 : -12;
   const rise = (el, delay, distance = from) => play(el,
    [{opacity:0,transform:`translate3d(0,${distance}px,0)`},{opacity:1,transform:'translate3d(0,0,0)'}],
    {duration:520,delay,easing:ease});
   if(!active) {
    rise(intro, 0);
    links.forEach((link,i) => rise(link, 70 + Math.min(i,9)*35, 14));
    return;
   }
   rise(backRow, 0, 0);
   const hero = active.querySelector('.category-hero');
   if(hero) {
    play(hero,[{opacity:0,clipPath:'inset(6% 4% 6% 4% round 14px)'},{opacity:1,clipPath:'inset(0 0 0 0 round 14px)'}],{duration:620,easing:ease});
    const img = hero.querySelector('img');
    if(img) play(img,[{transform:'scale(1.08)'},{transform:'scale(1)'}],{duration:900,easing:ease});
   }
   const content = active.querySelector('.section-content');
   const parts = content ? [...content.children].filter(el => el !== hero) : [];
   let step = 0;
   parts.forEach(el => {
    if(el.classList.contains('product-list')) {
     [...el.children].forEach(item => rise(item, 120 + Math.min(step++,10)*38, 12));
    } else {
     rise(el, 120 + Math.min(step++,10)*38, 12);
    }
   });
   if(!boost.hidden) rise(boost, 120 + Math.min(step,10)*38, 12);
  }

  async function route(animate = true) {
   const active = resolve();
   const id = active ? active.id : '';
   if(current === id) return;
   const token = ++run;
   const smooth = animate && current !== null && !reduced.matches && typeof Element.prototype.animate === 'function';
   if(!smooth) {
    stopRunning();
    apply(active);
    if(animate) focusTarget(active);
    return;
   }
   const forward = !!active;
   const previous = current ? document.getElementById(current) : null;
   const outgoing = visible(previous);
   stopRunning();
   await leave(outgoing, forward);
   if(token !== run) return;
   stopRunning();
   apply(active);
   focusTarget(active);
   enter(active, forward);
  }

  function navigate(hash) {
   if(location.hash !== hash) history.pushState({obaiaMenu:true},'',hash);
   route();
  }
  links.forEach(link=>link.addEventListener('click',event=>{
   if(event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
   event.preventDefault(); navigate(link.hash);
  }));
  back.addEventListener('click',()=>navigate('#categorias'));
  addEventListener('popstate',()=>route());
  addEventListener('hashchange',()=>route());
  addEventListener('pageshow',event=>{ if(event.persisted) { current = null; stopRunning(); } route(false); });
  language();
  new MutationObserver(language).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  route(false);
 });
})();
