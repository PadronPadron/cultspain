import {InputError,required,text} from './accounting';
import {database,all,one,stmt,camel,id,now,auditStmt,revisionBatch} from './store';
// @ts-ignore Shared catalogue, including historical identifiers.
import {catalogueServices,services,serviceGroups,validBookingDuration,serviceLabel} from '../public/model.js';

const schema=`CREATE TABLE IF NOT EXISTS salon_services (
 id TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 name TEXT NOT NULL, group_id TEXT NOT NULL, duration INTEGER,
 description TEXT NOT NULL DEFAULT '', bookable INTEGER NOT NULL DEFAULT 0,
 active INTEGER NOT NULL DEFAULT 1, estimated INTEGER NOT NULL DEFAULT 0,
 consultation INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0
)`;
let ready:Promise<unknown>|undefined;
export async function ensureSalonServices(){
 if(!ready)ready=(async()=>{
  await stmt(schema).run();
  // One-time seeding: edits and archived entries always win on later deployments.
  const current=catalogueServices.map((s:any,i:number)=>({...s,id:s.id||'catalogue-'+i,position:i,active:1,bookable:!!s.id}));
  const historic=services.filter((s:any)=>!current.some((c:any)=>c.id===s.id)).map((s:any,i:number)=>({...s,position:1000+i,active:0,bookable:false}));
  await database().batch([...current,...historic].map((s:any)=>stmt('INSERT OR IGNORE INTO salon_services(id,name,group_id,duration,description,bookable,active,estimated,consultation,position) VALUES(?,?,?,?,?,?,?,?,?,?)',[s.id,s.name,s.group,s.duration||null,s.description||'',s.bookable?1:0,s.active,s.estimated?1:0,s.consultation?1:0,s.position])));
 })().catch(error=>{ready=undefined;throw error;});
 return ready;
}
export async function salonServices(privateData=false){
 await ensureSalonServices();return (await all(`SELECT * FROM salon_services ${privateData?'':'WHERE active=1'} ORDER BY position,name`)).map(s=>({...camel(s),group:s.group_id,bookable:!!s.bookable,active:!!s.active,estimated:!!s.estimated,consultation:!!s.consultation}));
}
export async function resolveServices(input:any,owner=false,existing=''){
 const raw=Array.isArray(input)?input:typeof input==='string'?input.split('|'):[];
 if(!raw.length||raw.length>30||raw.some((v:any)=>typeof v!=='string'||!v||v.includes('|')))throw new InputError('Selecciona al menos un servicio.');
 const ids=[...new Set<string>(raw)],rows=await salonServices(true),previous=existing.split('|');
 const selected=ids.map(key=>{const s=rows.find(s=>s.id===key);if(!s||(!s.active&&!previous.includes(key))||!owner&&!s.bookable)throw new InputError('Un servicio ha cambiado. Actualiza la selección.');return s;});
 const duration=selected.reduce((sum,s)=>sum+(s.duration||0),0);
 if(!owner&&!validBookingDuration(duration))throw new InputError('Consulta este servicio con el salón.');
 return {id:ids.join('|'),ids,duration,name:selected.map(s=>s.name).join(' + '),label:selected.map(s=>serviceLabel(s)).join(' + '),consultation:selected.some(s=>s.consultation),estimated:selected.some(s=>s.estimated)};
}
export async function salonServiceTitle(key:string){const rows=await salonServices(true);return key.split('|').map(id=>{const s=rows.find(s=>s.id===id);return s?serviceLabel(s):id;}).join(' + ');}
export async function putSalonService(key:string|undefined,b:any,actor:string){
 await ensureSalonServices();const old=key?await one('SELECT * FROM salon_services WHERE id=?',[key]):null;
 if(key&&!old)throw new InputError('Servicio no encontrado.',404);if(old&&old.revision!==b.revision)throw new InputError('El servicio ha cambiado. Actualiza la página.',409);
 if(old&&['archive','restore'].includes(b.action)){await revisionBatch('salon_services',key!,old.revision,[stmt('UPDATE salon_services SET active=?,revision=revision+1 WHERE id=?',[b.action==='archive'?0:1,key]),auditStmt(actor,'salon_services',key!,b.action,old,b)]);return {id:key};}
 if(!serviceGroups.some((g:any)=>g.id===b.group))throw new InputError('Selecciona una categoría.');
 const duration=b.duration===null||b.duration===''?null:b.duration;
 if(duration!==null&&!validBookingDuration(duration)||b.bookable&&!duration)throw new InputError('Introduce la duración en minutos para permitir reservas.');
 const values:any={name:required(b.name,'Nombre del servicio',180),group_id:b.group,duration,description:text(b.description,3000),bookable:b.bookable?1:0,active:1,estimated:b.estimated?1:0,consultation:b.consultation?1:0},recordId=key||'custom-'+id();
 if(!old){values.id=recordId;values.position=Date.now();}
 const fields=Object.keys(values),command=old?stmt(`UPDATE salon_services SET ${fields.map(k=>k+'=?').join(',')},revision=revision+1 WHERE id=?`,[...Object.values(values),recordId]):stmt(`INSERT INTO salon_services(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`,Object.values(values)),commands=[command,auditStmt(actor,'salon_services',recordId,old?'update':'create',old,values)];
 if(old)await revisionBatch('salon_services',recordId,old.revision,commands);else await database().batch(commands);return {id:recordId};
}
