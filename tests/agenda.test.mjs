import {bookingCalendar} from '../public/admin-calendar.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import * as accounting from '../lib/accounting.ts';
import * as model from '../public/model.js';
function load(file,deps,names){const source=stripTypeScriptTypes(readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replaceAll('export ',''));return new Function(...Object.keys(deps),source+'\nreturn {'+names.join(',')+'};')(...Object.values(deps));}
function fixture(){
 let busy=[];
 const db=new DatabaseSync(':memory:');for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
 const stmt=(sql,args=[])=>({run:()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)}),first:()=>db.prepare(sql).get(...args)});
 const storeSource=readFileSync(new URL('../lib/store.ts',import.meta.url),'utf8').slice(readFileSync(new URL('../lib/store.ts',import.meta.url),'utf8').indexOf('export async function guardedBatch'));
 const deps={ensureICloud:async()=>{},icloudBusy:async()=>busy,...accounting,...model,stmt,id:()=>crypto.randomUUID(),now:()=>new Date().toISOString(),one:async(sql,args=[])=>db.prepare(sql).get(...args),all:async(sql,args=[])=>db.prepare(sql).all(...args),database:()=>({batch:async commands=>{db.exec('BEGIN');try{const result=commands.map(c=>c.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}})};
 Object.assign(deps,new Function(...Object.keys(deps),stripTypeScriptTypes(storeSource.replaceAll('export ',''))+';return {calendarVersion,calendarBatch,revisionBatch}')(...Object.values(deps)));
 deps.auditStmt=(actor,type,key,action,before,after)=>stmt('INSERT INTO audit_log(id,at,actor,entity_type,entity_id,action,before_json,after_json) VALUES(?,?,?,?,?,?,?,?)',[deps.id(),deps.now(),actor,type,key,action,JSON.stringify(before),JSON.stringify(after)]);
 deps.notificationStmt=(key,event,day,time,service,pending,duration)=>stmt("INSERT INTO notifications(id,booking_id,event,payload,status,attempts,updated_at,next_attempt_at,last_error,channel) VALUES(?,?,?,?,'pending',0,?,?,'','telegram')",[deps.id(),key,event,JSON.stringify({day,time,service,pending,duration}),deps.now(),deps.now()]);deps.flushNotifications=async()=>{};deps.pushQueueStmt=()=>stmt('SELECT 1');
 deps.camel=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),v]));
 Object.assign(deps,load('lib/salon-services.ts',deps,['salonServices','resolveServices','putSalonService','salonServiceTitle']));
 deps.ensureBookingNotes=async()=>db.exec("CREATE TABLE IF NOT EXISTS booking_notes(booking_id TEXT PRIMARY KEY REFERENCES bookings(id),notes TEXT NOT NULL)");
 return {setBusy:value=>busy=value,db,...load('lib/create-appointment.ts',deps,['createAppointment']),...load('lib/booking-actions.ts',deps,['changeBooking']),...deps};
}
test('owner agenda creates, reuses client, edits service, rejects overlaps and stale updates, then releases cancelled time',async()=>{
 const f=fixture(),s={...model.initial(),bookings:[]},service=model.bookingServices[0];let date,time;
 for(let n=1;n<15;n++){date=model.addDays(model.today(),n);time=model.slots(s,date,{duration:60},new Date(),0)[0];if(time)break}
 const body={firstName:'Prueba',lastName:'Agenda',phone:'+34000000000',service:service.id,duration:60,date,time,status:'confirmed'};
 const b=await f.createAppointment(body,'owner');let row=await f.one('SELECT * FROM bookings WHERE id=?',[b.id]);assert.equal(row.status,'confirmed');assert.equal(row.price_confirmed,0);
 await assert.rejects(()=>f.createAppointment(body,'owner'),e=>e.status===409);assert.equal((await f.all('SELECT * FROM clients')).length,1);
 await assert.rejects(()=>f.createAppointment({...body,time:'24:00'},'owner'),e=>e.status===409);
 await assert.rejects(()=>f.createAppointment({...body,duration:0},'owner'));await assert.rejects(()=>f.createAppointment({...body,status:'completed'},'owner'));
 const edit={action:'reschedule',date,time,duration:45,service:model.bookingServices[1].id,expectedDate:date,expectedTime:time,expectedDuration:60,expectedService:service.id,expectedStatus:'confirmed'};
 await f.changeBooking(b.id,edit,'owner',false);row=await f.one('SELECT * FROM bookings WHERE id=?',[b.id]);assert.equal(row.service,edit.service);assert.equal(row.duration,45);
 await assert.rejects(()=>f.changeBooking(b.id,edit,'owner',false),e=>e.status===409);
 await f.changeBooking(b.id,{action:'cancel'},'owner',false);
 const b2=await f.createAppointment({...body,status:'pending'},'owner');const r2=await f.one('SELECT * FROM bookings WHERE id=?',[b2.id]);assert.equal(r2.client_id,row.client_id);
 await f.changeBooking(b2.id,{action:'confirm',expectedStatus:'pending'},'owner',false);assert.equal((await f.one('SELECT * FROM bookings WHERE id=?',[b2.id])).status,'confirmed');
 await assert.rejects(()=>f.changeBooking(b2.id,{action:'confirm'},'owner',false),e=>e.status===409);f.db.close();
});
test('simultaneous manual creates allow only one appointment and roll back the other client',async()=>{
 const f=fixture(),service=model.bookingServices[0],s={...model.initial(),bookings:[]};let date,time;for(let n=1;n<15;n++){date=model.addDays(model.today(),n);time=model.slots(s,date,service)[0];if(time)break}
 const body={date,time,service:service.id,duration:service.duration,phone:'+34000000000',status:'pending'};
 const result=await Promise.allSettled([f.createAppointment({...body,firstName:'One'},'owner'),f.createAppointment({...body,firstName:'Two'},'owner')]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal((await f.all('SELECT * FROM bookings')).length,1);assert.equal((await f.all('SELECT * FROM clients')).length,1);f.db.close();
});

test('owner can book four consecutive appointments across an iCloud block with no buffer',async()=>{
 const f=fixture(),date=model.today(),service=model.bookingServices[0].id;
 f.setBusy([{date,time:'01:00',duration:120,external:true}]);
 const body={date,service,time:'01:00',duration:10,status:'confirmed',notes:'Original'};
 const first=await f.createAppointment(body,'owner');
 for(const time of ['01:10','01:20','01:30'])await f.createAppointment({...body,time},'owner');
 await assert.rejects(f.createAppointment({...body,time:'01:09'},'owner'),e=>e.status===409);
 await f.changeBooking(first.id,{action:'notes',notes:'Updated',expectedNotes:'Original'},'owner',false);
 assert.equal((await f.one('SELECT notes FROM booking_notes WHERE booking_id=?',[first.id])).notes,'Updated');
 await assert.rejects(f.changeBooking(first.id,{action:'notes',notes:'Stale',expectedNotes:'Original'},'owner',false),e=>e.status===409);
 f.db.close();
});

test('owner books without personal data, at any minute or date, and can reuse a selected client',async()=>{
 const f=fixture(),service=model.bookingServices[0];
 const date=model.addDays(model.today(),180),body={service:service.id,date,time:'23:59',duration:1,status:'confirmed'};
 const a=await f.createAppointment(body,'owner');
 const row=await f.one('SELECT * FROM bookings WHERE id=?',[a.id]);
 let clients=await f.all('SELECT * FROM clients');assert.equal(clients.length,1);assert.equal(clients[0].first_name,'');assert.equal(clients[0].phone,'');assert.equal(clients[0].email,'');
 const b=await f.createAppointment({...body,date:model.addDays(date,1)},'owner');
 assert.notEqual((await f.one('SELECT * FROM bookings WHERE id=?',[b.id])).client_id,row.client_id);
 const c=await f.createAppointment({...body,date:model.addDays(date,2),email:'solo@example.com'},'owner');
 assert.equal((await f.one('SELECT c.email FROM clients c JOIN bookings b ON b.client_id=c.id WHERE b.id=?',[c.id])).email,'solo@example.com');
 await f.createAppointment({...body,date:model.addDays(date,3),clientId:row.client_id},'owner');
 assert.equal((await f.all('SELECT * FROM clients')).length,3);
 await assert.rejects(f.createAppointment({...body,date:model.addDays(date,4),email:'invalid'},'owner'));
 await assert.rejects(f.createAppointment({...body,date:model.addDays(date,4),clientId:'missing'},'owner'));
 await f.changeBooking(a.id,{action:'reschedule',date:model.addDays(model.today(),-20),time:'06:07',duration:2000,expectedDate:date,expectedTime:'23:59'},'owner',false);
 const moved=await f.one('SELECT * FROM bookings WHERE id=?',[a.id]);assert.equal(moved.time,'06:07');assert.equal(moved.duration,2000);
 await assert.rejects(f.createAppointment({...body,date:moved.date,time:'07:01'},'owner'),e=>e.status===409);
 f.db.close();
});

test('calendar exposes the selected-day create action and only active salon bookings can be dragged',()=>{
 const row={id:'active',date:'2026-12-09',time:'09:00',duration:60,status:'confirmed',name:'Test',service:model.bookingServices[0].id};
 const html=bookingCalendar([row,{...row,id:'cancelled',status:'cancelled'},{...row,id:'icloud',external:true,status:'blocked'}],'2026-12-09','2026-12-01',x=>x);
 assert(html.includes('data-create-booking="2026-12-09"'));
 assert(html.includes('data-agenda-drop-date="2026-12-10"'));
 assert.match(html,/data-manage-booking="active"\s+draggable="true"/);
 assert(!html.includes('data-manage-booking="cancelled"'));
 assert(!html.includes('Cancelada'));
 assert(!html.includes('data-manage-booking="icloud"'));
});

test('admin restores its last section and calendar while explicit links and the agenda app keep their own navigation',async()=>{
 const {readAdminNavigation,saveAdminNavigation}=await import('../public/admin-navigation.js');
 const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)},today='2026-12-01',views=['overview','bookings','finance'];
 saveAdminNavigation('admin',{view:'bookings',agendaDate:'2027-02-09',agendaMode:'list'},storage);
 assert.deepEqual(readAdminNavigation('admin',views,'',today,storage),{view:'bookings',agendaDate:'2027-02-09',agendaMode:'list'});
 assert.equal(readAdminNavigation('admin',views,'#finance',today,storage).view,'finance');
 assert.deepEqual(readAdminNavigation('agenda',['bookings','schedule'],'',today,storage),{view:'bookings',agendaDate:today,agendaMode:'calendar'});
 saveAdminNavigation('admin',{view:'finance',agendaDate:'2027-02-30',agendaMode:'invalid'},storage);
 assert.deepEqual(readAdminNavigation('admin',views,'#invalid',today,storage),{view:'finance',agendaDate:today,agendaMode:'calendar'});
 const blocked={getItem(){throw Error('Storage unavailable')},setItem(){throw Error('Storage unavailable')}};
 assert.doesNotThrow(()=>saveAdminNavigation('admin',{view:'bookings'},blocked));
 assert.equal(readAdminNavigation('admin',views,'#bookings',today,blocked).view,'bookings');
 values.set('admin','bad json');assert.equal(readAdminNavigation('admin',views,'',today,storage).view,'overview');
});

