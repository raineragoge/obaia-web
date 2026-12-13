import model from '../editor/model.cjs';
import baseline from '../catalogo.json' with {type:'json'};
import cartaBaseline from '../catalogo-carta.json' with {type:'json'};
import {failure} from './auth.mjs';
import {mediaPath} from './images.mjs';

export const {clone,sameHome} = model;
const forCarta=data=>data?.carta===undefined?cartaBaseline:data.carta;
export const storedCatalogue=encoded=>{
 const data=JSON.parse(encoded);
 return {...compactMenu(data),carta:compactMenu(forCarta(data))};
};
function compactMenu(menu) {
 const images = new Set(model.collections.filter(key=>key!=='media')
  .flatMap(key=>menu[key].map(item=>item.image)));
 return {...menu,media:menu.media.filter(record=>!mediaPath.test(record.url)||images.has(record.id))};
}
export function keepHome(data,live) {
 return {...model.keepHome(data,live),carta:model.keepHome(data.carta??live.carta,live.carta)};
}
export function publicCatalogue(data,page) {
 const {carta,...brunch}=data;
 return model.publicCatalogue(page==='carta'?(carta??cartaBaseline):brunch);
}
const homeChange=change=>/^(gallery|seasonal) \//.test(change.key)||/^settings \/ (gallery|season|homeCopy)/.test(change.key);
export function diff(a,b) {
 const changes=model.diff(a,b);
 const homeImages=new Set([a,b].flatMap(d=>[...d.gallery,...d.seasonal].map(item=>item.image)));
 const brunchImages=new Set([a,b].flatMap(d=>[...d.categories,...d.products,...d.highlights].map(item=>item.image)));
 const result=[];
 for(const change of changes) {
  const id=change.key.startsWith('media / ')?change.key.slice(8):null;
  if(homeChange(change)||homeImages.has(id))result.push({...change,page:'inicio'});
  if(!homeChange(change)&&(!homeImages.has(id)||brunchImages.has(id)))result.push({...change,page:'brunch'});
 }
 return result.concat(model.diff(forCarta(a),forCarta(b)).map(change=>({...change,page:'carta'})));
}
const catalogueLimit = 600_000;

export function encodeCatalogue(data) {
 const encoded=JSON.stringify(data);
 if(Buffer.byteLength(encoded)>catalogueLimit)throw failure(413,'El catálogo supera el tamaño admitido.');
 return encoded;
}

export const uploadedIds = data => [...data.media,...(data.carta?.media||[])].flatMap(m=>[m.url,m.small]).filter(Boolean)
 .map(url=>mediaPath.exec(url)?.[1]).filter(Boolean);

export async function validateCatalogue(db, data, live, old, mode='save', pending=new Map()) {
 if(!data||typeof data!=='object'||Array.isArray(data))throw failure(400,'Catálogo no válido.');
 const {carta,...brunch}=data;
 const [validatedBrunch,validatedCarta]=await Promise.all([
  validateMenu(db,brunch,live,old,mode,pending,baseline,false),
  validateMenu(db,carta===undefined?forCarta(old):carta,forCarta(live),forCarta(old),mode,pending,cartaBaseline,true)
 ]);
 const workspace={...validatedBrunch,carta:validatedCarta};
 encodeCatalogue(workspace);
 return workspace;
}

async function validateMenu(db, data, live, old, mode, pending, seed, isCarta) {
 try {
  model.validate(data);
  data=compactMenu(data);
  if(isCarta&&(data.highlights.length||data.seasonal.length||data.gallery.length))throw Error('La galería y los destacados se editan fuera de Carta.');
  const known=new Map(seed.media.map(record=>[record.id,record]));
  for(const record of live?.media||[]) {
   if(!record.url.startsWith('/media/')&&!known.has(record.id))known.set(record.id,record);
  }
  for(const record of old?.media||[]) {
   if(!record.url.startsWith('/media/')&&!known.has(record.id))known.set(record.id,record);
  }
  const ids=[...new Set(uploadedIds(data))];
  const rows=ids.length ? (await db.prepare('SELECT id,width,height FROM editor_media WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results : [];
  const uploads=new Map(rows.map(row=>[row.id,row]));
  for(const [id,record] of pending)uploads.set(id,record);
  for(const media of data.media) {
   const upload=mediaPath.exec(media.url);
   if(upload) {
    const record=uploads.get(upload[1]);
    if(media.id!==upload[1]||!record||record.width!==media.width||record.height!==media.height||media.small)
     throw Error('Una fotografía subida no existe o tiene dimensiones incorrectas.');
   } else if(mode!=='initial') {
    const record=known.get(media.id);
    if(!record||record.url!==media.url||record.small!==media.small||record.width!==media.width||record.height!==media.height)
     throw Error('La referencia de imagen no pertenece al catálogo de OBAIA.');
   }
  }
  if(mode==='save'&&!sameHome(data,live))throw Error('Los textos fijos de la web no se pueden editar.');
  if(mode==='save'||mode==='import') {
   const byId=new Map(data.extras.map(extra=>[extra.id,extra]));
   const previous=new Map(old.extras.map(extra=>[extra.id,extra]));
   if(!isCarta&&old.extras.some(extra=>!byId.has(extra.id)))throw Error('Puedes ocultar un suplemento existente para conservarlo en el catálogo.');
   if(data.extras.some(extra=>extra.scope==='global'&&previous.get(extra.id)?.scope!=='global'))throw Error('Los nuevos suplementos deben asignarse a una categoría o producto.');
   data=model.keepHome(data,live);
   model.validateContentLimits(data,old);
   const fields=['name','description','subtitle','caption','note'];
   function clearChangedTranslations(item,previous) {
    for(const k of fields)if(item[k]?.es!==previous?.[k]?.es&&typeof item[k]?.es==='string')
     for(const lang of ['en','eu','fr'])item[k][lang]='';
   }
   for(const c of model.collections.filter(c=>c!=='media'))
    for(const item of data[c])clearChangedTranslations(item,old[c].find(entry=>entry.id===item.id));
   clearChangedTranslations(data.acai,old.acai);
   for(const size of data.acai.sizes)clearChangedTranslations(size,old.acai.sizes.find(entry=>entry.id===size.id));
  }
  if(mode==='restore') {
   data=model.keepHome(data,live);
   // A previous card can lack extras introduced since it was saved.
   // Preserve later extras when their references also exist in the recovered card.
   const seen=new Set(data.extras.map(extra=>extra.id));
   const categories=new Set(data.categories.map(x=>x.id)), products=new Set(data.products.map(x=>x.id));
   for(const extra of isCarta?[]:old.extras)if(!seen.has(extra.id)&&extra.categories.every(id=>categories.has(id))&&extra.products.every(id=>products.has(id))&&
      Object.values(extra.subcategoryByCategory||{}).every(id=>data.subcategories.some(x=>x.id===id)))
    data.extras.push({...extra,available:false});
  }
  encodeCatalogue(data);
  return data;
 } catch(error) {
  if(error.status)throw error;
  throw failure(400,error.message);
 }
}
