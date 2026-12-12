import {randomUUID} from 'node:crypto';
import {failure} from './auth.mjs';
import {encodeCatalogue,validateCatalogue,uploadedIds,storedCatalogue} from './catalogue.mjs';
import {inspectImage,mediaId} from './images.mjs';

export const backupLimit = 24 * 1024 * 1024;
const filename = 'OBAIA-copia.json';
export const attachment = name => ({'Content-Disposition':'attachment; filename="'+name+'"'});
const rows = async (db,sql) => (await db.prepare(sql).all()).results;

export async function makeBackup(db,state) {
 const estimate=await db.prepare(
  'SELECT (SELECT coalesce(sum(length(CAST(data AS BLOB))),0) FROM editor_history)+(SELECT coalesce(sum(length(CAST(data AS BLOB))),0) FROM editor_copies) AS size'
 ).first();
 if(estimate.size>backupLimit)throw failure(413,'La copia supera 24 MB. Solicita una copia del almacenamiento.');
 const [history,copies]=await Promise.all([
  rows(db,'SELECT id,kind,created,data FROM editor_history ORDER BY created DESC,seq DESC'),
  rows(db,'SELECT id,name,created,data FROM editor_copies ORDER BY created DESC')
 ]);
 const decodeRow=row=>({...row,data:JSON.parse(row.data)});
 const draft=storedCatalogue(state.draft),live=storedCatalogue(state.live);
 const previous=state.previous&&JSON.parse(state.previous);
 const snapshots=[draft,live,previous,...history.map(x=>JSON.parse(x.data)),...copies.map(x=>JSON.parse(x.data))].filter(Boolean);
 const ids=JSON.stringify([...new Set(snapshots.flatMap(uploadedIds))]);
 const stats=await db.prepare('SELECT coalesce(sum(length(base64)),0) AS size,count(*) AS count FROM editor_media WHERE id IN (SELECT value FROM json_each(?))').bind(ids).first();
 if(stats.count!==JSON.parse(ids).length)throw failure(409,'Faltan fotografías. Revisa el almacenamiento antes de exportar.');
 if(stats.size+history.reduce((size,x)=>size+Buffer.byteLength(x.data),0)+copies.reduce((size,x)=>size+Buffer.byteLength(x.data),0)>backupLimit)
  throw failure(413,'La copia supera 24 MB. Solicita una copia del almacenamiento.');
 const files=(await db.prepare('SELECT id,base64 FROM editor_media WHERE id IN (SELECT value FROM json_each(?))').bind(ids).all()).results;
 if((await db.prepare('SELECT revision FROM editor_state WHERE id=1').first()).revision!==state.revision)throw failure(409,'El borrador cambió durante la copia. Vuelve a descargarla.');
 const result=JSON.stringify({
  format:'obaia-editor-backup-v1',created:new Date().toISOString(),
  draft,live,previous,history:history.map(decodeRow),copies:copies.map(decodeRow),
  files:Object.fromEntries(files.map(x=>[x.id,x.base64]))
 });
 if(Buffer.byteLength(result)>backupLimit)throw failure(413,'La copia supera 24 MB.');
 return new Response(result,{headers:{...attachment(filename),'Content-Type':'application/json; charset=utf-8'}});
}

function title(value) {
 if(typeof value!=='string'||!value.trim()||value.trim().length>80)throw failure(400,'Escribe un nombre de entre 1 y 80 caracteres.');
 return value.trim();
}
export const copyTitle=title;

export async function readBackup({db,backup,live,old,decode}) {
 if(backup?.format!=='obaia-editor-backup-v1'||!Array.isArray(backup.history)||backup.history.length>50||
    !Array.isArray(backup.copies)||backup.copies.length>200||!backup.files||Array.isArray(backup.files)||typeof backup.files!=='object')
  throw failure(400,'El archivo no es una copia de seguridad compatible.');
 const media=new Map();
 for(const [id,base64] of Object.entries(backup.files)) {
  if(!mediaId.test(id)||typeof base64!=='string')throw failure(400,'Hay una fotografía no válida en la copia.');
  const bytes=Buffer.from(base64,'base64');
  if(bytes.toString('base64')!==base64)throw failure(400,'Hay una fotografía dañada en la copia.');
  const record=await inspectImage(bytes,decode);
  if(id!==record.id)throw failure(400,'La huella de una fotografía no coincide.');
  media.set(id,record);
 }
 const validate=async data=>{
  const checked=await validateCatalogue(db,data,live,old,'backup',media);
  if(data.carta===undefined)delete checked.carta;
  return checked;
 };
 const draft=await validateCatalogue(db,backup.draft,live,old,'restore',media);
 const published=await validate(backup.live);
 const previous=backup.previous&&await validate(backup.previous);
 const history=await Promise.all(backup.history.slice(0,49).map(async item=>{
  if(!item||typeof item.kind!=='string'||item.kind.length>100||!Number.isFinite(Date.parse(item.created)))
   throw failure(400,'Hay una revisión no válida en el historial.');
  return {id:randomUUID(),kind:item.kind,created:new Date(item.created).toISOString(),data:encodeCatalogue(await validate(item.data))};
 }));
 const copies=await Promise.all(backup.copies.map(async item=>{
  if(!item||!Number.isFinite(Date.parse(item.created)))throw failure(400,'Hay una versión guardada no válida.');
  return {name:title(item.name),created:new Date(item.created).toISOString(),data:encodeCatalogue(await validate(item.data))};
 }));
 const created=new Date().toISOString();
 copies.push({name:'Publicación de la copia',created,data:encodeCatalogue(published)});
 if(previous)copies.push({name:'Publicación anterior de la copia',created,data:encodeCatalogue(previous)});
 return {draft,history,copies,media};
}

export function assignCopyLabels(existing,copies) {
 if(existing.length+copies.length>200)throw failure(409,'Se alcanzaría el máximo de 200 versiones guardadas.');
 const labels=new Set(existing.map(x=>x.label));
 return copies.map(copy=>{
  let name=copy.name, index=2;
  while(labels.has(name.toLocaleLowerCase('es'))) {
   const suffix=' ('+index+++')';
   name=copy.name.slice(0,80-suffix.length)+suffix;
  }
  const label=name.toLocaleLowerCase('es');
  labels.add(label);
  return {...copy,id:randomUUID(),name,label};
 });
}
