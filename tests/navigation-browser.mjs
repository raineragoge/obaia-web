import assert from 'node:assert/strict';
import {fixture,client} from './fixture.mjs';
import {openBrowser,environment,authenticate,noOverflow} from './browser-common.mjs';

const app=await fixture(),browser=await openBrowser(),api=await client(app);
const savedState=async()=>await (await api('/api/content')).json();
try {
 const {page,context,errors}=await environment(browser,390,app.origin);
 await page.emulateMedia({reducedMotion:'no-preference'});
 const go=async(locator,path)=>{
  await locator.click();
  await page.waitForURL(app.origin+path,{timeout:8000});
  await page.locator('#save-status').waitFor();
 };
 const editProduct=async(price)=>{
  await page.locator('[data-product-id] .oe-inline').first().click();
  await page.locator('#editor [name="price"]').fill(price);
  await page.locator('#editor').getByRole('button',{name:'Aplicar al borrador',exact:true}).click();
  await page.locator('#save-status').filter({hasText:'Cambios sin guardar'}).waitFor();
 };
 page.setDefaultTimeout(10000);
 await authenticate(page,app);
 await go(page.locator('.menu-category-nav a[href="#salados"]'),'/editor/brunch#salados');
 const productId=await page.locator('[data-product-id]').first().getAttribute('data-product-id');
 const original=(await savedState()).data.products.find(x=>x.id===productId).price;
 await editProduct('12.34');
 assert.equal((await savedState()).data.products.find(x=>x.id===productId).price,original);
 await go(page.locator('a.nav-logo'),'/editor/inicio');
 assert.equal((await savedState()).data.products.find(x=>x.id===productId).price,1234);
 await page.locator('#save-status').filter({hasText:/pendiente de publicar/}).waitFor();
 await page.goBack();
 await page.waitForURL(app.origin+'/editor/brunch#salados');
 await page.locator('[data-product-id] .oe-inline').first().click();
 assert.equal(await page.locator('#editor [name="price"]').inputValue(),'12.34');
 await page.keyboard.press('Escape');
 await page.goForward();
 await page.waitForURL(app.origin+'/editor/inicio');
 await page.locator('#save-status').waitFor();

 // The visible links and their context-menu destinations must all point to the editor.
 const links=await page.locator('a[href]').evaluateAll(anchors=>anchors.map(a=>[a.id,a.getAttribute('href')]));
 for(const [id,href] of links)if(!['preview-link','client-link'].includes(id)){
  assert.doesNotMatch(href,/^\/(?:index\.html|brunch(?:\.html)?|carta(?:\.html)?)(?:[#?]|$)/,href);
 }
 await go(page.locator('a[href="#cartas"]:visible').last(),'/editor/inicio#cartas');
 await page.getByRole('button',{name:'Editar galería',exact:true}).click();
 await page.getByRole('checkbox',{name:'Mostrar galería'}).uncheck();
 await page.getByRole('button',{name:'Cerrar',exact:true}).click();
 await go(page.locator('a.nav-logo'),'/editor/inicio');
 assert.equal((await savedState()).data.settings.galleryEnabled,undefined);
 await page.locator('#save-status').filter({hasText:'Cambios sin guardar'}).waitFor();
 await go(page.locator('a.menu-choice[href="/editor/brunch"]'),'/editor/brunch');
 assert.equal((await savedState()).data.settings.galleryEnabled,false);
 await page.getByRole('button',{name:'Editar galería',exact:true}).click();
 await go(page.getByRole('link',{name:'Ver galería en el inicio'}),'/editor/inicio#momentos');

 await go(page.getByRole('link',{name:'Editar take away',exact:true}),'/editor/carta');
 await page.getByRole('button',{name:'Gestionar categorías',exact:true}).waitFor();
 assert.ok(await page.locator('.menu-section .oe-inline').count()>0);
 await page.setViewportSize({width:320,height:900});
 await noOverflow(page);
 await page.setViewportSize({width:1440,height:900});
 await go(page.locator('a[href="/editor/inicio#historia"]:visible').first(),'/editor/inicio#historia');
 await page.setViewportSize({width:390,height:900});
 await go(page.locator('a[href="/editor/carta#bowls"]').first(),'/editor/carta#bowls');
 await go(page.locator('a.nav-logo'),'/editor/inicio');
 const privacy=page.getByRole('link',{name:'Privacidad',exact:true});
 await privacy.click();
 await page.getByRole('dialog',{name:'Privacidad'}).waitFor();
 assert.equal(new URL(page.url()).pathname,'/editor/inicio');
 await page.keyboard.press('Escape');
 await page.locator('#editor[open]').waitFor({state:'hidden'});
 assert.equal(await privacy.evaluate(el=>document.activeElement===el),true);
 await go(page.locator('footer a[href="/editor/brunch"]'),'/editor/brunch');

 await go(page.locator('.menu-category-nav a[href="#bowls"]'),'/editor/brunch#bowls');
 await page.getByRole('button',{name:'Editar tamaños y toppings'}).click();
 const price=page.locator('#settings-form [name="size-0"]'),oldPrice=await price.inputValue();
 await price.fill('8.35');
 await page.locator('a.nav-logo').click();
 await page.locator('#notice').filter({hasText:'Aplica los cambios de tamaños'}).waitFor();
 assert.equal(new URL(page.url()).pathname,'/editor/brunch');
 assert.equal(await price.inputValue(),'8.35');
 await price.fill(oldPrice);
 await page.getByRole('button',{name:'Cerrar',exact:true}).click();
 await go(page.locator('a.categories-button'),'/editor/brunch#categorias');

 // A server error must keep the original page and its edited value intact.
 await go(page.locator('.menu-category-nav a[href="#salados"]'),'/editor/brunch#salados');
 await editProduct('13.45');
 const saveRoute='**/api/content';
 await page.route(saveRoute,route=>route.fulfill({status:409,json:{error:'Conflicto de guardado para la prueba'}}));
 await page.locator('a.nav-logo').click();
 await page.locator('#notice').filter({hasText:'Conflicto de guardado para la prueba'}).waitFor();
 assert.equal(new URL(page.url()).pathname,'/editor/brunch');
 assert.equal((await savedState()).data.products.find(x=>x.id===productId).price,1234);
 await page.locator('[data-product-id] .oe-inline').first().click();
 assert.equal(await page.locator('#editor [name="price"]').inputValue(),'13.45');
 await page.keyboard.press('Escape');
 await page.unroute(saveRoute);
 await go(page.getByRole('link',{name:'Editar take away',exact:true}),'/editor/carta');
 assert.equal((await savedState()).data.products.find(x=>x.id===productId).price,1345);
 await go(page.getByRole('link',{name:'Editar inicio',exact:true}),'/editor/inicio');
 assert.equal((await savedState()).data.products.find(x=>x.id===productId).price,1345);

 const openTab=async selector=>{
  const opened=page.waitForEvent('popup');
  await page.locator(selector).click();
  return opened;
 };
 const preview=await openTab('#preview-link');
 await preview.waitForURL(app.origin+'/preview/inicio');
 assert.equal(await preview.locator('#admin-app').count(),0);
 await preview.locator('a.menu-choice[href="/preview/carta"]').click();
 await preview.waitForURL(app.origin+'/preview/carta');
 assert.equal(await preview.locator('#admin-app').count(),0);
 await preview.locator('a.nav-logo').click();
 await preview.waitForURL(app.origin+'/preview/inicio');
 const published=await openTab('#client-link');
 await published.waitForURL(app.origin+'/');
 assert.equal(await published.locator('a.menu-choice[href="brunch.html"]').count(),1);
 assert.equal(await published.locator('a.menu-choice[href="carta.html"]').count(),1);
 await published.locator('a.menu-choice[href="brunch.html"]').click();
 await published.waitForURL(app.origin+'/brunch.html');
 assert.equal(await published.locator('a.nav-logo').getAttribute('href'),'index.html');
 await published.locator('a.nav-logo').click();
 await published.waitForURL(app.origin+'/index.html');
 assert.equal(await published.locator('#admin-app').count(),0);
 const live=await (await published.request.get(app.origin+'/catalogo.json')).json();
 assert.equal(live.products.find(x=>x.id===productId).price,original);
 assert.equal(new URL(page.url()).pathname,'/editor/inicio');
 assert.deepEqual(errors.filter(error=>!error.includes('409')),[]);
 await context.close();
 console.log('PASS Logo, anclas, Carta editable, enlaces legales, guardado entre páginas, conflicto, vista previa y navegación pública');
} finally { await browser.close(); await app.close(); }
