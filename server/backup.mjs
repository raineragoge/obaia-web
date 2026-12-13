import {failure} from './auth.mjs';
import {validateCatalogue,uploadedIds,storedCatalogue} from './catalogue.mjs';
import {inspectImage} from './images.mjs';

export const backupLimit = 24 * 1024 * 1024;
export const attachment = name => ({'Content-Disposition':'attachment; filename="'+name+'"'});
const format = 'obaia-editor-current-v2';

export async function makeBackup(db,state) {
 const draft=storedCatalogue(state.draft), live=storedCatalogue(state.live);
 const used=[...new Set([draft,live].flatMap(uploadedIds))];
 const ids=JSON.stringify(used);
 const stats=await db.prepare(`SELECT coalesce(sum(length(CAST(base64 AS BLOB))),0) AS size,count(*) AS count
  FROM editor_media WHERE id IN (SELECT value FROM json_each(?))`).bind(ids).first();
 if(stats.count!==used.length)throw failure(409,'Faltan fotografías. Vuelve a subir las que aparecen sin imagen.');
 const backup={format,created:new Date().toISOString(),draft,live,files:{}};
 if(stats.size+Buffer.byteLength(JSON.stringify(backup))+used.length*40>backupLimit)
  throw failure(413,'La carta y el borrador superan el tamaño de la copia.');
 const {results}=await db.prepare('SELECT id,base64 FROM editor_media WHERE id IN (SELECT value FROM json_each(?))').bind(ids).all();
 if(results.length!==used.length||(await db.prepare('SELECT revision FROM editor_state WHERE id=1').first()).revision!==state.revision)
  throw failure(409,'El contenido cambió durante la copia. Vuelve a descargarla.');
 backup.files=Object.fromEntries(results.map(photo=>[photo.id,photo.base64]));
 const result=JSON.stringify(backup);
 if(Buffer.byteLength(result)>backupLimit)throw failure(413,'La carta y el borrador superan el tamaño de la copia.');
 return new Response(result,{headers:{...attachment('OBAIA-copia.json'),'Content-Type':'application/json; charset=utf-8'}});
}

export function copyTitle(value) {
 if(typeof value!=='string'||!value.trim()||value.trim().length>80)throw failure(400,'Escribe un nombre de entre 1 y 80 caracteres.');
 return value.trim();
}

function chooseSnapshot(backup,source) {
 if(source==='draft'||source==='live')return backup[source];
 const entry=/^(copies|history):(\d+)$/.exec(source);
 if(backup.format==='obaia-editor-backup-v1'){
  if(source==='previous')return backup.previous;
  if(entry&&Array.isArray(backup[entry[1]]))return backup[entry[1]][Number(entry[2])]?.data;
 }
 return null;
}

export async function readBackup({db,backup,source,staged,live,old,decode}) {
 const incompatible=()=>failure(400,'El archivo no es una copia de seguridad compatible.');
 if(![format,'obaia-editor-backup-v1'].includes(backup?.format)||
    !backup.files||Array.isArray(backup.files)||typeof backup.files!=='object')throw incompatible();
 const snapshot=chooseSnapshot(backup,source??'draft');
 if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw incompatible();
 let used;
 try {
  // An old copy can omit Take Away. Its draft is preserved in that case.
  used=[...new Set(uploadedIds(storedCatalogue(JSON.stringify(snapshot))))];
 } catch {throw incompatible();}
 const media=new Map();
 // The editor verifies each upload in its own request before applying a large copy.
 // Validation below still requires every referenced photo to exist.
 for(const id of staged ? [] : used) {
  const base64=backup.files[id];
  if(typeof base64!=='string')throw failure(400,'Falta una fotografía en la copia de seguridad.');
  const bytes=Buffer.from(base64,'base64');
  if(bytes.toString('base64')!==base64)throw failure(400,'Hay una fotografía dañada en la copia.');
  const record=await inspectImage(bytes,decode);
  if(id!==record.id)throw failure(400,'La huella de una fotografía no coincide.');
  media.set(id,record);
 }
 const draft=await validateCatalogue(db,snapshot,live,old,'restore',media);
 return {draft,media};
}
