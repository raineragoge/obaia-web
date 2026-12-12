(() => {
 'use strict';
 document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('.menu-category-nav');
  const categoryLinks=()=>[...nav.querySelectorAll('a[href^="#"]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const aliases = {acais:'bowls',desayunos:'salados',cafes:'bebidas',tostadas:'salados'};
  let scheduled = false;
  let activeId = '';
  const scroller = nav.querySelector('.category-scroll');
  function offset() { return parseFloat(getComputedStyle(nav).top) + nav.offsetHeight + 20; }
  function measure() {
   const header=document.querySelector('#nav-inner');
   document.body.style.setProperty('--category-top',`${Math.ceil(header.getBoundingClientRect().bottom)+16}px`);
   document.body.style.setProperty('--menu-offset', `${offset()}px`);
  }
  function sync() {
   scheduled = false;
   const links=categoryLinks(),sections=links.map(anchor=>document.getElementById(anchor.hash.slice(1))).filter(Boolean);
   if(!sections.length)return;
   let active = sections[0];
   sections.forEach(section => { if ((section.querySelector('h2') || section).getBoundingClientRect().top <= offset()+30) active=section; });
   links.forEach(link => {
    if(link.hash === '#'+active.id) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
   });
   if(activeId !== active.id) {
    activeId=active.id;
    const link=links.find(item=>item.hash==='#'+activeId);
    if(scroller && link) {
     const box=link.getBoundingClientRect(), viewport=scroller.getBoundingClientRect();
     if(box.left<viewport.left+12 || box.right>viewport.right-12)
      scroller.scrollTo({left:scroller.scrollLeft+box.left-viewport.left-(viewport.width-box.width)/2,behavior:reduced.matches?'instant':'smooth'});
    }
   }
  }
  function go(id, push=false) {
   const section=document.getElementById(aliases[id] || id);
   if(!section) return;
   measure();
   if(push){
    const oldURL=location.href;
    history.pushState(null,'','#'+section.id);
    window.dispatchEvent(new HashChangeEvent('hashchange',{oldURL,newURL:location.href}));
   }
   const heading=section.querySelector('h2');
   heading?.focus({preventScroll:true});
   window.scrollTo({top:Math.max(0,scrollY+(heading || section).getBoundingClientRect().top-offset()),behavior:reduced.matches?'instant':'smooth'});
  }
  nav.addEventListener('click',event=>{
   const link=event.target.closest('a[href^="#"]');
   if(!link||event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
   event.preventDefault();go(link.hash.slice(1),true);
  });
  window.addEventListener('obaia:carta-render',event=>{
   activeId='';measure();sync();
   if(event.detail.initial&&location.hash)go(location.hash.slice(1));
  });
  addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(sync);}},{passive:true});
  addEventListener('resize',measure,{passive:true});
  addEventListener('popstate',()=>{if(location.hash)go(location.hash.slice(1));});
  addEventListener('load',()=>{measure();if(location.hash)go(location.hash.slice(1));},{once:true});
  new ResizeObserver(measure).observe(nav);
  new ResizeObserver(measure).observe(document.querySelector('#navbar'));
  measure();sync();
 });
})();
