import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fixture,client} from './fixture.mjs';
import {start} from '../server/node.mjs';

async function json(response,status=200) {
 const result=await response.json();
 assert.equal(response.status,status,JSON.stringify(result).slice(0,200));
 return result;
}
const publicMenu=(app,carta=false)=>fetch(app.origin+'/catalogo.json'+(carta?'?carta=1':'')).then(response=>json(response));

test('Carta independiente, publicación de tres páginas, fotos, copias, recuperación y reinicio',async t=>{
 let app=await fixture();const target=await fixture();
 t.after(()=>Promise.all([app.close(),target.close()]));
 let api=await client(app);
 const original=await json(await api('/api/content'));
 const data=structuredClone(original.data);
 for(const menu of [data.carta,await publicMenu(app,true),await json(await api('/api/preview?carta=1'))]){
  assert.deepEqual(menu.categories.map(item=>item.id),['bowls','zumos','super-zumos','smoothies','batidos']);
  assert.equal(menu.products.length,19);
  assert.equal(menu.extras.length,5);
  assert.ok(menu.extras.every(extra=>extra.categories.every(id=>menu.categories.some(category=>category.id===id))));
 }
 for(const brunchMenu of [data,await publicMenu(app)]){
  assert.deepEqual(brunchMenu.categories.map(item=>item.id),['bowls','salados','dulces','bebidas','zumos','smoothies']);
  for(const name of ['Pan con tomate','Yogur griego','Espresso'])
   assert.ok(brunchMenu.products.some(item=>item.name.es===name));
 }
 const carta=data.carta.products.find(item=>item.name.es==='Tropical');
 const brunch=data.products.find(item=>item.name.es==='Tropical');
 assert.ok(carta&&brunch);
 const invalid=structuredClone(data);
 invalid.carta.products[0].category='no-existe';
 await json(await api('/api/content','PUT',{revision:original.revision,data:invalid}),400);
 const deleted=data.carta.extras.pop();
 carta.price=831;carta.name.es='Tropical de Carta';
 const originalBrunch=structuredClone(brunch);
 data.gallery[0].caption.es='Galería actualizada';
 const source=await readFile(new URL('../assets/productos/acai-mango.webp',import.meta.url));
 const photo=await json(await api('/api/media','POST',source,{'Content-Type':'application/octet-stream'}));
 data.carta.media.push({...photo,alt:{es:'Tropical'}});
 carta.image=photo.id;
 const saved=await json(await api('/api/content','PUT',{revision:original.revision,data}));
 assert.deepEqual(saved.data.products.find(item=>item.id===brunch.id),originalBrunch);
 assert.equal(saved.data.carta.extras.some(item=>item.id===deleted.id),false);
 assert.equal((await publicMenu(app,true)).products.find(item=>item.id===carta.id).price,original.data.carta.products.find(item=>item.id===carta.id).price);
 assert.equal((await fetch(app.origin+photo.url)).status,404);
 assert.equal((await fetch(app.origin+'/api/preview?carta=1')).status,401);
 const preview=await json(await api('/api/preview?carta=1'));
 assert.equal(preview.products.find(item=>item.id===carta.id).price,831);
 brunch.price=811;
 const updated=await json(await api('/api/content','PUT',{revision:saved.revision,data}));
 const diff=await json(await api('/api/diff'));
 assert.deepEqual([...new Set(diff.changes.map(change=>change.page))].sort(),['brunch','carta','inicio']);
 const named=await json(await api('/api/copies','POST',{revision:updated.revision,name:'Cartas de invierno'}));
 const backup=await json(await api('/api/backup'));
 assert.ok(backup.files[photo.id]);
 assert.equal(backup.format,'obaia-editor-current-v2');
 assert.equal(backup.draft.carta.products.find(item=>item.id===carta.id).price,831);
 assert.equal(backup.history,undefined);
 assert.equal(backup.copies,undefined);
 const restoreApi=await client(target);
 const targetState=await json(await restoreApi('/api/content'));
 const restored=await json(await restoreApi('/api/backup','POST',{revision:targetState.revision,backup}));
 assert.equal(restored.data.carta.products.find(item=>item.id===carta.id).price,831);
 assert.equal((await restoreApi(photo.url)).status,200);
 assert.equal((await fetch(target.origin+photo.url)).status,404);

 await app.close();app={...app,...await start(app.database)};api=await client(app);
 const persisted=await json(await api('/api/content'));
 assert.equal(persisted.revision,named.revision);
 assert.equal(persisted.data.carta.products.find(item=>item.id===carta.id).price,831);
 const published=await json(await api('/api/publish','POST',{revision:persisted.revision}));
 const liveBrunch=await publicMenu(app);
 assert.equal(liveBrunch.carta,undefined);
 assert.equal(liveBrunch.products.find(item=>item.id===brunch.id).price,811);
 assert.equal((await publicMenu(app,true)).products.find(item=>item.id===carta.id).price,831);
 assert.equal((await fetch(app.origin+photo.url)).status,200);
 const reverted=await json(await api('/api/undo','POST',{revision:published.revision}));
 assert.deepEqual((await publicMenu(app)).products.find(item=>item.id===brunch.id),originalBrunch);
 assert.equal((await fetch(app.origin+photo.url)).status,404);

 // A legacy catalogue import omits Carta and retains the independent draft.
 const {carta:legacyMissing,...legacy}=original.data;
 const imported=await json(await api('/api/import','POST',{revision:reverted.revision,data:legacy}));
 assert.equal(imported.data.carta.products.find(item=>item.id===carta.id).price,831);
 const copies=(await json(await api('/api/copies'))).items;
 const recovered=await json(await api('/api/copies/restore','POST',{revision:imported.revision,id:copies[0].id}));
 assert.equal(recovered.data.products.find(item=>item.id===brunch.id).price,811);
 assert.equal(recovered.data.carta.products.find(item=>item.id===carta.id).price,831);
});
