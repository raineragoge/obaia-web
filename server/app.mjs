import {randomUUID} from 'node:crypto';
import {authenticator,failure} from './auth.mjs';
import {encodeCatalogue,diff,keepHome,publicCatalogue,storedCatalogue,uploadedIds,validateCatalogue} from './catalogue.mjs';
import {inspectImage,mediaPath,photoInfo,imageLimit} from './images.mjs';
import {attachment,backupLimit,copyTitle,makeBackup,readBackup} from './backup.mjs';
import {currentPhotoLimit,storedPhotoLimit,versionLimit} from './retention.mjs';

const privateHeaders={
 'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex, nofollow',
 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'same-origin',
 'X-Frame-Options':'SAMEORIGIN',
 'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
};
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const html=(text,status=200)=>new Response(text,{status,headers:{'Content-Type':'text/html; charset=utf-8'}});
const redirect=(path,status=303)=>new Response(null,{status,headers:{Location:path}});
const methodError=()=>failure(405,'Método no permitido.');
const notFound=()=>failure(404,'Página no encontrada.');
const contentUnavailable=()=>failure(503,'El editor no está disponible en este momento.');
const stale=()=>failure(409,'Otra pestaña guardó cambios. Recarga antes de continuar.');
const storageFull=()=>failure(413,'El espacio para fotos está lleno. Quita fotos o versiones que ya no uses para que se puedan limpiar.');

