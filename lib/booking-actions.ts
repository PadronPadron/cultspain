import {ensureBookingNotes} from './booking-notes';
import {resolveServices,salonServiceTitle} from './salon-services';
import {pushQueueStmt} from './push';
import {InputError,text,required,cents,date} from './accounting';
import {calendarVersion,one,stmt,calendarBatch,auditStmt,all,id,now} from './store';
import {notificationStmt,flushNotifications} from './notifications';
// @ts-ignore Shared scheduling rules.
import {bookingServices,adminTimeAvailable,bookingEnd,validBookingDuration,initial} from '../public/model.js';
async function schedulingState(){return {bookings:await all('SELECT id,date,time,duration,status FROM bookings')}}
export async function changeBooking(key:string,b:any,actor:string,notifyNow=true){
  if(b.notes!==undefined)await ensureBookingNotes();
  const version=await calendarVersion(),old=await one('SELECT * FROM bookings WHERE id=?',[key]);
  if(!old)throw new InputError('No se ha encontrado el registro.',404);
  if(b.expectedDate!==undefined&&(b.expectedDate!==old.date||b.expectedTime!==old.time)||b.expectedStatus!==undefined&&b.expectedStatus!==old.status)throw new InputError('La cita ha cambiado. Actualiza su estado antes de continuar.',409);
  if(b.expectedDuration!==undefined&&b.expectedDuration!==old.duration)throw new InputError('La duración de la cita ha cambiado. Actualiza la página.',409);
  if(b.expectedService!==undefined&&b.expectedService!==old.service)throw new InputError('El servicio ha cambiado. Actualiza la página.',409);
  const commands:any[]=[];b.reason=text(b.reason,1000);
  if(b.action==='reschedule'&&['pending','confirmed','completed'].includes(old.status)||b.action==='confirm'&&old.status==='pending'){
   if(b.action==='reschedule'&&(b.expectedDate!==old.date||b.expectedTime!==old.time))throw new InputError('La cita ha cambiado. Actualiza la página antes de moverla.',409);
   const duration=b.duration===undefined?old.duration:b.duration;
   if(!validBookingDuration(duration))throw new InputError('Introduce una duración de al menos un minuto, sin decimales.');
   b.duration=duration;
   const service=b.services===undefined&&b.service===undefined?old.service:(await resolveServices(b.services||b.service,true,old.service)).id;
   b.service=service;
   if(service!==old.service)commands.push(stmt("UPDATE notifications SET payload=json_set(payload,'$.serviceId',?) WHERE booking_id=? AND json_valid(payload) AND json_extract(payload,'$.serviceId') IS NULL",[old.service,key]),stmt('UPDATE bookings SET service=? WHERE id=?',[service,key]));
   const day=b.action==='reschedule'?date(b.date):old.date,time=b.action==='reschedule'?required(b.time,'Hora',5):old.time;
   if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new InputError('Introduce una hora válida.');
   if(!Number.isFinite(bookingEnd(day,time,duration).getTime()))throw new InputError('La fecha de fin está fuera del calendario.');
   const s=await schedulingState();
   if(!adminTimeAvailable(s,day,time,duration,old))throw new InputError('La hora no está disponible o se solapa con otra cita. Elige otra hora o ajusta la duración.',409);
   if(b.action==='reschedule'||duration!==old.duration){
    // Older sent notices did not record a duration. Snapshot it before changing
    // the appointment so those buttons cannot confirm a different time block.
    if(duration!==old.duration)commands.push(stmt("UPDATE notifications SET payload=json_set(payload,'$.duration',?) WHERE booking_id=? AND json_valid(payload) AND json_extract(payload,'$.duration') IS NULL",[old.duration,key]));
    commands.push(stmt('DELETE FROM booking_minutes WHERE booking_id=?',[key]),stmt('UPDATE bookings SET date=?,time=?,duration=? WHERE id=?',[day,time,duration,key]));
    // The version guard protects the interval in bookings without a row per minute.
   }
   if(b.action==='confirm')commands.push(stmt("UPDATE bookings SET status='confirmed' WHERE id=?",[key]));
  }
  else if(b.action==='notes'){}
  else if(b.action==='status'){
   if(!['pending','confirmed','completed','cancelled'].includes(b.status))throw new InputError('Selecciona un estado válido.');
   if(b.status===old.status)return {id:key};
   if(b.status!=='cancelled'){
    const s=await schedulingState();if(!adminTimeAvailable(s,old.date,old.time,old.duration,old))throw new InputError('Esta cita se solapa con otro horario ocupado. Cambia primero la fecha o la hora.',409);
   }
   commands.push(stmt('UPDATE bookings SET status=? WHERE id=?',[b.status,key]),stmt('DELETE FROM booking_minutes WHERE booking_id=?',[key]));
  }
  else if(b.action==='complete'&&old.status==='confirmed')commands.push(stmt("UPDATE bookings SET status='completed' WHERE id=?",[key]));
  else if(b.action==='cancel'&&['pending','confirmed','completed'].includes(old.status))commands.push(stmt("UPDATE bookings SET status='cancelled' WHERE id=?",[key]),stmt('DELETE FROM booking_minutes WHERE booking_id=?',[key]));
  else if(b.action==='pay'&&old.status==='completed'&&old.paid_cents===0){if(await one('SELECT id FROM incomes WHERE booking_id=?',[key]))throw new InputError('La cita ya tiene un cobro registrado. Edita o restaura ese ingreso en Finanzas.',409);const amount=cents(b.paidCents);if(amount===0)throw new InputError('Introduce el importe realmente recibido.');commands.push(stmt('UPDATE bookings SET price_cents=?,price_confirmed=1,paid_cents=?,paid_date=? WHERE id=?',[amount,amount,date(b.date),key]),stmt("INSERT INTO incomes(id,created_at,updated_at,date,category,description,client_id,booking_id,amount_cents,payment_method) VALUES(?,?,?,?,?,?,?,?,?,?)",[id(),now(),now(),date(b.date),'Servicios','Cobro de cita',old.client_id,key,amount,'other']));}
  else throw new InputError('Esta acción ya se ha realizado o no está disponible.',409);
  if(b.notes!==undefined){
   const previous=await one('SELECT notes FROM booking_notes WHERE booking_id=?',[key]);
   if(b.expectedNotes!==undefined&&b.expectedNotes!==(previous?.notes||''))throw new InputError('La nota ha cambiado. Actualiza la página.',409);
   commands.push(stmt('INSERT INTO booking_notes(booking_id,notes) VALUES(?,?) ON CONFLICT(booking_id) DO UPDATE SET notes=excluded.notes',[key,text(b.notes,3000)]));
  }
  if(['confirm','reschedule','cancel'].includes(b.action))commands.push(notificationStmt(key,b.action,b.action==='reschedule'?b.date:old.date,b.action==='reschedule'?b.time:old.time,b.service||old.service,old.status==='pending'&&b.action==='reschedule',b.action==='cancel'?old.duration:b.duration,await salonServiceTitle(b.service||old.service)));
  if(['confirm','reschedule','cancel'].includes(b.action))commands.push(pushQueueStmt(b.action,key,b.action==='reschedule'?b.date:old.date,b.action==='reschedule'?b.time:old.time));
  commands.push(auditStmt(actor,'bookings',key,b.action,old,b));
  try{await calendarBatch(version,commands)}catch(e){if(String(e).includes('UNIQUE'))throw new InputError('Este horario ya está ocupado. Elige otro.',409);throw e}
  if(notifyNow)try{await flushNotifications(1)}catch{}
  return {id:key}
}
