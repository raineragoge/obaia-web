import {failure,hash} from './auth.mjs';

export const imageLimit = 1_450_000;
export const mediaId = /^upload-[a-f0-9]{24}$/;
export const mediaPath = /^\/media\/(upload-[a-f0-9]{24})\.webp$/;

export async function inspectImage(input, decode) {
 const bytes=Buffer.from(input);
 const invalid=()=>failure(400,'La fotografía WebP no es válida.');
 if(bytes.length>imageLimit)throw failure(413,'La fotografía optimizada supera el tamaño admitido.');
 if(bytes.length<30||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)!==bytes.length-8)throw invalid();
 const dimensions=[];
 for(let at=12;at<bytes.length;) {
  if(at+8>bytes.length)throw invalid();
  const type=bytes.toString('ascii',at,at+4),size=bytes.readUInt32LE(at+4), start=at+8;
  at=start+size+(size%2);
  if(at>bytes.length||type==='ANIM'||type==='ANMF')throw invalid();
  if(type==='VP8X'&&size===10)dimensions.push([1+bytes.readUIntLE(start+4,3),1+bytes.readUIntLE(start+7,3)]);
  if(type==='VP8L'&&size>=5&&bytes[start]===47) {
   const shape=bytes.readUInt32LE(start+1);
   dimensions.push([1+(shape&0x3fff),1+((shape>>>14)&0x3fff)]);
  }
  if(type==='VP8 '&&size>=10&&bytes.readUIntLE(start+3,3)===0x2a019d)
   dimensions.push([bytes.readUInt16LE(start+6)&0x3fff,bytes.readUInt16LE(start+8)&0x3fff]);
 }
 if(!dimensions.length||dimensions.some(([w,h])=>w<1||h<1||w>1600||h>1600))throw invalid();
 let image;
 try { image=await decode(bytes); } catch { throw invalid(); }
 if(!dimensions.every(([w,h])=>w===image.width&&h===image.height))throw invalid();
 return {id:'upload-'+hash(bytes).slice(0,24),width:image.width,height:image.height,base64:bytes.toString('base64')};
}

export const photoInfo = ({id,width,height}) => ({id,width,height,url:'/media/'+id+'.webp'});
