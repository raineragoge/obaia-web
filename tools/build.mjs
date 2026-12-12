import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';

const root = new URL('../',import.meta.url);
const dist=new URL('dist/',root);
const publicFiles=['index.html','brunch.html','carta.html','404.html','catalogo.json','catalogo-carta.json','favicon.ico','_headers'];
const publicFolders=['assets','img','politicas'];
const protectedFiles=['editor.js','editor.css','preview-nav.js'];
await mkdir(dist,{recursive:true});
await Promise.all([...publicFiles,...publicFolders].map(name=>cp(new URL(name,root),new URL(name,dist),{recursive:true})));
const editorFiles={};
for(const name of protectedFiles)editorFiles[name]=await readFile(new URL('editor/'+name,root),'utf8');
const loginPage=await readFile(new URL('editor/login.html',root),'utf8');
await writeFile(new URL('server/editor-static.generated.mjs',root),
 'export const editorFiles = '+JSON.stringify(editorFiles)+';\nexport const loginPage = '+JSON.stringify(loginPage)+';\n');
await writeFile(new URL('_routes.json',dist),JSON.stringify({version:1,include:[
 '/admin','/admin/*','/editor/*','/preview/*','/__editor/*','/api/*','/media/*','/catalogo.json'
],exclude:[]},null,2));
