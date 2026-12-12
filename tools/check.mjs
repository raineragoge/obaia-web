import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const direct=['assets/v2-public.js','assets/carta-catalogue.js','assets/menu-navigation-acais.js','assets/menu-language.js','assets/visor-productos.js','editor/editor.js','editor/preview-nav.js'];
for(const folder of ['server','tools','tests'])for(const name of await readdir(folder))
 if(name.endsWith('.mjs')&&!name.endsWith('.generated.mjs'))direct.push(folder+'/'+name);
for(const file of direct)assert.equal(spawnSync(process.execPath,['--check',file],{stdio:'inherit'}).status,0,file);
const markup=await readFile('carta.html','utf8');
assert.doesNotMatch(markup,/assets\/v2-public\.js|__editor/);
assert.match(markup,/assets\/carta-catalogue\.js/);
console.log('PASS Sintaxis de '+direct.length+' archivos y renderizador de Carta');
