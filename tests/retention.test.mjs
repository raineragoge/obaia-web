import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {asD1,openDatabase} from '../server/sqlite.mjs';
import {graceSeconds,sweepPhotos} from '../server/retention.mjs';
import {fixture,client} from './fixture.mjs';

async function json(response,status=200) {
 const data=await response.json();
 assert.equal(response.status,status,JSON.stringify(data).slice(0,200));
 return data;
}

test('La limpieza protege todas las referencias y solo retira fotos tras el período de gracia',async t=>{
 const app=await fixture();
 t.after(app.close);
 const api=await client(app);
 const photo=async name=>json(await api('/api/media','POST',
  await readFile(new URL('../assets/productos/'+name+'.webp',import.meta.url)),
  {'Content-Type':'application/octet-stream'}));
 const [used,historic,orphan,previous,named]=await Promise.all(
  ['acai-mango','acai-berries','good-vibes','fresh-pink','choco-loko'].map(photo));
 const base=await json(await api('/api/content'));
 const withPhoto=(data,img)=>{
  const copy=structuredClone(data);
  copy.carta.media.push({...img,alt:{es:'Prueba'}});
  copy.carta.products[0].image=img.id;
  return copy;
 };
 const data=withPhoto(base.data,used);
 data.media.push({...orphan,alt:{es:'Registro sin uso'}});
 const saved=await json(await api('/api/content','PUT',{revision:base.revision,data}));
 assert.ok(!saved.data.media.some(entry=>entry.id===orphan.id));
 const sql=openDatabase(app.database),db=asD1(sql);
 t.after(()=>sql.close());
 const past=JSON.stringify(withPhoto(base.data,historic));
 const version=JSON.stringify(withPhoto(base.data,named));
 sql.prepare('INSERT INTO editor_history(id,kind,created,data) VALUES(?,?,?,?)').run('history','Borrador','2026-01-01',past);
 sql.prepare('INSERT INTO editor_copies VALUES(?,?,?,?,?)').run('version','Verano','verano','2026-01-01',version);
 sql.prepare('UPDATE editor_state SET event=?, live=?, previous=? WHERE id=1')
  .run('',JSON.stringify(data),JSON.stringify(withPhoto(base.data,previous)));

 const backup=await json(await api('/api/backup'));
 assert.deepEqual(Object.keys(backup.files),[used.id]);
 const start=1_800_000_000;
 assert.equal(await sweepPhotos(db,start),0);
 assert.equal(await sweepPhotos(db,start+graceSeconds-1),0);
 assert.equal(await sweepPhotos(db,start+graceSeconds),1);
 for(const item of [used,historic,named,previous])assert.equal((await api(item.url)).status,200);
 assert.equal((await api(orphan.url)).status,404);
 sql.exec("DELETE FROM editor_history WHERE id='history'; DELETE FROM editor_copies WHERE id='version'");
 assert.equal(await sweepPhotos(db,start+graceSeconds+1),0);
 assert.equal(await sweepPhotos(db,start+graceSeconds*2+1),2);
 assert.equal((await api(previous.url)).status,200);
 assert.equal((await fetch(app.origin+used.url)).status,200);
});

test('Siete cartas, selección predeterminada estable y restauración sin ocupar una plaza',async t=>{
 const app=await fixture();
 t.after(app.close);
 const api=await client(app);
 let state=await json(await api('/api/content'));
 for(let index=1;index<=7;index++)
  state=await json(await api('/api/copies','POST',{revision:state.revision,name:'Carta '+index}));
 const listed=await json(await api('/api/copies'));
 const first=listed.items.find(copy=>copy.name==='Carta 1');
 const last=listed.items.find(copy=>copy.name==='Carta 7');
 assert.equal(listed.defaultId,first.id);
 assert.equal(listed.limit,7);
 assert.equal(listed.items.length,7);
 assert.equal((await api('/api/copies','POST',{revision:state.revision,name:'Carta 8'})).status,409);
 state=await json(await api('/api/copies/default','POST',{revision:state.revision,id:last.id}));
 assert.equal((await json(await api('/api/copies'))).defaultId,last.id);
 const backup=await json(await api('/api/backup'));
 state=await json(await api('/api/backup','POST',{revision:state.revision,backup,source:'live'}));
 assert.equal((await json(await api('/api/copies'))).items.length,7);
 await json(await api('/api/copies/delete','POST',{revision:state.revision,id:last.id}));
 const remaining=await json(await api('/api/copies'));
 assert.equal(remaining.items.length,6);
 assert.ok(remaining.items.some(copy=>copy.id===remaining.defaultId));
});
