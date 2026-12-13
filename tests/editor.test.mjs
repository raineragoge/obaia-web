import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {fixture,client} from './fixture.mjs';
import {authenticator} from '../server/auth.mjs';
import {asD1,openDatabase} from '../server/sqlite.mjs';
import {start} from '../server/node.mjs';

const saved=async response=>{
 const data=await response.json();
 assert.equal(response.status,200,JSON.stringify(data).slice(0,200));
 return data;
};

test('Acceso anónimo, origen, CSRF, salida y caducidad',async t=>{
 const app=await fixture();t.after(app.close);
 for(const route of ['/api/content','/api/preview','/api/backup','/preview/inicio','/preview/carta','/editor/brunch','/editor/carta','/__editor/editor.js'])
  assert.equal((await fetch(app.origin+route)).status,401,route);
 for(const route of ['/editor/model.cjs','/server/auth.mjs','/.local/access.txt','/media/upload-aaaaaaaaaaaaaaaaaaaaaaaa.webp'])
  assert.ok([401,404].includes((await fetch(app.origin+route)).status),route);
 const publicPage=await (await fetch(app.origin+'/?editar=1&preview=1')).text();
 assert.doesNotMatch(publicPage,/__editor|admin-app/);
 const source=openDatabase(app.database);
 try {
  const origin='https://editor.obaia.example';
  const secured=await authenticator(asD1(source),origin,'fixture').login(
   new Request(origin+'/api/login',{headers:{Origin:origin}}),{username:app.username,password:app.password});
  assert.match(secured.cookie,/HttpOnly; SameSite=Strict; Path=\/; Max-Age=28800; Secure$/);
 } finally {source.close();}
 const auth=await client(app);
 assert.equal((await auth('/api/content','PUT',{}, {Origin:'https://example.com'})).status,403);
 assert.equal((await auth('/api/logout','POST',{}, {'X-CSRF-Token':'invalid'})).status,403);
 assert.equal((await auth('/api/logout','POST')).status,200);
 assert.equal((await auth('/api/session')).status,401);
 const expired=await client(app),db=openDatabase(app.database);
 db.exec('UPDATE sessions SET expires=0');db.close();
 assert.equal((await expired('/api/session')).status,401);
 const post=()=>fetch(app.origin+'/api/login',{method:'POST',
  headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({username:'propietaria',password:'incorrecta'})});
 for(let i=0;i<8;i++)assert.equal((await post()).status,401);
 assert.equal((await post()).status,429);
});