async function checkPhotoBudget(db, ids, pending) {
 const existing=ids.filter(id=>!pending.has(id));
 const stats=await db.prepare(`SELECT coalesce(sum(length(CAST(base64 AS BLOB))),0) AS size
  FROM editor_media WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(existing)).first();
 const incoming=ids.reduce((sum,id)=>sum+(pending.get(id)?.base64.length||0),0);
 if(stats.size+incoming>currentPhotoLimit)
  throw failure(413,'El borrador y la web publicada tienen demasiadas fotos para una copia. Reduce el tamaño o quita alguna foto.');
}

async function limitedBody(req,limit) {
 if(Number(req.headers.get('Content-Length'))>limit)throw failure(413,'El archivo supera el tamaño admitido.');
 const reader=req.body?.getReader(),chunks=[];
 let length=0;
 if(reader)for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  length+=value.byteLength;
  if(length>limit){void reader.cancel();throw failure(413,'El archivo supera el tamaño admitido.');}
  chunks.push(value);
 }
 return Buffer.concat(chunks,length);
}

async function bodyJson(req,limit=1_000_000) {
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))throw failure(415,'Se requiere JSON.');
 const bytes=await limitedBody(req,limit);
 try { return JSON.parse(bytes.toString()); }
 catch { throw failure(400,'El archivo JSON no es válido.'); }
}

async function privatePage(asset,origin,path,preview) {
 const file=path.endsWith('/brunch')?'/brunch':path.endsWith('/carta')?'/carta':'/';
 const res=await asset(new URL(file,origin));
 if(!res.ok)throw contentUnavailable();
 let source=await res.text();
 // Keep hash navigation on the current page and resolve original static resources from the site root.
 source=source.replace(/((?:src|href|poster|srcset)=["'])\.?\//gi,'$1/')
  .replace(/((?:src|href|poster)=["'])(?=(?:assets|img|politicas)\/|(?:index|brunch|carta)\.html|favicon\.ico)/gi,'$1/')
  .replace(/(url\(["']?)\.?\//gi,'$1/');
 if(preview)return html(source.replace('</body>','<script defer src="/__editor/preview-nav.js"></script></body>'));
 const chrome='<div id="admin-app"></div><dialog class="oe-dialog" id="editor" aria-labelledby="editor-title"></dialog><script defer src="/__editor/editor.js"></script>';
 source=source.replace('</head>','<link rel="stylesheet" href="/__editor/editor.css"></head>');
 source=source.replace(/<script\b[^>]*src=["'][^"']*\/assets\/(?:v2-public|carta-catalogue)\.js[^"']*["'][^>]*><\/script>/i,
  renderer=>chrome+renderer);
 return html(source);
}

const getState = async db => {
 const state=await db.prepare('SELECT * FROM editor_state WHERE id=1').first();
 if(!state)throw contentUnavailable();
 return state;
};
const snapshot=state=>({
 data:storedCatalogue(state.draft),revision:state.revision,unpublished:diff(storedCatalogue(state.live),storedCatalogue(state.draft)).length>0,canUndo:!!state.previous
});

async function changeContent({db,state,request,decode,path}) {
 const input=await bodyJson(request,path==='/api/backup'?backupLimit+1024:undefined);
 if(input?.revision!==state.revision)throw stale();
 const live=storedCatalogue(state.live),old=storedCatalogue(state.draft);
 const operation=randomUUID(),created=new Date().toISOString();
 let event='',draft=state.draft,published=state.live,previous=state.previous,pending=new Map();
 const operations=[];
 const get=async (table,id)=>db.prepare('SELECT data FROM '+table+' WHERE id=?').bind(String(id??'')).first();
 const guarded='(SELECT operation FROM editor_state WHERE id=1)=?';
 const requireVersion=record=>{if(!record)throw failure(404,'Versión no encontrada.');return JSON.parse(record.data);};
 const insertCopy=copy=>db.prepare('INSERT INTO editor_copies SELECT ?,?,?,?,? WHERE '+guarded)
  .bind(copy.id,copy.name,copy.label,copy.created,copy.data,operation);

 if(path==='/api/content'||path==='/api/import'){
  event=path==='/api/content'?'Borrador anterior':'Antes de importar';
  draft=encodeCatalogue(await validateCatalogue(db,input.data,live,old,path.endsWith('import')?'import':'save'));
 } else if(path==='/api/publish'){
  if(!diff(live,old).length)throw failure(409,'No hay cambios pendientes.');
  await validateCatalogue(db,old,live,old);
  event='Publicación anterior';previous=encodeCatalogue(live);published=encodeCatalogue(old);
 } else if(path==='/api/undo'){
  if(!previous)throw failure(409,'No existe una publicación anterior.');
  event='Antes de deshacer publicación';
  published=encodeCatalogue(keepHome(storedCatalogue(previous),live));previous=null;
 } else if(path==='/api/restore'||path==='/api/copies/restore'){
  const source=requireVersion(await get(path==='/api/restore'?'editor_history':'editor_copies',input.id));
  draft=encodeCatalogue(await validateCatalogue(db,source,live,old,'restore'));
  event='Antes de recuperar';
 } else if(path==='/api/copies'){
  const name=copyTitle(input.name),label=name.toLocaleLowerCase('es');
  const {results}=await db.prepare('SELECT label FROM editor_copies').all();
  if(results.some(copy=>copy.label===label))throw failure(409,'Ya existe una versión con ese nombre.');
  if(results.length>=versionLimit)throw failure(409,'Ya tienes siete versiones. Elimina una para guardar otra.');
  const id=randomUUID();
  operations.push(insertCopy({id,name,label,created,data:encodeCatalogue(old)}));
  operations.push(db.prepare('UPDATE editor_preferences SET default_copy=? WHERE id=1 AND default_copy IS NULL AND '+guarded).bind(id,operation));
 } else if(path==='/api/copies/default'){
  requireVersion(await get('editor_copies',input.id));
  operations.push(db.prepare('UPDATE editor_preferences SET default_copy=? WHERE id=1 AND '+guarded).bind(String(input.id),operation));
 } else if(path==='/api/copies/delete'){
  requireVersion(await get('editor_copies',input.id));
  operations.push(db.prepare('DELETE FROM editor_copies WHERE id=? AND '+guarded).bind(String(input.id),operation));
  operations.push(db.prepare(`UPDATE editor_preferences SET default_copy=(SELECT id FROM editor_copies ORDER BY created DESC,id LIMIT 1)
   WHERE id=1 AND default_copy=? AND ${guarded}`).bind(String(input.id),operation));
 } else if(path==='/api/backup'){
  const restored=await readBackup({db,backup:input.backup,source:input.source,staged:input.staged===true,live,old,decode});
  draft=encodeCatalogue(restored.draft);event='Antes de importar copia de seguridad';
  pending=restored.media;
  for(const record of pending.values()){
   operations.push(db.prepare('INSERT OR IGNORE INTO editor_media SELECT ?,?,?,? WHERE '+guarded)
    .bind(record.id,record.width,record.height,record.base64,operation));
  }
 } else throw notFound();

 const ids=[...new Set([draft,published].flatMap(encoded=>uploadedIds(storedCatalogue(encoded))))];
 if(draft!==state.draft||published!==state.live)await checkPhotoBudget(db,ids,pending);
 const required=ids.filter(id=>!pending.has(id));
 const additions=JSON.stringify([...pending.values()].map(({id,base64})=>({id,size:base64.length})));
 const update=db.prepare(`UPDATE editor_state SET draft=?,live=?,previous=?,revision=revision+1,operation=?,event=?
  WHERE id=1 AND revision=?
  AND (SELECT count(*) FROM editor_media WHERE id IN (SELECT value FROM json_each(?)))=?
  AND (json_array_length(?)=0 OR
   (SELECT coalesce(sum(length(CAST(base64 AS BLOB))),0) FROM editor_media) +
   (SELECT coalesce(sum(json_extract(value,'$.size')),0) FROM json_each(?)
    WHERE json_extract(value,'$.id') NOT IN (SELECT id FROM editor_media)) <= ?)
  RETURNING revision`)
  .bind(draft,published,previous,operation,event,state.revision,JSON.stringify(required),required.length,additions,additions,storedPhotoLimit);
 if(ids.length)operations.push(db.prepare(`DELETE FROM editor_media_idle WHERE ${guarded}
  AND id IN (SELECT value FROM json_each(?))`).bind(operation,JSON.stringify(ids)));
 const result=await db.batch([update,...operations]);
 if(result[0].results[0]?.revision!==state.revision+1){
  if((await getState(db)).revision!==state.revision)throw stale();
  if(pending.size)throw storageFull();
  throw failure(409,'Falta una fotografía. Vuelve a subirla antes de guardar.');
 }
 return json(snapshot({draft,live:published,previous,revision:state.revision+1}));
}

export async function handle(request,{db,asset,origin,ip,decode,editorFiles,loginPage}) {
 const url=new URL(request.url),path=url.pathname,method=request.method;
 const publicCataloguePath=path==='/catalogo.json';
 const page=url.searchParams.get('carta')==='1'?'carta':undefined;
 const assetMedia=mediaPath.exec(path);
 let publicResponse=false;
 try {
  if(!publicCataloguePath&&!assetMedia&&(!origin||url.origin!==origin))throw failure(403,'Origen no permitido.');
  if(publicCataloguePath&&!db)return asset(page==='carta'?new URL('/catalogo-carta.json',url):url);
  if(!db)throw contentUnavailable();
  const auth=authenticator(db,origin||url.origin,ip);
  if(publicCataloguePath){
   if(method!=='GET'&&method!=='HEAD')throw methodError();
   const state=await getState(db);
   return json(method==='GET'?publicCatalogue(storedCatalogue(state.live),page):null);
  }
  if(assetMedia&&(method==='GET'||method==='HEAD')){
   const state=await db.prepare('SELECT live FROM editor_state WHERE id=1').first();
   if(state){
    const live=storedCatalogue(state.live);
    publicResponse=[publicCatalogue(live),publicCatalogue(live,'carta')].some(menu=>uploadedIds(menu).includes(assetMedia[1]));
   }
   if(!publicResponse&&(url.origin!==origin||!await auth.session(request)))throw notFound();
   const photo=await db.prepare('SELECT base64 FROM editor_media WHERE id=?').bind(assetMedia[1]).first();
   if(!photo)throw notFound();
   return new Response(method==='HEAD'?null:Buffer.from(photo.base64,'base64'),{headers:{
    ...privateHeaders,'Content-Type':'image/webp','Cache-Control':publicResponse?'no-cache, must-revalidate':'private, no-store'
   }});
  }
  if(path==='/api/login'&&method==='POST'){
   auth.checkOrigin(request);
   const result=await auth.login(request,await bodyJson(request,4096));
   return json({csrf:result.csrf},200,{...privateHeaders,'Set-Cookie':result.cookie});
  }

  const current=await auth.session(request);
  if((path==='/admin'||path==='/admin/')&&method==='GET')
   return withPrivacy(current?redirect('/editor/brunch'):html(loginPage));
  if(!current) {
   if(path.startsWith('/editor/')||path.startsWith('/preview/'))return withPrivacy(html(loginPage,401));
   throw failure(401,'Inicia sesión para continuar.');
  }
  if(['/editor/inicio','/editor/brunch','/editor/carta','/preview/inicio','/preview/brunch','/preview/carta'].includes(path)&&method==='GET')
   return withPrivacy(await privatePage(asset,origin,path,path.startsWith('/preview/')));
  if(path.startsWith('/__editor/')&&method==='GET'){
   const name=path.slice('/__editor/'.length);
   if(!Object.hasOwn(editorFiles,name))throw notFound();
   return new Response(editorFiles[name],{headers:{...privateHeaders,'Content-Type':name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'}});
  }
  if(!path.startsWith('/api/'))throw notFound();
  if(method!=='GET')auth.checkWrite(request,current);
  if(path==='/api/logout'&&method==='POST')return json({ok:true},200,{...privateHeaders,'Set-Cookie':await auth.logout(current)});
  if(path==='/api/session'&&method==='GET')return json({csrf:current.csrf,username:current.username},200,privateHeaders);
  if(path==='/api/media'&&method==='POST'){
   const record=await inspectImage(await limitedBody(request,imageLimit),decode);
   const results=await db.batch([
    db.prepare(`INSERT OR IGNORE INTO editor_media SELECT ?,?,?,? WHERE
     (SELECT coalesce(sum(length(CAST(base64 AS BLOB))),0) FROM editor_media)+?<=?`)
     .bind(record.id,record.width,record.height,record.base64,record.base64.length,storedPhotoLimit),
    db.prepare('DELETE FROM editor_media_idle WHERE id=?').bind(record.id),
    db.prepare('SELECT id FROM editor_media WHERE id=?').bind(record.id)
   ]);
   if(!results[2].results.length)throw storageFull();
   return json(photoInfo(record),200,privateHeaders);
  }
  const state=await getState(db);
  if(method==='POST'||method==='PUT'){
   if((path==='/api/content')!==(method==='PUT'))throw methodError();
   return withPrivacy(await changeContent({db,state,request,decode,path}));
  }
  if(method!=='GET')throw methodError();
  if(path==='/api/content')return json(snapshot(state),200,privateHeaders);
  if(path==='/api/preview')return json(publicCatalogue(storedCatalogue(state.draft),page),200,privateHeaders);
  if(path==='/api/diff')return json({revision:state.revision,changes:diff(storedCatalogue(state.live),storedCatalogue(state.draft))},200,privateHeaders);
  if(path==='/api/backup')return withPrivacy(await makeBackup(db,state));
  if(path==='/api/history')return json({items:(await db.prepare('SELECT id,kind,created FROM editor_history ORDER BY created DESC,seq DESC').all()).results},200,privateHeaders);
  if(path==='/api/copies'){
   const {results:items}=await db.prepare(`SELECT id,name,created,
    id=(SELECT default_copy FROM editor_preferences WHERE id=1) AS chosen
    FROM editor_copies ORDER BY created DESC,id`).all();
   const defaultId=(items.find(item=>item.chosen)||items[0])?.id??null;
   return json({items:items.map(({id,name,created})=>({id,name,created})),defaultId,limit:versionLimit},200,privateHeaders);
  }
  if(path==='/api/export'||path==='/api/export-published')
   return json(storedCatalogue(path.endsWith('published')?state.live:state.draft),200,{...privateHeaders,...attachment('catalogo.json')});
  throw notFound();
 } catch(error) {
  if(!error.status)console.error('OBAIA request failed:',error.name);
  return json({error:error.status?error.message:'No se pudo completar la operación.'},error.status||500,privateHeaders);
 }
}

function withPrivacy(response) {
 for(const [key,value] of Object.entries(privateHeaders))response.headers.set(key,value);
 return response;
}