test('cancelled appointments disappear from both month and daily calendar, including multi-day continuations',()=>{
 const row={id:'cancelled-test',date:'2026-12-09',time:'09:00',duration:2000,status:'cancelled',name:'Cancelled only',service:model.bookingServices[0].id};
 for(const day of ['2026-12-09','2026-12-10']){
  const html=bookingCalendar([row],day,'2026-12-01',x=>x);
  assert(!html.includes('Cancelled only'));assert(!html.includes('data-manage-booking="cancelled-test"'));assert(html.includes('No hay citas para este día.'));
 }
 assert.equal(row.status,'cancelled');
});

test('salon catalogue edits affect multi-service durations, archive preserves old bookings and owner overrides remain free',async()=>{
 const f=fixture();const first=model.bookingServices[0].id,second=model.bookingServices[1].id;
 let selection=await f.resolveServices([first,second]);assert.equal(selection.duration,90);assert.equal(selection.id,first+'|'+second);assert(selection.label.includes('Corte de hombre'));
 const catalogue=await f.salonServices(true),row=catalogue.find(s=>s.id===second);await f.putSalonService(second,{...row,duration:22,revision:row.revision},'owner');selection=await f.resolveServices([first,second]);assert.equal(selection.duration,82);
 const day=model.addDays(model.today(),190),booking=await f.createAppointment({services:[first,second],date:day,time:'06:07',duration:2000,status:'confirmed'},'owner');assert.equal((await f.one('SELECT service FROM bookings WHERE id=?',[booking.id])).service,selection.id);
 const current=(await f.salonServices(true)).find(s=>s.id===second);await f.putSalonService(second,{action:'archive',revision:current.revision},'owner');await assert.rejects(f.resolveServices([second]));
 assert((await f.salonServiceTitle(selection.id)).includes(row.name));assert.equal((await f.resolveServices([first,second],true,selection.id)).id,selection.id);
 const extra=await f.putSalonService(undefined,{name:'Prueba servicio',group:'brows',duration:null,bookable:false},'owner');assert(!(await f.resolveServices([extra.id],true)).duration);await assert.rejects(f.resolveServices([extra.id]));
 await f.changeBooking(booking.id,{action:'reschedule',date:model.addDays(day,3),time:'08:09',duration:1,services:[first,second],expectedDate:day,expectedTime:'06:07'},'owner',false);assert.equal((await f.one('SELECT duration FROM bookings WHERE id=?',[booking.id])).duration,1);f.db.close();
});

