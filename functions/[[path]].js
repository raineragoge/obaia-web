import {handle} from '../server/app.mjs';
import {editorFiles,loginPage} from '../server/editor-static.generated.mjs';
import decodeWebp,{init} from '@jsquash/webp/decode.js';
import wasm from '@jsquash/webp/codec/dec/webp_dec.wasm';

void init(wasm);
const decode=bytes=>decodeWebp(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
export async function onRequest({request,env,next}) {
 const url=new URL(request.url);
 if(!['/admin','/catalogo.json'].includes(url.pathname)&&!/^\/(?:admin|editor|preview|__editor|api|media)\//.test(url.pathname))return next();
 return handle(request,{
  db:env.OBAIA_DB,origin:env.OBAIA_ORIGIN,
  ip:request.headers.get('CF-Connecting-IP'),asset:url=>env.ASSETS.fetch(url),
  decode,editorFiles,loginPage
 });
}
