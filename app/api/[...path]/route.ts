import {ensureBookingNotes} from '../../../lib/booking-notes';
import {checkoutPublicConfiguration,createCheckoutSession} from '../../../lib/stripe-checkout';
import {visitList,putVisit} from '../../../lib/visits';
import {stripeConfiguration,checkStripeConnection} from '../../../lib/stripe-config';
import {salonServices,resolveServices,putSalonService} from '../../../lib/salon-services';
import {shopAPI} from '../../../lib/shop';
import {ensureICloud,icloudBusy,icloudStatus,icloudAction} from '../../../lib/icloud';
import {calendarFeed,secretHash} from '../../../lib/calendar-feed';
import {pushPublicKey,savePush,testPush,pushQueueStmt} from '../../../lib/push';
import {beautyAPI} from '../../../lib/beauty';
import {env,waitUntil} from 'cloudflare:workers';
import{InputError,text,required,cents,date,email,expenseTotals,sniffFile,quantity}from'../../../lib/accounting';
import{admin,sameOrigin,database,stmt,all,one,auditStmt,camel,now,id,revisionBatch,calendarVersion,calendarBatch}from'../../../lib/store';
// @ts-ignore Shared pure scheduling rules; no browser APIs are called by these functions.
import{initial,services,serviceLabel,bookingServices,slots,conflicts,validHours,min,today}from'../../../public/model.js';
import {putIncome} from '../../../lib/incomes';
import {createAppointment} from '../../../lib/create-appointment';
import {changeBooking} from '../../../lib/booking-actions';
import {handleTelegramWebhook} from '../../../lib/telegram-webhook';
import {notificationStmt,flushNotifications} from '../../../lib/notifications';
import {handleWhatsAppWebhook} from '../../../lib/whatsapp-webhook';
import {whatsappStatus,beginWhatsAppPair,connectWhatsApp,selectNotificationChannel,setting,flushWhatsApp} from '../../../lib/whatsapp';
import {WhatsAppError} from '../../../lib/whatsapp-core';
import {TelegramError} from '../../../lib/telegram-core';
import {flushTelegram,telegramStatus,beginTelegramPair,connectTelegram,enableTelegramWebhook} from '../../../lib/telegram';
export const dynamic='force-dynamic';
const json=(data:any,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const resources=['clients','suppliers','materials','expenses','incomes','orders'];
async function schedule(){const s=await one("SELECT value FROM settings WHERE key='schedule'");return s?JSON.parse(s.value):{week:initial().week,exceptions:{}}}
async function bookingData(includeNotes=false,key?:string){
 if(includeNotes)await ensureBookingNotes();
 const notesColumn=includeNotes?",COALESCE(n.notes,'') AS notes":"";
 const notesJoin=includeNotes?' LEFT JOIN booking_notes n ON n.booking_id=b.id':'';
 const rows=await all(`SELECT b.*,c.first_name,c.last_name,c.phone,c.email${notesColumn} FROM bookings b JOIN clients c ON c.id=b.client_id${notesJoin}${key?' WHERE b.id=?':''}`,key?[key]:[]);
 return rows.map(x=>({...camel(x),name:[x.first_name,x.last_name].filter(Boolean).join(' ')||'Sin nombre',price:x.price_confirmed?x.price_cents/100:null,paid:x.paid_cents/100}));
}
async function schedulingState(includeNotes=false){
 const [hours,bookings,busy]=await Promise.all([schedule(),bookingData(includeNotes),icloudBusy()]);
 return {...hours,bookings,busy};
}
async function reference(table:string,key:any,allowArchived=false){if(!key)return null;const r=await one(`SELECT * FROM ${table} WHERE id=?`,[required(key,'ID',80)]);if(!r||(!allowArchived&&r.archived))throw new InputError('El registro vinculado no existe o está archivado.');return r}
async function historicalShopExpenses(){
 // Preserve each allocated supplier expense once, alongside the salon expenses.
 const rows=await all("SELECT id,date,category,description,amount_cents AS total_cents,document_number AS invoice_number,archived,payment_status,CASE WHEN payment_status='paid' THEN COALESCE(NULLIF(paid_date,''),date) ELSE '' END AS paid_date FROM shop_expenses ORDER BY date DESC");
 return rows.map(camel);
}
async function state(){
 let stage="servicios";
 try {
 // Keep D1 initialization and registry reads within the Worker's connection budget.
 const services=await salonServices(true);
 stage="agenda";
 const agenda=await schedulingState(true);
 stage="iCloud";
 const icloud=await icloudStatus();
 stage="registros";
 const registry=await database().batch([
  ...resources.map(table=>stmt(`SELECT * FROM ${table} ORDER BY created_at DESC`)),
  stmt('SELECT * FROM order_lines'),
  stmt('SELECT * FROM documents ORDER BY created_at DESC')
 ]);
 const tables=resources.map((table,index)=>[table,registry[index].results.map(camel)]);
 const lines=registry[resources.length].results;
 const documents=registry[resources.length+1].results;
 stage="fichas";
 const visits=await visitList();
 stage="Telegram";
 const telegram=await telegramStatus();
 stage="WhatsApp";
 const whatsapp=await whatsappStatus();
 stage="canales";
 const channel=await setting('notifications_channel');
 const shopExpenseHistory=await historicalShopExpenses().catch(()=>null);
 stage="resumen";
 const result:any={...Object.fromEntries(tables),salonServices:services,...agenda,icloud,shopExpenseHistory,version:2,backend:'d1',mode:import.meta.env.DEV?'local':'cloudflare'};
 const byOrder=new Map<string,any[]>();
 for(const raw of lines){const line=camel(raw);const group=byOrder.get(line.orderId)||[];group.push(line);byOrder.set(line.orderId,group)}
 for(const order of result.orders)order.lines=byOrder.get(order.id)||[];
 result.documents=documents.map(x=>{const c=camel(x);delete c.objectKey;return c});
 stage="Stripe";
 result.visits=visits;result.stripe=stripeConfiguration();result.telegram=telegram;result.whatsapp=whatsapp;result.notificationChannel=channel||'telegram';
 result.expenses=result.expenses.map((x:any)=>({...x,amount:x.paymentStatus==='paid'?x.totalCents/100:0}));return result
 } catch(error) {
  if(error instanceof InputError)throw error;
  const message=error instanceof Error?error.message:'';
  const code=/too many|limit exceeded/i.test(message)?'Límite de consultas':/different request|I\/O context/i.test(message)?'Contexto de sesión':/no such table|no such column/i.test(message)?'Esquema de datos':/D1_ERROR/i.test(message)?'Consulta D1':error instanceof ReferenceError?'Referencia de servidor':error instanceof TypeError?'Tipo de dato':'Error de servidor';
  throw new InputError(`No se pudo cargar la administración (${stage} · ${code}).`,503);
 }
}
async function dataFor(table:string,b:any,old:any){
 if(table==='clients')return {first_name:text(b.firstName,100),last_name:text(b.lastName,100),phone:text(b.phone,30),email:email(b.email),nif:text(b.nif,30),address:text(b.address,500),notes:text(b.notes,3000)};
 if(table==='suppliers')return {name:required(b.name,'Proveedor',180),nif:text(b.nif,30),phone:text(b.phone,30),email:email(b.email),address:text(b.address,500),contact:text(b.contact,150),notes:text(b.notes,3000)};
 if(table==='materials'){await reference('suppliers',b.supplierId,old?.supplier_id===b.supplierId);return {name:required(b.name,'Material',180),sku:text(b.sku,80),brand:text(b.brand,100),unit:required(b.unit,'Unidad',30),price_cents:cents(b.priceCents),supplier_id:b.supplierId||null,notes:text(b.notes,3000)}}
 if(table==='expenses'){
 const material=await reference('materials',b.materialId,old?.material_id===b.materialId),supplier=await reference('suppliers',b.supplierId,old?.supplier_id===b.supplierId);await reference('orders',b.orderId,true);const sums=expenseTotals(b.quantity,b.priceCents,b.taxCents);const status=b.paymentStatus;if(!['paid','unpaid'].includes(status))throw new InputError('Selecciona el estado de pago.');const reason=old?required(b.correctionReason,'Motivo de la corrección',1000):'';
 return {date:date(b.date),category:required(b.category,'Categoría',100),description:required(b.description,'Descripción',1000),material_id:b.materialId||null,supplier_id:b.supplierId||null,order_id:b.orderId||null,material_snapshot:material?.name||text(b.description,1000),supplier_snapshot:supplier?.name||'',quantity:sums.quantity,unit:required(b.unit,'Unidad',30),price_cents:sums.priceCents,net_cents:sums.netCents,tax_cents:sums.taxCents,total_cents:sums.totalCents,invoice_number:text(b.invoiceNumber,100),payment_status:status,paid_date:status==='paid'&&b.paidDate?date(b.paidDate):'',correction_reason:reason};}
 throw new InputError('Tipo de registro desconocido.')
}
async function putResource(table:string,key:string|undefined,b:any,actor:string){
 if(table==='incomes')return putIncome(key,b,actor);
 const old=key?await one(`SELECT * FROM ${table} WHERE id=?`,[key]):null;if(key&&!old)throw new InputError('No se ha encontrado el registro.',404);if(old&&b.revision!==old.revision)throw new InputError('El registro ha cambiado en otra ventana. Actualiza la página.',409);
 if(b.action==='archive'||b.action==='restore'){if(!old)throw new InputError('No se ha encontrado el registro.',404);const archived=b.action==='archive'?1:0;if(table==='expenses')required(b.correctionReason,'Motivo de archivo',1000);await revisionBatch(table,key!,old.revision,[stmt(`UPDATE ${table} SET archived=?,revision=revision+1,updated_at=? WHERE id=?`,[archived,now(),key]),auditStmt(actor,table,key!,b.action,old,{archived,reason:b.correctionReason||''})]);return {id:key}}
 if(table==='orders')return putOrder(key,b,actor,old);
 const data=await dataFor(table,b,old);const recordId=key||id();const values:any={...data,updated_at:now()};if(!old){values.id=recordId;values.created_at=values.updated_at}const fields=Object.keys(values);const query=old?stmt(`UPDATE ${table} SET ${fields.map(k=>k+'=?').join(',')},revision=revision+1 WHERE id=?`,[...Object.values(values),recordId]):stmt(`INSERT INTO ${table}(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`,Object.values(values));const commands=[query,auditStmt(actor,table,recordId,old?'update':'create',old,values)];if(old)await revisionBatch(table,recordId,old.revision,commands);else await database().batch(commands);
 return table==='clients'&&old
  ? {id:recordId,client:camel({...old,...values,revision:old.revision+1})}
  : {id:recordId};
}
async function putOrder(key:string|undefined,b:any,actor:string,old:any){
 const supplier=await reference('suppliers',b.supplierId,old?.supplier_id===b.supplierId);if(!supplier)throw new InputError('Selecciona un proveedor.');const status=b.status||'draft';if(!['draft','ordered','received','cancelled'].includes(status))throw new InputError('Estado del pedido no válido.');if(old&&old.status!=='draft'&&b.action!=='status')throw new InputError('El contenido del pedido está fijado. Solo puedes cambiar su estado.');
 if(old&&b.action==='status'){if(old.status!=='draft'&&status==='draft')throw new InputError('Un pedido preparado no puede volver a borrador. Crea un pedido nuevo.');await revisionBatch('orders',key!,old.revision,[stmt('UPDATE orders SET status=?,revision=revision+1,updated_at=? WHERE id=?',[status,now(),key]),auditStmt(actor,'orders',key!,'status',old,{status})]);return {id:key}}
 if(!Array.isArray(b.lines)||b.lines.length<1||b.lines.length>100)throw new InputError('Añade entre 1 y 100 artículos.');let lines:any[]=[];for(const l of b.lines){const m=await reference('materials',l.materialId);if(!m)throw new InputError('Selecciona un material.');const qty=quantity(l.quantity),price=cents(l.priceCents);lines.push({id:id(),materialId:m.id,name:m.name,unit:m.unit,quantity:qty,priceCents:price,totalCents:cents(Math.round(qty*price))})}const total=cents(lines.reduce((a,l)=>a+l.totalCents,0)),recordId=key||id(),stamp=now();const commands:any[]=[];if(old){commands.push(stmt('UPDATE orders SET date=?,supplier_id=?,supplier_snapshot=?,status=?,notes=?,total_cents=?,updated_at=?,revision=revision+1 WHERE id=?',[date(b.date),supplier.id,JSON.stringify(camel(supplier)),status,text(b.notes,3000),total,stamp,recordId]),stmt('DELETE FROM order_lines WHERE order_id=?',[recordId]))}else commands.push(stmt('INSERT INTO orders(id,created_at,updated_at,reference,date,supplier_id,supplier_snapshot,status,notes,total_cents) VALUES(?,?,?,?,?,?,?,?,?,?)',[recordId,stamp,stamp,'PO-'+stamp.slice(0,10).replaceAll('-','')+'-'+recordId.slice(0,8).toUpperCase(),date(b.date),supplier.id,JSON.stringify(camel(supplier)),status,text(b.notes,3000),total]));for(const l of lines)commands.push(stmt('INSERT INTO order_lines(id,order_id,material_id,name,unit,quantity,price_cents,total_cents) VALUES(?,?,?,?,?,?,?,?)',[l.id,recordId,l.materialId,l.name,l.unit,l.quantity,l.priceCents,l.totalCents]));commands.push(auditStmt(actor,'orders',recordId,old?'update':'create',old,{...b,lines,totalCents:total}));if(old)await revisionBatch('orders',recordId,old.revision,commands);else await database().batch(commands);return {id:recordId}
}
async function upload(request:Request,actor:string){
 if(Number(request.headers.get('content-length'))>11*1024*1024)throw new InputError('El archivo supera los 10 MB.',413);if(!env.BUCKET)throw new InputError('El almacenamiento R2 no está conectado.',503);const form=await request.formData(),file=form.get('file');if(!(file instanceof File)||file.size===0||file.size>10*1024*1024)throw new InputError('Añade un archivo de hasta 10 MB.');const bytes=new Uint8Array(await file.arrayBuffer()),mime=sniffFile(bytes),entityType=text(form.get('entityType'),30)||'general',entityId=text(form.get('entityId'),80);if(!['expenses','incomes','suppliers','clients','orders','general'].includes(entityType))throw new InputError('Vínculo del documento no válido.');if(entityType!=='general'){if(!entityId)throw new InputError('Selecciona el registro vinculado.');await reference(entityType,entityId,true)}
 const kind=required(form.get('kind'),'Tipo de documento',30);if(!['invoice_received','invoice_issued','receipt','contract','photo','other'].includes(kind))throw new InputError('Tipo de documento no válido.');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');const recordId=id(),objectKey='documents/'+recordId,stamp=now(),filename=required(file.name,'Nombre del archivo',250).replace(/[\r\n\u0000]/g,'');const values=[recordId,stamp,stamp,entityType,entityId,kind,text(form.get('number'),100),date(form.get('date')),filename,mime,file.size,hash,objectKey,text(form.get('notes'),3000)];await env.BUCKET.put(objectKey,bytes,{httpMetadata:{contentType:mime},customMetadata:{sha256:hash}});try{await database().batch([stmt('INSERT INTO documents(id,created_at,updated_at,entity_type,entity_id,kind,number,date,name,mime,size,sha256,object_key,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',values),auditStmt(actor,'documents',recordId,'upload',null,{entityType,entityId,name:filename,sha256:hash,size:file.size})])}catch(e){await env.BUCKET.delete(objectKey);throw e}return {id:recordId}
}
async function handler(request:Request){
 const pathname=new URL(request.url).pathname;
 if(/^\/api\/shop(?:\/|$)/.test(pathname))return json({error:'Tienda no disponible.'},404);
 if(/^\/api\/admin\/shop(?:\/|$)/.test(pathname))return shopAPI(request);
 if(new URL(request.url).pathname.startsWith('/api/beauty/'))return beautyAPI(request);
 const u=new URL(request.url),parts=u.pathname.replace(/^\/api\/?/,'').split('/').filter(Boolean),[type,key,action]=parts[0]==='admin'?parts.slice(1):parts;const isAdminPath=parts[0]==='admin';const method=request.method;if(method!=='GET')sameOrigin(request);
 if(!isAdminPath&&method==='POST'&&type==='whatsapp'&&key==='webhook')return await handleWhatsAppWebhook(request);
 if(!isAdminPath&&method==='POST'&&type==='telegram'&&key==='webhook')return await handleTelegramWebhook(request);
 if(!isAdminPath&&method==='GET'&&type==='calendar'&&key){
  const token=key.replace(/\.ics$/,'');if(!/^[a-f0-9]{64}$/.test(token))throw new InputError('Calendario no disponible.',404);
  const saved=await one("SELECT value FROM settings WHERE key='calendar_feed_hash'");if(!saved||saved.value!==await secretHash(token))throw new InputError('Calendario no disponible.',404);
  const rows=await bookingData(),version=Number(await calendarVersion());const changes=await all("SELECT entity_id,MAX(at) AS modified FROM audit_log WHERE entity_type='bookings' GROUP BY entity_id");const modified=new Map(changes.map(r=>[r.entity_id,r.modified]));for(const row of rows)row.modified=modified.get(row.id)||row.createdAt;
  const catalogue=await salonServices(true);const feed=calendarFeed(rows,version,(key:string)=>key.split('|').map(id=>{const s=catalogue.find((s:any)=>s.id===id);return s?serviceLabel(s):id;}).join(' + '));
  return new Response(feed,{headers:{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
 }
 if(!isAdminPath&&method==='GET'&&type==='availability'){await ensureICloud(true);const s=await schedulingState();return json({salonServices:await salonServices(),mode:import.meta.env.DEV?'local':'cloudflare',week:s.week,exceptions:s.exceptions,busy:s.busy.map((b:any)=>({date:b.date,time:b.time,duration:b.duration,external:true})),bookings:s.bookings.filter((b:any)=>b.status!=='cancelled').map((b:any)=>({date:b.date,time:b.time,duration:b.duration,status:b.status}))})}
 if(!isAdminPath&&method==='POST'&&type==='bookings'&&!key){const b:any=await request.json(),service=await resolveServices(b.services||b.service);const day=date(b.date),time=required(b.time,'Hora',5),firstName=required(b.firstName||b.name,'Nombre',100),lastName=text(b.lastName,100),phone=required(b.phone,'Teléfono',30),mail=email(b.email);if(!/^[+0-9 ()-]{6,30}$/.test(phone))throw new InputError('Revisa el teléfono.');await ensureICloud(true);const version=await calendarVersion();const s=await schedulingState();if(!slots(s,day,service).includes(time))throw new InputError('Este horario ya está ocupado. Elige otro.',409);const matches=(await all('SELECT id,first_name,last_name,phone FROM clients WHERE archived=0')).filter((c:any)=>c.phone.replace(/\D/g,'')===phone.replace(/\D/g,'')&&c.first_name.trim().toLowerCase()===firstName.toLowerCase()&&c.last_name.trim().toLowerCase()===lastName.toLowerCase());const existing=matches.length===1?matches[0]:null;const stamp=now(),recordId=id(),clientId=existing?.id||id();const commands=[...(!existing?[stmt('INSERT INTO clients(id,created_at,updated_at,first_name,last_name,phone,email) VALUES(?,?,?,?,?,?,?)',[clientId,stamp,stamp,firstName,lastName,phone,mail])]:[]),stmt('INSERT INTO bookings(id,client_id,date,time,service,duration,price_cents,price_confirmed,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[recordId,clientId,day,time,service.id,service.duration,0,0,'pending',stamp])];for(let n=min(time);n<min(time)+service.duration+15;n++)commands.push(stmt('INSERT INTO booking_minutes(key,booking_id) VALUES(?,?)',[day+'|'+n,recordId]));commands.push(pushQueueStmt('request',recordId,day,time));commands.push(notificationStmt(recordId,'request',day,time,service.id,false,service.duration,service.label));commands.push(auditStmt('booking-form','bookings',recordId,'create',null,{date:day,time,service:service.id}));try{await calendarBatch(version,commands)}catch(e){if(String(e).includes('UNIQUE'))throw new InputError('Este horario ya está ocupado. Elige otro.',409);throw e}try{await flushNotifications(1)}catch{}return json({id:recordId,date:day,time,service:service.id,status:'pending'},201)}
 if(!isAdminPath)throw new InputError('Ruta no encontrada.',404);const actor=await admin(request);
 if(type==='checkout-config'&&method==='GET')return json(checkoutPublicConfiguration());
 if(type==='create-checkout-session'&&method==='POST')return json(await createCheckoutSession(await request.json(),u.origin));
 if(type==='stripe'){if(method==='GET')return json(stripeConfiguration());if(method==='POST')return json(await checkStripeConnection());}
 if(type==='visits'){if(method==='GET')return json(await visitList());if(['POST','PUT'].includes(method))return json(await putVisit(key,await request.json(),actor));}
 if(type==='services'){if(method==='GET')return json(await salonServices(true));if(['POST','PUT'].includes(method))return json(await putSalonService(key,await request.json(),actor));}
 if(type==='icloud'){if(method==='GET'){await ensureICloud();return json(await icloudStatus());}if(method==='POST')return json(await icloudAction(await request.json(),actor));}
 if(type==='calendar-link'){
  if(method==='GET')return json({active:!!await one("SELECT key FROM settings WHERE key='calendar_feed_hash'")});
  if(method==='POST'){const b:any=await request.json();if(b.action==='disable'){await database().batch([stmt("DELETE FROM settings WHERE key='calendar_feed_hash'"),auditStmt(actor,'settings','calendar-feed','disable',null,{enabled:false})]);return json({active:false});}
   if(b.action!=='create')throw new InputError('Acción no válida.');
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(b=>b.toString(16).padStart(2,'0')).join('');
   await database().batch([stmt("INSERT INTO settings(key,value) VALUES('calendar_feed_hash',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[await secretHash(token)]),auditStmt(actor,'settings','calendar-feed','enable',null,{enabled:true})]);return json({active:true,url:u.origin+'/api/calendar/'+token+'.ics'});
  }
 }
 if(type==='push'){
  if(method==='GET')return json({publicKey:await pushPublicKey()});
  if(method==='POST'){const b:any=await request.json();if(key==='test')return json(await testPush(required(b.endpoint,'Dispositivo',3000)));return json(await savePush(b));}
 }
 if(type==='whatsapp'&&method==='POST'){if(key==='pair'){const b:any=await request.json();return json(await beginWhatsAppPair(actor,b.authorized===true))}if(key==='connect')return json(await connectWhatsApp(actor));if(key==='retry'){await stmt("UPDATE notifications SET next_attempt_at=? WHERE channel='whatsapp' AND status='pending'",[now()]).run();return json(await flushWhatsApp(10))}}
 if(type==='notifications'&&key==='channel'&&method==='PUT'){const b:any=await request.json();return json(await selectNotificationChannel(b.channel,actor))}
 if(type==='telegram'&&method==='POST'){if(key==='pair')return json(await beginTelegramPair(actor));if(key==='connect')return json(await connectTelegram(actor));if(key==='webhook')return json(await enableTelegramWebhook(actor));if(key==='retry'){const status=await telegramStatus();if(!status.tokenSet||!status.connected)throw new InputError('Vincula primero el bot y el grupo.',503);await stmt("UPDATE notifications SET next_attempt_at=? WHERE status='pending' AND channel='telegram'",[now()]).run();return json(await flushTelegram(10))}}
 if(method==='POST'&&type==='bookings'&&!key)return json(await createAppointment(await request.json(),actor),201);
 if(method==='GET'&&['agenda','state'].includes(type))await ensureICloud();
 if(method==='GET'&&type==='agenda')return json({salonServices:await salonServices(true),...await schedulingState(true),icloud:await icloudStatus(),clients:(await all('SELECT * FROM clients ORDER BY first_name')).map(camel),mode:import.meta.env.DEV?'local':'cloudflare',incomes:[],visits:await visitList(),materials:(await all('SELECT * FROM materials ORDER BY name')).map(camel)});
 if(method==='GET'&&type==='state')return json(await state());
 if(method==='GET'&&type==='audit')return json((await all('SELECT * FROM audit_log ORDER BY at DESC LIMIT 10000')).map(camel));
 if(method==='GET'&&type==='documents'&&key){const d=await one('SELECT * FROM documents WHERE id=?',[key]);if(!d)throw new InputError('No se ha encontrado el documento.',404);const object=await env.BUCKET?.get(d.object_key);if(!object)throw new InputError('No se ha encontrado el archivo en el almacenamiento.',404);return new Response(object.body,{headers:{'Content-Type':d.mime,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; sandbox"}})}
 if(method==='POST'&&type==='documents')return json(await upload(request,actor),201);
 if(method==='PUT'&&type==='documents'&&key){const old=await one('SELECT * FROM documents WHERE id=?',[key]);if(!old)throw new InputError('No se ha encontrado el documento.',404);const b:any=await request.json();if(b.revision!==old.revision)throw new InputError('El documento ha cambiado en otra ventana.',409);if(['archive','restore'].includes(b.action)){await revisionBatch('documents',key,old.revision,[stmt('UPDATE documents SET archived=?,revision=revision+1,updated_at=? WHERE id=?',[b.action==='archive'?1:0,now(),key]),auditStmt(actor,'documents',key,b.action,old,{reason:text(b.correctionReason,1000)})]);return json({id:key})}if(!['invoice_received','invoice_issued','receipt','contract','photo','other'].includes(b.kind))throw new InputError('Tipo de documento no válido.');const meta={kind:required(b.kind,'Tipo',30),number:text(b.number,100),date:date(b.date),notes:text(b.notes,3000)};await revisionBatch('documents',key,old.revision,[stmt('UPDATE documents SET kind=?,number=?,date=?,notes=?,revision=revision+1,updated_at=? WHERE id=?',[meta.kind,meta.number,meta.date,meta.notes,now(),key]),auditStmt(actor,'documents',key,'metadata',old,meta)]);return json({id:key})}
 if((method==='POST'||method==='PUT')&&resources.includes(type)){const b:any=await request.json();if(method==='PUT'&&!key)throw new InputError('Falta el ID.');return json(await putResource(type,key,b,actor),method==='POST'?201:200)}
 if(method==='PUT'&&type==='schedule'){const version=await calendarVersion();const b:any=await request.json();if(!Array.isArray(b.week)||b.week.length!==7||b.week.some((c:any)=>!validHours(c)))throw new InputError('Revisa el horario semanal.');if(!b.exceptions||typeof b.exceptions!=='object'||Object.keys(b.exceptions).length>1000)throw new InputError('Excepciones no válidas.');for(const [d,c]of Object.entries(b.exceptions)){date(d);if(!validHours(c))throw new InputError('Revisa las horas de la excepción.')}const old=await schedule(),s={...b,bookings:await bookingData()};const existingConflicts=new Set(conflicts({...old,bookings:s.bookings}).map((booking:any)=>booking.id));const affected=conflicts(s).filter((booking:any)=>!existingConflicts.has(booking.id));if(affected.length)throw new InputError(`El nuevo horario afecta a ${affected.length} citas. Ajusta las horas o cancela esas citas primero.`,409);await calendarBatch(version,[stmt("INSERT INTO settings(key,value) VALUES('schedule',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[JSON.stringify({week:b.week,exceptions:b.exceptions})]),auditStmt(actor,'settings','schedule','update',old,b)]);return json({ok:true})}
 if(method==='PUT'&&type==='bookings'&&key){
  const body:any=await request.json();
  if(!body.inline)return json(await changeBooking(key,body,actor));
  await changeBooking(key,body,actor,false);
  if(['confirm','reschedule','cancel'].includes(body.action))waitUntil(flushNotifications(1));
  const [booking]=await bookingData(true,key);
  return json({id:key,booking});
 }
 throw new InputError('Ruta no encontrada.',404)
}
async function safe(r:Request){try{return await handler(r)}catch(e:any){if(e instanceof TelegramError||e instanceof WhatsAppError)return json({error:e.message},503);console.error(e instanceof InputError?e.message:e);return json({error:e instanceof InputError?e.message:'No se ha podido completar la operación. Los datos no se han guardado.'},e instanceof InputError?e.status:500)}}
export const GET=safe;export const POST=safe;export const PUT=safe;