test('completed appointments can move and change status while their recorded income is preserved',async()=>{
 const f=fixture(),date=model.addDays(model.today(),180),b=await f.createAppointment({service:model.bookingServices[0].id,date,time:'09:00',duration:60,status:'confirmed'},'owner');
 await f.changeBooking(b.id,{action:'complete'},'owner',false);await f.changeBooking(b.id,{action:'pay',date,paidCents:3000},'owner',false);
 await f.changeBooking(b.id,{action:'reschedule',date:model.addDays(date,1),time:'10:15',duration:1,expectedDate:date,expectedTime:'09:00'},'owner',false);
 let row=await f.one('SELECT * FROM bookings WHERE id=?',[b.id]);assert.equal(row.status,'completed');assert.equal(row.time,'10:15');assert.equal(row.paid_cents,3000);assert.equal((await f.all('SELECT * FROM incomes')).length,1);
 const html=bookingCalendar([{...row,service:row.service,name:'Done',date:row.date,time:row.time}],row.date,row.date,x=>x);assert.match(html,/data-manage-booking="[^"]+"\s+draggable="true"/);
 await f.changeBooking(b.id,{action:'status',status:'confirmed'},'owner',false);await f.changeBooking(b.id,{action:'cancel'},'owner',false);row=await f.one('SELECT * FROM bookings WHERE id=?',[b.id]);assert.equal(row.status,'cancelled');assert.equal(row.paid_cents,3000);assert.equal((await f.all('SELECT * FROM incomes')).length,1);f.db.close();
});