test('Persistencia, revisión concurrente, límites, publicación y reversión',async t=>{
 const app=await fixture();let active=app;t.after(()=>active.close());
 let auth=await client(app);
 let state=await saved(await auth('/api/content'));
 const original=state.data.products[0].price;
 const product=state.data.products[0],id=product.id;
 product.price=19000; product.name.es='Producto actualizado';
 const request=(state,extra={})=>({data:state.data,revision:state.revision,...extra});
 const fixed=structuredClone(state.data);fixed.settings.galleryTitle.es='Cambio prohibido';
 assert.equal((await auth('/api/content','PUT',request(state,{data:fixed}))).status,400);
 const long=structuredClone(state.data);long.products[0].name.es='a'.repeat(91);
 assert.equal((await auth('/api/content','PUT',request(state,{data:long}))).status,400);
 const responses=await Promise.all([auth('/api/content','PUT',request(state)),auth('/api/content','PUT',request(state))]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
 state=await saved(await auth('/api/content'));
 assert.equal(state.data.products[0].name.en,'');
 const current=async (host=active)=>await (await fetch(host.origin+'/catalogo.json')).json();
 assert.equal((await current()).products.find(p=>p.id===id).price,original);
 assert.equal((await saved(await auth('/api/preview'))).products.find(p=>p.id===id).price,19000);
 await app.close();active={...app,...await start(app.database)};auth=await client(active);
 assert.equal((await saved(await auth('/api/content'))).revision,state.revision);
 const diff=await saved(await auth('/api/diff'));
 assert.ok(diff.changes.some(x=>x.key==='products / '+id&&x.after.price===19000));
 state=await saved(await auth('/api/publish','POST',{revision:state.revision}));
 assert.equal((await current()).products.find(p=>p.id===id).price,19000);
 await saved(await auth('/api/undo','POST',{revision:state.revision}));
 assert.equal((await current()).products.find(p=>p.id===id).price,original);
});

test('Fotografías, versiones con nombre y restauración en almacenamiento independiente',async t=>{
 const [app,restored]=await Promise.all([fixture(),fixture()]);
 t.after(()=>Promise.all([app.close(),restored.close()]));
 const [auth,target]=await Promise.all([client(app),client(restored)]);
 const state=await saved(await auth('/api/content'));
 const {url}=state.data.media.find(m=>m.url.endsWith('.webp')&&m.width<=1600&&m.height<=1600);
 const photoBytes=await readFile(new URL('..'+url,import.meta.url));
 const photo=await saved(await auth('/api/media','POST',photoBytes,{'Content-Type':'application/octet-stream'}));
 assert.ok(photo.width>1&&photo.height>1);
 assert.equal((await auth('/api/media','POST',photoBytes.subarray(0,30),{'Content-Type':'application/octet-stream'})).status,400);
 assert.equal((await fetch(app.origin+photo.url)).status,404);
 assert.equal((await auth(photo.url)).status,200);
 state.data.media.push({...photo,alt:{es:'Fotografía'}});
 state.data.gallery.push({id:'foto-de-prueba',caption:{es:'Fotografía'},image:photo.id,featured:true,available:true,order:999});
 const edited=await saved(await auth('/api/content','PUT',{data:state.data,revision:state.revision}));
 const winter=await saved(await auth('/api/copies','POST',{revision:edited.revision,name:'Invierno'}));
 const summer=await saved(await auth('/api/copies','POST',{revision:winter.revision,name:'Verano'}));
 assert.equal((await fetch(app.origin+photo.url)).status,404);
 const [backup,targetState]=await Promise.all([saved(await auth('/api/backup')),saved(await target('/api/content'))]);
 const broken=structuredClone(backup);
 broken.files[photo.id]='eA==';
 assert.equal((await target('/api/backup','POST',{revision:targetState.revision,backup:broken})).status,400);
 backup.draft.settings.galleryTitle.es='Texto institucional de otra copia';
 const imported=await saved(await target('/api/backup','POST',{revision:targetState.revision,backup}));
 assert.equal(imported.data.settings.galleryTitle.es,targetState.data.settings.galleryTitle.es);
 assert.ok(imported.data.gallery.some(x=>x.image===photo.id));
 const copies=(await saved(await target('/api/copies'))).items;
 assert.deepEqual(copies,[]);
 const legacy={...backup,format:'obaia-editor-backup-v1',copies:[{name:'Invierno',data:backup.draft}]};
 const fromLegacy=await saved(await target('/api/backup','POST',{revision:imported.revision,backup:legacy,source:'copies:0'}));
 assert.ok(fromLegacy.data.gallery.some(x=>x.image===photo.id));
 assert.equal((await target(photo.url)).status,200);
 assert.equal((await fetch(restored.origin+photo.url)).status,404);
 const live=await (await fetch(restored.origin+'/catalogo.json')).json();
 assert.ok(!live.gallery.some(x=>x.id==='foto-de-prueba'));
 const publish=await saved(await auth('/api/publish','POST',{revision:summer.revision}));
 assert.equal((await fetch(app.origin+photo.url)).status,200);
 const reverted=await saved(await auth('/api/undo','POST',{revision:publish.revision}));
 assert.equal((await fetch(app.origin+photo.url)).status,404);
 const listed=(await saved(await auth('/api/copies'))).items;
 await saved(await auth('/api/copies/restore','POST',{revision:reverted.revision,id:listed.find(x=>x.name==='Invierno').id}));
 assert.ok((await saved(await auth('/api/content'))).data.gallery.some(x=>x.image===photo.id));
});
