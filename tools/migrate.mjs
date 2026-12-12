import {DatabaseSync,backup} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {readFile,mkdir,open,stat} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import baseline from '../catalogo.json' with {type:'json'};
import {encodeCatalogue,validateCatalogue} from '../server/catalogue.mjs';
import {asD1,openDatabase} from '../server/sqlite.mjs';
import {hash} from '../server/auth.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const created=()=>new Date().toISOString();
const isWithin=(parent,child)=>{
 const relative=path.relative(parent,child);
 return !path.isAbsolute(relative)&&relative.split(path.sep)[0]!=='..';
};
const q=value=>typeof value==='number'?String(value):value===null?'NULL':"'"+String(value).replaceAll("'","''")+"'";

async function verifiedFile(base,url) {
 if(!/^\/(?:assets|img)\/[a-zA-Z0-9._/-]+$/.test(url)||url.split('/').includes('..'))return null;
 const file=path.join(base,url);
 try { if((await stat(file)).isFile())return file; } catch {}
 return null;
}

function checkDatabase(db) {
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('La comprobación de integridad de SQLite ha fallado.');
 if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Se encontraron referencias rotas en SQLite.');
}

export async function migrate(sourceProject,output,sharp) {
 sourceProject=path.resolve(sourceProject);
 output=path.resolve(output);
 if(isWithin(root,output)||isWithin(sourceProject,output))
  throw Error('Usa una nueva carpeta privada fuera de ambos proyectos.');
 await mkdir(output,{recursive:false,mode:0o700});
 const sourceDir=path.join(sourceProject,'.local');
 const sourceFile=path.join(sourceDir,'obaia.sqlite');
 const safetyFile=path.join(output,'obaia-anterior.sqlite');
 const original=new DatabaseSync(sourceFile,{readOnly:true});
 try{await backup(original,safetyFile);}finally{original.close();}
 const source=new DatabaseSync(safetyFile,{readOnly:true});
 const db=openDatabase(path.join(output,'obaia-editor.sqlite'));
 try {
  checkDatabase(source);
  const old=source.prepare('SELECT * FROM content WHERE id=1').get();
  const accounts=source.prepare('SELECT id,username,salt,password_hash FROM users').all();
  if(!old||!accounts.some(user=>user.username==='propietaria'))throw Error('No se encontró el catálogo o el usuario existente.');
  const sessions=source.prepare('SELECT * FROM sessions WHERE expires>?').all(Date.now());
  const history=source.prepare('SELECT * FROM revisions ORDER BY id DESC LIMIT 50').all().reverse();
  const canonical=new Map(baseline.media.map(m=>[m.id,m]));
  const images=new Map(),lookups=new Map();
  async function convert(data) {
   data.seasonal??=[];
   const ids=new Map(), media=new Map();
   for(const record of data.media) {
    const current=canonical.get(record.id);
    if(current&&current.url===record.url&&JSON.stringify(current.small)===JSON.stringify(record.small)&&current.width===record.width&&current.height===record.height){
     media.set(record.id,record);continue;
    }
    const originalName=/^\/media\/(upload-[a-f0-9]{24}\.webp)$/.exec(record.url)?.[1];
    let image=lookups.get(record.url);
    if(!image) {
     const file=originalName?path.join(sourceDir,'media',originalName):
      await verifiedFile(sourceProject,record.url)||await verifiedFile(root,record.url)||
      (record.small&&(await verifiedFile(sourceProject,record.small)||await verifiedFile(root,record.small)));
     if(!file)throw Error('Falta una fotografía heredada: '+record.url);
     const {data:bytes,info}=await sharp(file,{limitInputPixels:40000000}).rotate().resize({
      width:1600,height:1600,fit:'inside',withoutEnlargement:true
     }).webp({quality:82}).toBuffer({resolveWithObject:true});
     if(bytes.length>1450000)throw Error('Una fotografía heredada supera el límite de almacenamiento.');
     image={id:'upload-'+hash(bytes).slice(0,24),width:info.width,height:info.height,base64:bytes.toString('base64')};
     images.set(image.id,image);lookups.set(record.url,image);
    }
    ids.set(record.id,image.id);
    const {small,...rest}=record;
    media.set(image.id,{...rest,id:image.id,url:'/media/'+image.id+'.webp',width:image.width,height:image.height});
   }
   for(const collection of ['categories','products','highlights','seasonal','gallery'])
    for(const entry of data[collection]||[])if(ids.has(entry.image))entry.image=ids.get(entry.image);
   for(const collection of ['categories','subcategories','products','extras','highlights','seasonal','gallery'])
    for(const entry of data[collection])entry.available??=true;
   for(const key of ['brunch-para-todos-detalle'])if(canonical.has(key))media.set(key,canonical.get(key));
   data.media=[...media.values()];
   return data;
  }
  const timestamp=created();
  const live=structuredClone(baseline);
  for(const collection of ['categories','subcategories','products','extras','highlights','seasonal','gallery'])
   for(const entry of live[collection])entry.available??=true;
  const oldDraft=await convert(JSON.parse(old.draft)),oldLive=await convert(JSON.parse(old.published));
  const historyData=[];
  for(const row of history)historyData.push({...row,data:await convert(JSON.parse(row.content))});
  const adapter=asD1(db);
  const draft=structuredClone(live);
  await validateCatalogue(adapter,oldDraft,live,oldDraft,'backup',images);
  await validateCatalogue(adapter,live,live,draft,'initial',images);
  await validateCatalogue(adapter,oldLive,live,oldDraft,'backup',images);
  for(const record of historyData)await validateCatalogue(adapter,record.data,live,oldDraft,'backup',images);
  db.exec('BEGIN IMMEDIATE');
  try {
   for(const a of accounts)db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(a.id,a.username,a.salt,a.password_hash);
   for(const s of sessions)db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(s.token_hash,s.user_id,s.csrf,s.expires);
   for(const image of images.values())db.prepare('INSERT INTO editor_media VALUES(?,?,?,?)').run(image.id,image.width,image.height,image.base64);
   for(const row of historyData)db.prepare('INSERT INTO editor_history(id,kind,created,data) VALUES(?,?,?,?)')
    .run('heredada-'+row.id,row.kind,row.created,encodeCatalogue(row.data));
   for(const [name,data] of [['Borrador del panel anterior',oldDraft],['Publicación del panel anterior',oldLive]])
    db.prepare('INSERT INTO editor_copies VALUES(?,?,?,?,?)').run(randomUUID(),name,name.toLocaleLowerCase('es'),timestamp,encodeCatalogue(data));
   db.prepare('INSERT INTO editor_state(id,draft,live,revision) VALUES(1,?,?,?)').run(encodeCatalogue(draft),encodeCatalogue(live),old.revision+1);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  checkDatabase(db);
  const targetAccounts=db.prepare('SELECT id,username,salt,password_hash FROM users').all();
  if(JSON.stringify(targetAccounts)!==JSON.stringify(accounts))throw Error('La verificación de credenciales migradas ha fallado.');
  const migrationFile=path.join(output,'importar-d1.sql');
  await writeD1(db,migrationFile);
  const verification=new DatabaseSync(':memory:');
  try {
   for(const name of ['001-auth-and-content.sql','002-editor.sql'])
    verification.exec(await readFile(new URL('../server/'+name,import.meta.url),'utf8'));
   verification.exec(await readFile(migrationFile,'utf8'));
   checkDatabase(verification);
   for(const table of ['users','sessions','editor_media','editor_history','editor_copies','editor_state']) {
    const select='SELECT * FROM '+table+' ORDER BY rowid';
    if(JSON.stringify(verification.prepare(select).all())!==JSON.stringify(db.prepare(select).all()))
     throw Error('La comprobación del archivo para D1 ha fallado en '+table+'.');
   }
  }finally{verification.close();}
  console.log('Migración comprobada. Usuarios: '+accounts.length+'; revisiones: '+historyData.length+'; fotografías migradas: '+images.size+'.');
 }finally{db.close();source.close();}
}

async function writeD1(db,file) {
 const stream=await open(file,'wx',0o600);
 const append=text=>stream.writeFile(text+'\n');
 async function table(name,key,large=[]) {
  for(const row of db.prepare('SELECT * FROM '+name).iterate()) {
   const values=Object.entries(row);
   await append('INSERT INTO '+name+' ('+values.map(([field])=>field).join(',')+') VALUES ('+
    values.map(([field,value])=>q(large.includes(field)&&value!==null?'':value)).join(',')+');');
   for(const [field,value] of values)if(large.includes(field)&&value!==null){
    const characters=Array.from(value);
    for(let i=0;i<characters.length;i+=16000)await append('UPDATE '+name+' SET '+field+'='+field+'||'+q(characters.slice(i,i+16000).join(''))+' WHERE '+key+'='+q(row[key])+';');
   }
  }
 }
 try {
  await table('users','id');
  await table('sessions','token_hash');
  await table('editor_media','id',['base64']);
  await table('editor_history','id',['data']);
  await table('editor_copies','id',['data']);
  // Stage the active state under a temporary table so partial imports cannot activate it.
  await append('CREATE TABLE editor_import_state AS SELECT * FROM editor_state WHERE 0;');
  db.exec('CREATE TEMP VIEW editor_import_state AS SELECT * FROM editor_state;');
  await table('editor_import_state','id',['draft','live','previous']);
  await append('INSERT INTO editor_state SELECT * FROM editor_import_state;');
  await append('DROP TABLE editor_import_state;');
 }finally{await stream.close();}
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const [, ,source,output]=process.argv;
 if(!source||!output)throw Error('Uso: node tools/migrate.mjs <proyecto anterior> <carpeta privada nueva>');
 const sharp=process.env.OBAIA_SHARP_PATH?require(process.env.OBAIA_SHARP_PATH):require('sharp');
 await migrate(source,output,sharp);
}
