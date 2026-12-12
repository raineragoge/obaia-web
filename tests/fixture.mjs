import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scryptSync,randomBytes} from 'node:crypto';
import {openDatabase} from '../server/sqlite.mjs';
import {start} from '../server/node.mjs';

export const catalogue=JSON.parse(await readFile(new URL('../catalogo.json',import.meta.url)));
export async function fixture() {
 const directory=await mkdtemp(join(tmpdir(),'obaia-editor-fixture-'));
 const database=join(directory,'test.sqlite'),db=openDatabase(database);
 const username='propietaria',password=randomBytes(22).toString('base64url'),salt=randomBytes(16).toString('hex');
 db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(1,username,salt,scryptSync(password,salt,64).toString('hex'));
 const initial=JSON.stringify(catalogue);
 db.prepare('INSERT INTO editor_state(id,draft,live,revision) VALUES(1,?,?,1)').run(initial,initial);
 db.close();
 const app=await start(database);
 return {...app,database,username,password,directory};
}

export async function client(app){
 const origin=app.origin;
 const result=await fetch(origin+'/api/login',{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({username:app.username,password:app.password})
 });
 if(result.status!==200)throw Error('Login failed: '+result.status+' '+await result.text());
 const csrf=(await result.json()).csrf, cookie=result.headers.get('Set-Cookie').split(';')[0];
 return (path,method='GET',data,headers={})=>fetch(origin+path,{
  method,headers:{Origin:origin,Cookie:cookie,'X-CSRF-Token':csrf,
   ...(data===undefined?{}:{'Content-Type':'application/json'}),...headers},
  body:data===undefined?undefined:Buffer.isBuffer(data)?data:JSON.stringify(data)
 });
}
