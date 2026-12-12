import assert from 'node:assert/strict';
import {fixture} from './fixture.mjs';
import {openBrowser,environment,noOverflow,screenshot,authenticate} from './browser-common.mjs';

const app=await fixture(),browser=await openBrowser();
try {
 for(const width of [320,390,768,1024,1440]) {
  const {context,page,errors}=await environment(browser,width,app.origin);
  await page.goto(app.origin+'/');
  await page.locator('#momentos h2').waitFor();
  assert.ok(await page.locator('#v2-home-additions + #v2-home-gallery').count());
  await noOverflow(page);
  assert.equal(await page.locator('#admin-app').count(),0);
  if(width===390) {
   const trigger=page.locator('.v2-gallery-photo').first();
   await trigger.click();
   const viewer=page.locator('.v2-dialog[open]');
   await viewer.waitFor();
   await page.keyboard.press('Escape');
   await viewer.waitFor({state:'hidden'});
   assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
   await page.goto(app.origin+'/brunch');
   await page.locator('.v2-language-toggle').click();
   await page.getByRole('option',{name:'English'}).click();
   await page.getByRole('heading',{name:'Order at the counter'}).waitFor();
   await page.locator('.v2-language-toggle').click();
   await page.getByRole('option',{name:'Euskara'}).click();
   await page.getByRole('heading',{name:'Eskatu barran'}).waitFor();
   await page.locator('.v2-language-toggle').click();
   await page.getByRole('option',{name:'Français'}).click();
   await page.getByRole('heading',{name:'Commande au comptoir'}).waitFor();
   await page.locator('.v2-language-toggle').click();
   await page.getByRole('option',{name:'Español'}).click();
   await page.getByRole('heading',{name:'Pedido en barra'}).waitFor();
  }
  await page.goto(app.origin+'/carta');
  await page.locator('.menu-section').first().waitFor();
  assert.equal(await page.locator('#admin-app').count(),0);
  await noOverflow(page);
  await authenticate(page,app);
  await page.getByRole('button',{name:'Gestionar categorías'}).waitFor();
  await noOverflow(page);
  const actions=await page.locator('.oe-work-actions > *').allTextContents();
  assert.deepEqual(actions,['Editar inicio','Editar take away','Guardar borrador','Ajustes','Publicar']);
  const popup=page.waitForEvent('popup');
  await page.getByText('Vista previa: ver como cliente',{exact:false}).click();
  const preview=await popup;
  await preview.waitForURL('**/preview/brunch');
  await preview.locator('.menu-category-nav').waitFor();
  assert.equal(await preview.locator('#admin-app').count(),0);
  await preview.locator('a[href="/preview/inicio"]').first().evaluate(anchor=>anchor.click());
  await preview.waitForURL('**/preview/inicio');
  await preview.locator('#momentos').waitFor();
  await page.getByRole('link',{name:'Editar inicio'}).click();
  await page.getByRole('button',{name:'Editar galería'}).waitFor();
  await noOverflow(page);
  assert.deepEqual(errors,[]);
  await screenshot(page,'editor-inicio-'+width);
  console.log('PASS Inicio, Carta, Brunch, barra y navegación de vista previa a '+width+' px');
  await context.close();
 }
} finally { await browser.close(); await app.close(); }
