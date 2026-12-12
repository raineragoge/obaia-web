'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const collections=['categories','subcategories','products','extras','highlights','seasonal','gallery','media'];
const locales=['es','en','eu','fr'];
const idOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(x);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
function assert(x,msg){if(!x)throw Error(msg);}
function text(x,max=3000){return typeof x==='string'&&x.length<=max;}
function localized(x,required=false){assert(obj(x)&&locales.every(l=>x[l]===undefined||text(x[l])), 'Texto localizado no válido');assert(!required||!!x.es?.trim(),'Falta texto en español');}
function amount(x,nullable=false){assert((nullable&&x===null)||Number.isSafeInteger(x)&&x>=0&&x<=1000000,'Precio no válido');}
function validate(d,mediaExists=()=>true){assert(obj(d),'Catálogo no válido');for(const c of collections){assert(Array.isArray(d[c])&&d[c].length<=2000,'Colección no válida: '+c);const ids=new Set();for(const x of d[c]){assert(obj(x)&&idOK(x.id)&&!ids.has(x.id),'Identificador no válido o repetido: '+c);ids.add(x.id);if(c!=='media'){assert(x.available===undefined||typeof x.available==='boolean','Visibilidad no válida');assert(Number.isFinite(x.order)&&x.order>=0,'Orden no válido');}if(c==='gallery')localized(x.caption,true);else if(c!=='media')localized(x.name,c!=='highlights'||!x.product);if(x.description!==undefined)localized(x.description);if(x.subtitle!==undefined)localized(x.subtitle);if(x.image!==undefined)assert(x.image===''||d.media.some(m=>m.id===x.image),'Imagen inexistente');}}
 const has=(c,id)=>d[c].some(x=>x.id===id);
 for(const x of d.subcategories)assert(has('categories',x.category),'Categoría de subcategoría inexistente');
 for(const x of d.products){assert(has('categories',x.category),'Categoría inexistente');assert(!x.subcategory||d.subcategories.some(s=>s.id===x.subcategory&&s.category===x.category),'Subcategoría incompatible');amount(x.price,true);assert(x.brand===undefined||text(x.brand,150),'Marca no válida');assert(!x.productLabel||['best-seller','favorite','new','seasonal','custom'].includes(x.productLabel),'Etiqueta no válida');if(x.productLabel==='custom')assert(text(x.productLabelText,32)&&x.productLabelText.trim(),'Etiqueta personalizada vacía');}
 for(const x of d.extras){amount(x.price);assert(['global','category','product'].includes(x.scope),'Ámbito no válido');assert(Array.isArray(x.categories)&&Array.isArray(x.products),'Destinos no válidos');assert(x.categories.every(id=>has('categories',id))&&x.products.every(id=>has('products',id)),'Destino inexistente');assert(x.scope!=='category'||x.categories.length,'Selecciona categorías');assert(x.scope!=='product'||x.products.length,'Selecciona productos');for(const [cat,sub] of Object.entries(x.subcategoryByCategory||{})){assert(x.categories.includes(cat)&&d.subcategories.some(s=>s.category===cat&&s.id===sub),'Suplemento: subcategoría no válida');}}
 for(const x of d.highlights){assert(!x.product||has('products',x.product),'Producto asociado inexistente');amount(x.price,!!x.product);for(const k of ['start','end'])assert(!x[k]||typeof x[k]==='string'&&Number.isFinite(Date.parse(x[k])),'Fecha no válida');assert(!x.start||!x.end||Date.parse(x.start)<Date.parse(x.end),'Fecha final anterior al inicio');}
 for(const x of d.seasonal){for(const k of ['start','end'])assert(!x[k]||typeof x[k]==='string'&&Number.isFinite(Date.parse(x[k])),'Fecha no válida');assert(!x.start||!x.end||Date.parse(x.start)<Date.parse(x.end),'Fecha final anterior al inicio');}
 for(const x of d.gallery)assert(x.image&&typeof x.featured==='boolean','Fotografía o protagonismo no válido');
 for(const m of d.media){assert(typeof m.url==='string'&&/^\/(?:assets\/|img\/|media\/)[a-zA-Z0-9_./%\-]+$/.test(m.url)&&!m.url.includes('..'),'URL de imagen no válida');if(m.small)assert(/^\/(?:assets\/|img\/|media\/)[a-zA-Z0-9_./%\-]+$/.test(m.small)&&!m.small.includes('..'),'Miniatura no válida');assert(Number.isInteger(m.width)&&m.width>0&&Number.isInteger(m.height)&&m.height>0,'Dimensiones no válidas');if(m.url.startsWith('/media/'))assert(mediaExists(m.url),'Archivo de imagen no encontrado');if(m.alt)localized(m.alt);}
 assert(obj(d.settings)&&obj(d.acai)&&Array.isArray(d.acai.sizes),'Configuración no válida');for(const s of d.acai.sizes){localized(s.name,true);amount(s.price);}localized(d.acai.note);for(const k of ['galleryTitle','gallerySubtitle'])if(d.settings[k])localized(d.settings[k],true);for(const v of Object.values(d.settings.homeCopy||{}))localized(v);for(const k of ['galleryEnabled','seasonEnabled'])assert(d.settings[k]===undefined||typeof d.settings[k]==='boolean','Visibilidad de sección no válida');return d;
}
// Keep structural home copy immutable across regular editing and version restoration.
const HOME_FIXED=['homeCopy','galleryTitle','gallerySubtitle'];
const {isDeepStrictEqual}=require('node:util');
function sameHome(a,b){return HOME_FIXED.every(k=>isDeepStrictEqual(a.settings[k],b.settings[k]));}
function keepHome(d,base){d=clone(d);for(const k of HOME_FIXED){if(base.settings[k]===undefined)delete d.settings[k];else d.settings[k]=clone(base.settings[k]);}return d;}
const TEXT_LIMITS={"name":90,"description":350,"subtitle":100,"caption":150,"brand":80,"note":180};
function validateContentLimits(d,previous){
 // Existing legacy text is grandfathered unless changed; never truncate content.
 const check=(v,old,max,label)=>{if(v!==old)assert(typeof v==='string'&&v.length<=max,`${label}: máximo ${max} caracteres`);};
 const loc=(v,old,max,label)=>{for(const l of locales)if(v?.[l]!==undefined)check(v[l],old?.[l],max,label+' ('+l+')');};
 for(const c of collections.filter(c=>c!=='media')){for(const x of d[c]){const old=previous?.[c]?.find(y=>y.id===x.id);for(const k of ['name','description','subtitle','caption'])if(x[k]!==undefined)loc(x[k],old?.[k],c==='extras'&&k==='name'?160:TEXT_LIMITS[k],c+' / '+x.id+' / '+k);if(x.brand!==undefined)check(x.brand,old?.brand,TEXT_LIMITS.brand,'Marca');}}
 loc(d.acai.note,previous?.acai?.note,TEXT_LIMITS.note,'Toppings');for(const size of d.acai.sizes){const old=previous?.acai?.sizes?.find(s=>s.id===size.id);loc(size.name,old?.name,TEXT_LIMITS.name,'Tamaño');}return d;
}
function publicCatalogue(d,now=Date.now()){d=clone(d);const visible=x=>x.available!==false;for(const c of collections.filter(c=>c!=='media'))d[c]=d[c].filter(visible);const cats=new Set(d.categories.map(x=>x.id));d.subcategories=d.subcategories.filter(x=>cats.has(x.category));const subs=new Set(d.subcategories.map(x=>x.id));d.products=d.products.filter(x=>cats.has(x.category)&&(!x.subcategory||subs.has(x.subcategory)));const prods=new Set(d.products.map(x=>x.id));d.extras=d.extras.filter(x=>x.scope==='global'||x.scope==='category'&&x.categories.some(id=>cats.has(id))||x.scope==='product'&&x.products.some(id=>prods.has(id)));d.highlights=d.highlights.filter(x=>(!x.product||prods.has(x.product))&&(!x.start||Date.parse(x.start)<=now)&&(!x.end||Date.parse(x.end)>now));if(d.settings.galleryEnabled===false)d.gallery=[];
 if(d.settings.seasonEnabled===false)d.seasonal=[];
 d.seasonal=d.seasonal.filter(x=>(!x.start||Date.parse(x.start)<=now)&&(!x.end||Date.parse(x.end)>now));
 const photos=new Set(['brunch-para-todos-detalle',...collections.flatMap(c=>d[c].map(x=>x.image).filter(Boolean))]);
 d.media=d.media.filter(m=>photos.has(m.id));
 return d;}
function diff(a,b){const changes=[];const compare=(key,before,after)=>{if(JSON.stringify(before)!==JSON.stringify(after))changes.push({key,before:before??null,after:after??null});};for(const c of collections){const ma=new Map(a[c].map(x=>[x.id,x])),mb=new Map(b[c].map(x=>[x.id,x]));for(const id of new Set([...ma.keys(),...mb.keys()]))compare(c+' / '+id,ma.get(id),mb.get(id));}for(const c of ['settings','acai'])for(const k of new Set([...Object.keys(a[c]),...Object.keys(b[c])]))compare(c+' / '+k,a[c][k],b[c][k]);return changes;}
module.exports={clone,collections,validate,publicCatalogue,diff,sameHome,keepHome,validateContentLimits};
