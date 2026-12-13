import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

export function openDatabase(path) {
 const db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 for(const name of ['001-auth-and-content.sql','002-editor.sql','003-retention.sql'])
  db.exec(readFileSync(new URL('./'+name,import.meta.url),'utf8'));
 return db;
}

export function asD1(db) {
 function prepare(query) {
  function statement(values) {
   const sql=db.prepare(query);
   const read=()=>sql.all(...values);
   return {
    bind:(...values)=>statement(values),
    first:async()=>sql.get(...values)||null,
    all:async()=>({results:read()}),
    run:async()=>execute(),
    execute
   };
   function execute(){
    if(sql.columns().length)return {results:read(),meta:{changes:0}};
    return {results:[],meta:{changes:sql.run(...values).changes}};
   }
  }
  return statement([]);
 }
 async function batch(statements){
  db.exec('BEGIN IMMEDIATE');
  try {
   const result=statements.map(stmt=>stmt.execute());
   db.exec('COMMIT');
   return result;
  } catch(error) {
   db.exec('ROLLBACK');
   throw error;
  }
 }
 return {prepare,batch};
}
