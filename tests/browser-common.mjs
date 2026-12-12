import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';

export async function openBrowser(){
 return chromium.launch({channel:process.env.OBAIA_BROWSER||'msedge',headless:true});
}
export async function environment(browser,width,origin){
 const context=await browser.newContext({viewport:{width,height:900},locale:'es-ES',reducedMotion:'reduce'});
 const page=await context.newPage(),errors=[];
 const observe=tab=>{
  tab.on('pageerror',error=>errors.push(error.message));
  tab.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  tab.on('response',response=>{
   if(response.url().startsWith(origin)&&response.status()>=400)errors.push(response.status()+' '+response.url());
  });
 };
 observe(page);
 context.on('page',observe);
 return {context,page,errors};
}
export async function screenshot(page,name){
 await mkdir('review',{recursive:true});
 await page.screenshot({path:'review/'+name+'.png',animations:'disabled'});
}
export async function noOverflow(page) {
 const size=await page.evaluate(()=>({document:document.documentElement.scrollWidth,viewport:innerWidth}));
 assert.ok(size.document<=size.viewport+1,JSON.stringify(size));
}
export async function authenticate(page,app){
 await page.goto(app.origin+'/admin');
 await page.getByLabel('Usuario').fill(app.username);
 await page.getByLabel('Contraseña').fill(app.password);
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.waitForURL('**/editor/brunch');
 await page.getByText('OBAIA · Editor',{exact:true}).waitFor();
}
