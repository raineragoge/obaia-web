import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {createReadStream} from 'node:fs';
import {readFile,stat} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import decodeWebp,{init} from '@jsquash/webp/decode.js';
import {asD1,openDatabase} from './sqlite.mjs';
import {handle} from './app.mjs';

const require=createRequire(import.meta.url);
await init(await WebAssembly.compile(await readFile(require.resolve('@jsquash/webp/codec/dec/webp_dec.wasm'))));
const decode=bytes=>decodeWebp(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.pdf':'application/pdf'};
const editorFiles={};
for(const name of ['editor.js','editor.css','preview-nav.js'])editorFiles[name]=await readFile(path.join(root,'editor',name),'utf8');
const loginPage=await readFile(path.join(root,'editor','login.html'),'utf8');

async function asset(url,head=false) {
 let route;
 try{route=decodeURIComponent(url.pathname);}catch{return new Response(null,{status:400});}
 if(route==='/')route='/index.html';
 if(['/brunch','/carta'].includes(route))route+='.html';
 if(!/^\/(?:(?:assets|img|politicas)\/[a-zA-Z0-9._/-]+|index\.html|carta\.html|brunch\.html|catalogo\.json|favicon\.ico)$/.test(route)||
    /(?:^|\/)\.{1,2}(?:\/|$)/.test(route))return new Response(null,{status:404});
 const file=path.join(root,route),type=types[path.extname(file)];
 try {
  const info=await stat(file);
  if(!info.isFile()||!type)return new Response(null,{status:404});
  return new Response(head?null:Readable.toWeb(createReadStream(file)),{headers:{'Content-Type':type,'Content-Length':String(info.size),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
 } catch{return new Response(null,{status:404});}
}
export function start(database,port=0) {
 const sqlite=openDatabase(database);
 const db=asD1(sqlite);
 let origin;
 const server=createServer(async(req,res)=>{
  try {
   if(req.headers.host!==new URL(origin).host||!req.url?.startsWith('/')||req.url.startsWith('//')){
    res.writeHead(403).end();return;
   }
   const url=new URL(req.url,origin),method=req.method;
   const dynamic=['/admin','/catalogo.json'].includes(url.pathname)||/^\/(?:admin|editor|preview|__editor|api|media)\//.test(url.pathname);
   const response=dynamic?await handle(new Request(url,{
    method,headers:req.headers,body:method==='GET'||method==='HEAD'?undefined:Readable.toWeb(req),duplex:'half'
   }),{db,asset,origin,ip:req.socket.remoteAddress,decode,editorFiles,loginPage}):
    ['GET','HEAD'].includes(method)?await asset(url,method==='HEAD'):new Response(null,{status:405});
   res.writeHead(response.status,Object.fromEntries(response.headers));
   if(!response.body||method==='HEAD')res.end();
   else Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res);
  } catch(error) {
   if(!res.headersSent)res.writeHead(500);
   res.end();
   console.error(error.name);
  }
 });
 return new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(port,'127.0.0.1',()=>{
   origin='http://127.0.0.1:'+server.address().port;
   resolve({origin,close:()=>new Promise((resolve,reject)=>server.close(error=>{
    sqlite.close();if(error)reject(error);else resolve();
   }))});
  });
 });
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(!process.env.OBAIA_DATABASE)throw Error('Indica OBAIA_DATABASE con la ruta de una base preparada.');
 const server=await start(process.env.OBAIA_DATABASE,Number(process.env.PORT||4173));
 console.log(server.origin+'/admin');
}
