import {randomUUID} from 'node:crypto';
import {authenticator,failure} from './auth.mjs';
import {encodeCatalogue,diff,keepHome,publicCatalogue,storedCatalogue,uploadedIds,validateCatalogue} from './catalogue.mjs';
import {inspectImage,mediaPath,photoInfo,imageLimit} from './images.mjs';
import {assignCopyLabels,attachment,backupLimit,copyTitle,makeBackup,readBackup} from './backup.mjs';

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
 let event='',draft=state.draft,published=state.live,previous=state.previous;
 const operations=[];
 const get=async (table,id)=>db.prepare('SELECT data FROM '+table+' WHERE id=?').bind(String(id??'')).first();
 const guarded='(SELECT operation FROM editor_state WHERE id=1)=?';
 const requireVersion=record=>{if(!record)throw failure(404,'Versión no encontrada.');return JSON.parse(record.data);};
 const copyList=async()=>(await db.prepare('SELECT label FROM editor_copies').all()).results;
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
  published=encodeCatalogue(keepHome(JSON.parse(previous),live));previous=null;
 } else if(path==='/api/restore'||path==='/api/copies/restore'){
  const source=requireVersion(await get(path==='/api/restore'?'editor_history':'editor_copies',input.id));
  draft=encodeCatalogue(await validateCatalogue(db,source,live,old,'restore'));
  event='Antes de recuperar';
 } else if(path==='/api/copies'){
  const name=copyTitle(input.name),existing=await copyList();
  if(existing.some(copy=>copy.label===name.toLocaleLowerCase('es')))throw failure(409,'Ya existe una versión con ese nombre.');
  const [copy]=assignCopyLabels(existing,[{name,created,data:encodeCatalogue(old)}]);
  operations.push(insertCopy(copy));
 } else if(path==='/api/copies/delete'){
  requireVersion(await get('editor_copies',input.id));
  operations.push(db.prepare('DELETE FROM editor_copies WHERE id=? AND '+guarded).bind(String(input.id),operation));
 } else if(path==='/api/backup'){
  const restored=await readBackup({db,backup:input.backup,live,old,decode});
  draft=encodeCatalogue(restored.draft);event='Antes de importar copia de seguridad';
  for(const entry of assignCopyLabels(await copyList(),restored.copies))operations.push(insertCopy(entry));
  for(const record of restored.media.values()){
   operations.push(db.prepare('INSERT OR IGNORE INTO editor_media SELECT ?,?,?,? WHERE '+guarded)
    .bind(record.id,record.width,record.height,record.base64,operation));
  }
  // Imported revisions sit behind the automatic protection of the current draft.
  for(const entry of restored.history.slice().reverse()){
   operations.push(db.prepare('INSERT INTO editor_history(id,kind,created,data) SELECT ?,?,?,? WHERE '+guarded)
    .bind(entry.id,entry.kind,entry.created,entry.data,operation));
  }
 } else throw notFound();

 const update=db.prepare('UPDATE editor_state SET draft=?,live=?,previous=?,revision=revision+1,operation=?,event=? WHERE id=1 AND revision=? RETURNING revision')
  .bind(draft,published,previous,operation,event,state.revision);
 if(path==='/api/backup'&&operations.length) {
  operations.push(db.prepare('DELETE FROM editor_history WHERE '+guarded+' AND id<>? AND seq NOT IN (SELECT seq FROM editor_history WHERE id<>? ORDER BY created DESC,seq DESC LIMIT 49)')
   .bind(operation,operation,operation));
 }
 const result=await db.batch([update,...operations]);
 if(result[0].results[0]?.revision!==state.revision+1)throw stale();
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
   await db.prepare('INSERT OR IGNORE INTO editor_media VALUES(?,?,?,?)').bind(record.id,record.width,record.height,record.base64).run();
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
  if(path==='/api/copies')return json({items:(await db.prepare('SELECT id,name,created FROM editor_copies ORDER BY created DESC').all()).results},200,privateHeaders);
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
