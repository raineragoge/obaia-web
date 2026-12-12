import assert from 'node:assert/strict';
import {fixture,client} from './fixture.mjs';
import {openBrowser,environment,authenticate,noOverflow,screenshot} from './browser-common.mjs';

const app=await fixture(),browser=await openBrowser(),api=await client(app);
const savedState=async()=>await (await api('/api/content')).json();
async function checkCarta(page){
 const ids=['bowls','zumos','super-zumos','smoothies','batidos'];
 const links=page.locator('.menu-category-nav .category-scroll a');
 assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(node=>node.hash)),ids.map(id=>'#'+id));
 assert.deepEqual(await links.allTextContents(),['Açaís','Zumos','Super zumos','Smoothies','Batidos']);
 assert.deepEqual(await page.locator('.complete-menu .menu-section').evaluateAll(nodes=>nodes.map(node=>node.id)),ids);
 assert.equal(await page.locator('.complete-menu .product-item').count(),19);
 assert.doesNotMatch(await page.locator('.complete-menu').textContent(),/Tostadas|Yogur|Cafés? y más|Espresso/i);
}
try {
 const fallback=await browser.newPage({javaScriptEnabled:false});
 await fallback.goto(app.origin+'/carta');
 await checkCarta(fallback);
 await fallback.close();
 for(const width of [320,390,768,1024,1440]){
  const {page,context,errors}=await environment(browser,width,app.origin);
  if(width===320){
   await page.goto(app.origin+'/carta');
   await page.locator('#bowls [data-carta-group]').first().waitFor();
   await checkCarta(page);
  }
  await authenticate(page,app);
  await page.locator('a.nav-logo').click();
  await page.waitForURL('**/editor/inicio');
  await page.locator('a.menu-choice[href="/editor/carta"]').click();
  await page.waitForURL('**/editor/carta');
  await page.getByRole('button',{name:'Gestionar categorías',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Gestionar categorías',exact:true}).count(),1);
  await checkCarta(page);
  await noOverflow(page);
  if(width===320){
   const rows=page.locator('#bowls [data-oe-collection="extras"]');
   const ids=()=>rows.evaluateAll(items=>items.map(item=>item.dataset.oeId));
   const initial=await ids();assert.equal(initial.length,2);
   assert.ok(await rows.first().getByRole('button',{name:'Subir',exact:true}).isDisabled());
   assert.ok(await rows.last().getByRole('button',{name:'Bajar',exact:true}).isDisabled());
   await rows.last().getByRole('button',{name:'Subir',exact:true}).click();
   assert.deepEqual(await ids(),initial.slice().reverse());
   await page.getByRole('button',{name:'Guardar borrador',exact:true}).click();
   await page.locator('#save-status').filter({hasText:'pendiente de publicar'}).waitFor();
   await page.reload();await rows.first().getByRole('button',{name:'Bajar',exact:true}).waitFor();
   assert.deepEqual(await ids(),initial.slice().reverse());
   await rows.first().getByRole('button',{name:'Editar',exact:true}).click();
   assert.equal(await page.locator('#entity-form [name=order]').count(),0);
   await page.keyboard.press('Escape');
   await rows.first().getByRole('button',{name:'Bajar',exact:true}).click();
   assert.deepEqual(await ids(),initial);
   const products=page.locator('#bowls [data-product-id]');
   const id=await products.first().getAttribute('data-product-id');
   await products.first().getByRole('button',{name:'Bajar',exact:true}).click();
   assert.equal(await products.nth(1).getAttribute('data-product-id'),id);
   await products.nth(1).getByRole('button',{name:'Subir',exact:true}).click();
   assert.equal(await products.first().getAttribute('data-product-id'),id);
   await page.getByRole('button',{name:'Guardar borrador',exact:true}).click();
   await page.locator('#save-status').filter({hasText:'iguales'}).waitFor();
  }
  const existing=page.locator('#bowls .product-item').first();
  const buy=existing.getByRole('button',{name:/Ver foto de/});
  await buy.click();
  const viewer=page.locator('#product-photo-dialog');
  await viewer.waitFor();
  await viewer.locator('[data-photo-image]').evaluate(img=>img.decode());
  await page.keyboard.press('Escape');
  await viewer.waitFor({state:'hidden'});
  await screenshot(page,'editor-carta-'+width);
  if(width===390) {
   const before=await savedState(),name='Bowl de prueba';
   await page.getByRole('button',{name:'Gestionar categorías'}).click();
   await page.locator('[data-category-detail="bowls"] summary').click();
   await page.locator('[data-category-detail="bowls"]').getByRole('button',{name:'Añadir subcategoría'}).click();
   const form=page.locator('#entity-form');
   const apply=()=>page.locator('#editor').getByRole('button',{name:'Aplicar al borrador',exact:true}).click();
   await form.locator('[name="name.es"]').fill('Dulces de prueba');
   await apply();
   await page.getByRole('button',{name:'Cerrar',exact:true}).click();
   const group=page.locator('[data-oe-group]').filter({hasText:'Dulces de prueba'});
   await group.getByRole('button',{name:'Añadir producto',exact:false}).click();
   await form.locator('[name="name.es"]').fill(name);
   await form.locator('[name="price"]').fill('8.75');
   await form.locator('[name="description.es"]').fill('A'.repeat(350));
   const photo=async(width,height)=>{
    const bytes=await page.evaluate(([width,height])=>{
     const canvas=document.createElement('canvas');
     canvas.width=width;canvas.height=height;
     const ctx=canvas.getContext('2d');ctx.fillStyle='#ab532c';ctx.fillRect(0,0,width,height);
     return canvas.toDataURL('image/png').split(',')[1];
    },[width,height]);
    const response=page.waitForResponse(response=>response.url().endsWith('/api/media'));
    await form.locator('input[type=file]').setInputFiles({name:'bowl.png',mimeType:'image/png',buffer:Buffer.from(bytes,'base64')});
    const result=await response;assert.equal(result.status(),200);
    const saved=await result.json();assert.equal(saved.width,width);assert.equal(saved.height,height);
    await form.locator('#editor-image').waitFor();
    return saved;
   };
   const tall=await photo(400,630);
   await apply();
   await noOverflow(page);
   const item=group.locator('.product-item').filter({hasText:name});
   await item.getByRole('button',{name:'Editar',exact:true}).click();
   await form.locator('[name="price"]').fill('8.95');
   const wide=await photo(650,400);
   await apply();
   await page.waitForFunction(()=>document.activeElement?.dataset.oeControl==='product');
   await group.getByRole('button',{name:'Añadir suplemento',exact:false}).click();
   await form.locator('[name="name.es"]').fill('Crema de prueba');
   await form.locator('[name="price"]').fill('1.10');
   await apply();
   const extra=group.locator('[data-oe-collection="extras"]').filter({hasText:'Crema de prueba'});
   await extra.getByRole('button',{name:'Editar',exact:true}).click();
   await form.locator('[name="price"]').fill('1.15');
   await apply();
   await page.getByRole('button',{name:'Editar tamaños y toppings'}).click();
   await page.locator('#settings-form [name="size-0"]').fill('8.50');
   await page.locator('#settings-form').getByRole('button',{name:'Aplicar al borrador'}).click();
   await page.getByRole('button',{name:'Cerrar',exact:true}).click();
   await page.getByRole('link',{name:'Editar Brunch',exact:true}).click();
   await page.waitForURL('**/editor/brunch');
   const saved=await savedState();
   assert.deepEqual(saved.data.products,before.data.products);
   assert.equal(saved.data.acai.sizes[0].price,before.data.acai.sizes[0].price);
   assert.equal(saved.data.carta.acai.sizes[0].price,850);
   assert.equal(saved.data.carta.products.find(item=>item.name.es===name).price,895);
   assert.equal(saved.data.carta.extras.find(item=>item.name.es==='Crema de prueba').price,115);
   assert.equal((await fetch(app.origin+tall.url)).status,404);
   assert.equal((await fetch(app.origin+wide.url)).status,404);
   await page.goBack();
   await page.waitForURL('**/editor/carta**');
   await page.getByText(name,{exact:true}).waitFor();
   await page.getByRole('button',{name:'Publicar',exact:true}).click();
   await page.locator('#editor h3').getByText('Carta de Açaí',{exact:true}).waitFor();
   assert.equal(await page.locator('#editor h3').getByText('Brunch',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Confirmar publicación'}).click();
   await page.locator('#notice').filter({hasText:'Cambios publicados.'}).waitFor();
   assert.equal((await fetch(app.origin+wide.url)).status,200);
   const publicPage=await context.newPage();
   await publicPage.goto(app.origin+'/carta');
   await publicPage.getByText(name,{exact:true}).waitFor();
   assert.equal(await publicPage.locator('#admin-app').count(),0);
   await publicPage.close();
   for(const entry of [extra,item]){
    await entry.getByRole('button',{name:'Editar',exact:true}).click();
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#editor').getByRole('button',{name:'Eliminar',exact:true}).click();
    await entry.waitFor({state:'detached'});
   }
   await page.getByRole('button',{name:'Guardar borrador',exact:true}).click();
   await page.locator('#notice').filter({hasText:'Borrador guardado.'}).waitFor();
   const after=await savedState();
   assert.ok(!after.data.carta.products.some(item=>item.name.es===name));
   assert.ok(!after.data.carta.extras.some(item=>item.name.es==='Crema de prueba'));
   assert.ok((await (await fetch(app.origin+'/catalogo.json?carta=1')).json()).products.some(item=>item.name.es===name));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS Carta editable, navegación, visor y ancho '+width+' px');
  await context.close();
 }
} finally {await browser.close();await app.close();}
