import{incomeMatchesMode,expenseTotalsForPeriod}from'./finance-modes.js';
import{scanFields,bindFinanceScan}from'./finance-scan.js';
import{bookingServices as defaultBookingServices,services as defaultServices,serviceGroups,serviceLabel,money,today,addDays,adminTimeAvailable,bookingEnd,validBookingDuration,validHours,escapeHTML as esc,calendarMinute,overlaps}from'./model.js';
import{zipFiles}from'./zip.js';
import { bookingCalendar, shiftBookingMonth } from './admin-calendar.js';
import { readAdminNavigation, saveAdminNavigation } from './admin-navigation.js';
let services=defaultServices,bookingServices=defaultBookingServices;
const appointmentApp=document.body.classList.contains('agenda-app');
const $=s=>document.querySelector(s),content=$('#admin-content'),dialog=$('#client-dialog');let refreshVersion=0,lastRefreshAt=0;let state,view=location.hash.slice(1)||(appointmentApp?'bookings':'overview'),search='',timer,includeArchived=false,from=today().slice(0,7)+'-01',to=today();
const labels={overview:'Resumen',bookings:'Citas',clients:'Clientes',finance:'Finanzas',materials:'Materiales',suppliers:'Proveedores',documents:'Documentos',services:'Servicios',schedule:'Horario'};
const navigationKey=appointmentApp?'cultspain.agenda.navigation.v1':'cultspain.admin.navigation.v1';
const navigation=readAdminNavigation(navigationKey,appointmentApp?['bookings','finance','schedule']:Object.keys(labels),location.hash,today());
view=navigation.view;
if(location.hash!=='#'+view)history.replaceState(null,'',location.pathname+location.search+'#'+view);
const title={overview:'Tu salón.<br>Todo bajo control.',bookings:'Cada cita.<br>En su momento.',clients:'Tus clientes.<br>Cada detalle cuenta.',finance:'Finanzas.<br>Ingresos y gastos en orden.',materials:'Tu catálogo.<br>Hasta el último matiz.',suppliers:'Proveedores.<br>Relaciones que suman.',orders:'Tus compras.<br>Todo en orden.',documents:'Documentos.<br>Siempre a mano.',services:'Servicios.<br>Tu carta, a tu medida.',schedule:'Tu ritmo.<br>Tus reglas.'};
const statuses={pending:'Pendiente de confirmar',confirmed:'Confirmada',completed:'Completada',cancelled:'Cancelado',draft:'Borrador',ordered:'Pedido preparado',received:'Recibido'};const kinds={invoice_received:'Factura recibida',invoice_issued:'Factura emitida',receipt:'Justificante de pago',contract:'Contrato',photo:'Foto / captura',other:'Otro'};
const paymentMethods={cash:'Efectivo',card:'Tarjeta',transfer:'Transferencia',other:'Otro / sin especificar'};
const fn=c=>[c.firstName,c.lastName].filter(Boolean).join(' ')||'Sin nombre',service=id=>{return String(id).split('|').map(key=>{const s=services.find(s=>s.id===key);return s?serviceLabel(s):key}).join(' + ')},eu=c=>money((c||0)/100),active=rows=>rows.filter(x=>includeArchived||!x.archived),options=(rows,field='name',value='')=>'<option value="">Sin seleccionar</option>'+rows.filter(r=>!r.archived||r.id===value).map(r=>`<option value="${r.id}" ${r.id===value?'selected':''}>${esc(typeof field==='function'?field(r):r[field])}${r.archived?' (archivado)':''}</option>`).join('');
async function api(path,method='GET',body){const r=await fetch('/api/admin/'+path,{method,headers:body instanceof FormData?{}:{'Content-Type':'application/json'},body:body?body instanceof FormData?body:JSON.stringify(body):undefined});if(!r.headers.get('content-type')?.includes('application/json'))throw Error('La sesión ha caducado. Recarga la aplicación para volver a entrar.');const data=await r.json();if(!r.ok)throw Error(data.error||'No se han podido guardar los datos.');return data}
function feedback(s){clearTimeout(timer);$('#admin-feedback').textContent=s;timer=setTimeout(()=>$('#admin-feedback').textContent='',6500)}
async function refresh(){const version=++refreshVersion;try{const next=await api(appointmentApp&&view!=='finance'?'agenda':'state');if(version!==refreshVersion)return;state=next;lastRefreshAt=Date.now();if(state.salonServices){services=state.salonServices;bookingServices=services.filter(s=>s.active);}render()}catch(e){if(version!==refreshVersion)return;content.innerHTML=`<div class="panel mini-panel"><h3>Base de datos no disponible</h3><p>${esc(e.message)}</p><button class="compact-button" id="retry">Reintentar</button></div>`;$('#retry').onclick=refresh}}
function switchView(v){view=labels[v]&&(!appointmentApp||['bookings','finance','schedule'].includes(v))?v:(appointmentApp?'bookings':'overview');search='';includeArchived=false;location.hash=view;render();if(appointmentApp&&view==='finance')void refresh();window.scrollTo({top:0,behavior:'instant'})}
function renderNavigation(){
 if(appointmentApp){
  const financeOpen=view==='finance';
  $('.admin-heading [data-create-booking]').hidden=financeOpen;
  $('#agenda-settings').hidden=view!=='schedule';
  document.body.classList.toggle('agenda-finance-open',financeOpen);
 }
 $('#admin-section').value=view;$('#admin-title').innerHTML=appointmentApp?labels[view]:title[view];$('#breadcrumb').textContent=labels[view];document.querySelectorAll('.sidebar [data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
}
function rememberNavigation(){saveAdminNavigation(navigationKey,{view,agendaDate,agendaMode});}
function render(){renderNavigation();rememberNavigation();if(appointmentApp&&view==='finance'&&!state?.expenses){content.innerHTML='<p role="status">Cargando finanzas…</p>';return;}if(!state)return;$('#session-mode').textContent=state.mode==='local'?'Modo local':'Sesión protegida · 1 mes';$('#logout-link').hidden=state.mode==='local';document.querySelector('.demo-pill').textContent=state.mode==='local'?'BASE LOCAL · D1 / R2':'CULT SPAIN · GESTIÓN';document.querySelector('.demo-note').textContent=state.mode==='local'?'Los datos se guardan en la base de este ordenador. Los servicios y horarios son de ejemplo. Sin pagos online.':'Servicios y horarios de ejemplo. Los datos y originales se guardan en Cloudflare. Sin pagos online.';({overview,bookings,clients:clientView,finance,materials:materialView,suppliers:supplierView,orders:orderView,documents:documentView,services:serviceView,schedule})[view]()}
function toolbar(name,sub,tools=''){return `<div class="table-toolbar"><div><h2>${name}</h2>${sub?`<p>${sub}</p>`:''}</div><div class="tools">${tools}</div></div>`}
function table(headers,rows,kind=''){return `<div class="table-scroll ${kind?'finance-table-scroll':''}" tabindex="0" role="region" aria-label="Tabla de registros"><table ${kind?`class="finance-record-table ${rows?'':'is-empty'}" data-record-type="${kind}"`: ''}><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${headers.length}" class="empty-table"><strong>Todavía no hay registros</strong>Añade el primer registro.</td></tr>`}</tbody></table></div>`}
const btn=(label,attr,cls='compact-button')=>`<button class="${cls}" ${attr}>${label}</button>`;
const kpi=(label,value,note,target,action='view')=>`<button class="kpi" data-${action}="${target}"><label>${label}</label><strong>${value}</strong><small>${note}</small></button>`;
function recordActions(type,r){return btn('Editar',`data-edit="${type}" data-id="${r.id}"`)+btn(r.archived?'Restaurar':'Archivar',`data-archive="${type}" data-id="${r.id}"`)}
function filterTools(type,label){return `<input id="search" aria-label="Buscar" placeholder="Buscar…" value="${esc(search)}">${btn(includeArchived?'Ocultar archivo':'Mostrar archivo','id="toggle-archive"')}${btn('+ '+label,`data-new="${type}"`)}`}
function bindFilters(){if($('#search'))$('#search').oninput=e=>{search=e.target.value;const pos=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(pos,pos)};if($('#toggle-archive'))$('#toggle-archive').onclick=()=>{includeArchived=!includeArchived;render()}}
const receiptFor=bookingId=>state.incomes.find(x=>x.bookingId===bookingId);
function receiptAction(b){const r=receiptFor(b.id);return r?btn(r.archived?'Revisar ingreso archivado':'Editar ingreso',`data-edit="incomes" data-id="${r.id}"`):btn('Registrar cobro',`data-new-income-booking="${b.id}"`)}
const matches=(...s)=>s.join(' ').toLowerCase().includes(search.toLowerCase());
function bookingTable(rows){if(appointmentApp)return table(['Fecha / hora','Cliente','Servicio','Estado','Acciones'],rows.map(b=>`<tr><td>${esc(b.date)}<small>${esc(b.time)} · ${b.duration} min</small></td><td>${esc(b.name)}<small>${esc(b.phone)}</small></td><td>${esc(service(b.service))}</td><td>${esc(statuses[b.status])}</td><td>${btn('Gestionar',`data-manage-booking="${b.id}"`)}</td></tr>`).join(''));return table(['Fecha / hora','Cliente','Servicio','Importe','Estado','Pagado','Acciones'],rows.map(b=>`<tr><td>${esc(b.date)}<small>${esc(b.time)}</small>${btn('Gestionar',`data-manage-booking="${b.id}"`,'compact-button mobile-booking-manage')}</td><td><button class="row-action" data-client="${b.clientId}">${esc(b.name)}</button><small>${esc(b.phone)}</small></td><td>${esc(service(b.service))}</td><td>${b.price===null?'Sin registrar':money(b.price)}</td><td><span class="status-tag ${b.status==='completed'?'done':''}">${statuses[b.status]}</span></td><td>${money(b.paid)}</td><td>${['pending','confirmed'].includes(b.status)?(b.status==='pending'?btn('Confirmar',`data-booking="confirm" data-id="${b.id}"`):'')+btn('Fecha / hora / duración',`data-booking="reschedule" data-id="${b.id}"`)+(b.status==='confirmed'?btn('Completar',`data-booking="complete" data-id="${b.id}"`):'')+btn(b.status==='pending'?'Rechazar':'Cancelar',`data-booking="cancel" data-id="${b.id}"`):btn('Gestionar',`data-manage-booking="${b.id}"`)+(b.status==='completed'?receiptAction(b):'')}</td></tr>`).join(''))}
function overview(){const paid=state.incomes.filter(x=>!x.archived).reduce((a,b)=>a+b.amountCents,0)/100,expense=state.expenses.filter(x=>!x.archived&&x.paymentStatus==='paid').reduce((a,b)=>a+b.totalCents,0),upcoming=state.bookings.filter(b=>['pending','confirmed'].includes(b.status)&&b.date>=today()).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));content.innerHTML=`<div class="kpi-grid">${kpi('Citas de hoy',state.bookings.filter(b=>b.date===today()&&b.status!=='cancelled').length,'Hora local del salón','bookings')}${kpi('Ingresos',money(paid),'Cobros registrados · todo el historial','finance')}${kpi('Gastos',eu(expense),'Pagados · todo el historial','finance')}${kpi('Saldo',eu(Math.round(paid*100)-expense),'Ingresos menos pagos · todo el historial','finance')}</div><section class="panel table-panel">${toolbar('Próximas citas','Agenda del salón',btn('Todas las citas ↗','data-view="bookings"'))}${bookingTable(upcoming.slice(0,6))}</section><div class="lower-grid"><section class="panel mini-panel"><p class="eyebrow">MATERIALES Y COMPRAS</p><h3>Tu catálogo, a tu medida.</h3><p>Añade tintes, tratamientos y consumibles. Vincúlalos a proveedores y utilízalos en gastos y pedidos.</p>${btn('Ver materiales ↗','data-view="materials"')}</section><section class="panel mini-panel"><p class="eyebrow">DOCUMENTOS</p><h3>Cada original, junto a su operación.</h3><p>Facturas, recibos, contratos y capturas se guardan fuera del navegador y se incluyen en la exportación para tu asesoría.</p>${btn('Ver documentos ↗','data-view="documents"')}</section></div>`}
let agendaDate = navigation.agendaDate;
let agendaMode = navigation.agendaMode;
function renderBookingResults() {
 rememberNavigation();
 const results = $('#booking-results');
 const focused = results.contains(document.activeElement) ? document.activeElement.id : '';
 const rows = state.bookings.filter(b => matches(b.name, b.phone, service(b.service)));
 results.classList.toggle('agenda-content', agendaMode === 'calendar');
 results.innerHTML = agendaMode === 'calendar'
  ? bookingCalendar([...rows,...(state.busy||[])], agendaDate, today(), service)
  : ((state.busy||[]).length?`<p class="settings-note">Los bloqueos de iCloud se muestran en la vista Calendario.</p>`:'')+bookingTable(rows.sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || (a.date + a.time).localeCompare(b.date + b.time)));
 if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}
function bookings() {
 if (!$('#booking-results')) {
  content.innerHTML = `<p class="settings-note" id="booking-summary"></p><section class="panel table-panel">${toolbar('Agenda de citas', 'Hora local del salón', `<input id="search" aria-label="Buscar citas" placeholder="Cliente o servicio…" value="${esc(search)}">${btn('Calendario', 'id="booking-calendar" aria-controls="booking-results"')}${btn('Lista', 'id="booking-list" aria-controls="booking-results"')}${btn('Actualizar', 'id="refresh-bookings"')}`)}<div id="booking-results"></div></section>`;
  $('#search').oninput = e => { search = e.target.value; renderBookingResults(); };
  $('#booking-calendar').onclick = () => { agendaMode = 'calendar'; bookings(); };
  $('#booking-list').onclick = () => { agendaMode = 'list'; bookings(); };
  $('#refresh-bookings').onclick = refresh;
  const results=$('#booking-results');
  results.ondragstart=e=>{const card=e.target.closest('[draggable="true"][data-manage-booking]');if(!card)return;e.dataTransfer.setData('text/plain',card.dataset.manageBooking);e.dataTransfer.setData('application/x-cultspain-date',card.closest('[data-agenda-drop-date]').dataset.agendaDropDate);e.dataTransfer.effectAllowed='move';};
  results.ondragover=e=>{const cell=e.target.closest('[data-agenda-drop-date]');if(!cell)return;e.preventDefault();e.dataTransfer.dropEffect='move';results.querySelectorAll('.agenda-drop-target').forEach(x=>x.classList.remove('agenda-drop-target'));cell.classList.add('agenda-drop-target');};
  results.ondragleave=e=>{const cell=e.target.closest('[data-agenda-drop-date]');if(cell&&!cell.contains(e.relatedTarget))cell.classList.remove('agenda-drop-target');};
  results.ondragend=()=>results.querySelectorAll('.agenda-drop-target').forEach(x=>x.classList.remove('agenda-drop-target'));
  results.ondrop=e=>{const cell=e.target.closest('[data-agenda-drop-date]');results.ondragend();if(!cell)return;e.preventDefault();const key=e.dataTransfer.getData('text/plain'),row=state.bookings.find(x=>x.id===key);if(!row||!['pending','confirmed','completed'].includes(row.status)||cell.dataset.agendaDropDate===row.date||cell.dataset.agendaDropDate===e.dataTransfer.getData('application/x-cultspain-date'))return;rescheduleBooking(key,false,cell.dataset.agendaDropDate);};
  $('#booking-results').onclick = e => {
   const button = e.target.closest('button');
   if (!button) {const cell=e.target.closest('[data-agenda-drop-date]');if(cell){agendaDate=cell.dataset.agendaDropDate;renderBookingResults();}return;}
   if (button.dataset.agendaOffset) agendaDate = shiftBookingMonth(agendaDate, Number(button.dataset.agendaOffset));
   else if (button.dataset.agendaDate) agendaDate = button.dataset.agendaDate;
   else return;
   renderBookingResults();
  };
 }
 $('#booking-summary').textContent = `Solicitudes pendientes: ${state.bookings.filter(b => b.status === 'pending').length}. Las solicitudes pendientes reservan el horario.`;
 const conflicts=state.bookings.filter(b=>['pending','confirmed'].includes(b.status)&&(state.busy||[]).some(x=>overlaps(calendarMinute(b.date,b.time),calendarMinute(b.date,b.time)+b.duration,calendarMinute(x.date,x.time),calendarMinute(x.date,x.time)+x.duration)));
 if((state.busy||[]).length)$('#booking-summary').textContent+=' Los bloques de iCloud solo limitan las reservas online.';
 if(conflicts.length)$('#booking-summary').textContent+=` Atención: ${conflicts.length} citas coinciden con eventos de iCloud. Revisa: ${conflicts.map(b=>b.date+' '+b.time).join(', ')}.`;
 if(state.icloud?.sources.some(s=>s.error))$('#booking-summary').textContent+=' iCloud no se ha podido actualizar. Se conservan los bloqueos anteriores; las nuevas reservas están pausadas.';
 $('#booking-calendar').setAttribute('aria-pressed' , agendaMode === 'calendar');
 $('#booking-list').setAttribute('aria-pressed', agendaMode === 'list');
 renderBookingResults();
}
function clientView(){content.innerHTML=`<section class="panel table-panel">${toolbar('Base de clientes','Nombre, apellidos, teléfono, email e historial de citas',filterTools('clients','Cliente'))}${table(['Cliente','Teléfono','Email','Visitas','Pagado','Acciones'],active(state.clients).filter(c=>matches(fn(c),c.phone,c.email)).map(c=>{const rows=state.bookings.filter(b=>b.clientId===c.id);return `<tr><td><button class="row-action" data-client="${c.id}">${esc(fn(c))}</button>${c.archived?'<small>Archivado</small>':''}</td><td>${esc(c.phone)||'—'}</td><td>${esc(c.email)||'—'}</td><td>${rows.filter(b=>b.status==='completed').length+(state.visits||[]).filter(v=>v.clientId===c.id&&!v.archived&&!v.bookingId).length}</td><td>${eu(state.incomes.filter(x=>!x.archived&&x.clientId===c.id).reduce((a,b)=>a+b.amountCents,0))}</td><td>${recordActions('clients',c)}</td></tr>`}).join(''))}</section>`;bindFilters()}
function materialView(){content.innerHTML=`<section class="panel table-panel">${toolbar('Catálogo de materiales','Precio orientativo sin impuestos. Cada gasto conserva el precio real de la compra.',filterTools('materials','Material'))}${table(['Material','Marca / referencia','Unidad','Precio','Proveedor','Acciones'],active(state.materials).filter(m=>matches(m.name,m.sku,m.brand)).map(m=>`<tr><td>${esc(m.name)}<small class="mobile-record-summary">${eu(m.priceCents)} / ${esc(m.unit)}</small>${m.archived?'<small>Archivado</small>':''}</td><td>${esc(m.brand)||'—'}<small>${esc(m.sku)}</small></td><td>${esc(m.unit)}</td><td>${eu(m.priceCents)}</td><td>${esc(state.suppliers.find(s=>s.id===m.supplierId)?.name)||'—'}</td><td>${btn('Gestionar',`data-manage-record="materials" data-id="${m.id}"`,'compact-button mobile-record-manage')}${recordActions('materials',m)}${!m.archived?btn('Añadir gasto',`data-expense-material="${m.id}"`):''}</td></tr>`).join(''),'materials')}</section>`;bindFilters()}
function supplierView(){content.innerHTML=`<section class="panel table-panel">${toolbar('Directorio de proveedores','Datos de contacto, datos fiscales y compras relacionadas',filterTools('suppliers','Proveedor'))}${table(['Proveedor','NIF / CIF','Contacto','Teléfono / email','Documentos','Acciones'],active(state.suppliers).filter(s=>matches(s.name,s.nif,s.phone,s.email)).map(s=>`<tr><td>${esc(s.name)}<small class="mobile-record-summary">${esc(s.phone||s.email)}</small>${s.archived?'<small>Archivado</small>':''}</td><td>${esc(s.nif)||'—'}</td><td>${esc(s.contact)||'—'}</td><td>${esc(s.phone)}<small>${esc(s.email)}</small></td><td>${btn('Adjuntar',`data-upload-type="suppliers" data-id="${s.id}"`)}</td><td>${btn('Gestionar',`data-manage-record="suppliers" data-id="${s.id}"`,'compact-button mobile-record-manage')}${recordActions('suppliers',s)}</td></tr>`).join(''),'suppliers')}</section>`;bindFilters()}
function periodTools(){return `<label class="period-label">Desde<input id="from" type="date" value="${from}"></label><label class="period-label">Hasta<input id="to" type="date" value="${to}"></label>`}
const inPeriod=d=>d>=from&&d<=to;
function bindPeriod(){for(const key of ['from','to'])$('#'+key).onchange=e=>{if(key==='from')from=e.target.value;else to=e.target.value;if(from>to){feedback('La fecha inicial debe ser anterior a la final.');return}render()}}
function financeChart(received,paid){
 const ratio=received>=0&&paid>=0&&received+paid>0?100*received/(received+paid):null;
 const description=`Ingresos ${eu(received)}. Gastos pagados ${eu(paid)}.`;
 return `<section class="panel finance-chart">
  ${ratio===null?'':`<div class="finance-donut" role="img" aria-label="${esc(description)}" style="--income-share:${ratio}%"></div>`}
  <div><h2>Cobros y pagos</h2><dl>
   <div><dt class="finance-chart-income">Ingresos</dt><dd>${eu(received)}</dd></div>
   <div><dt class="finance-chart-expense">Gastos pagados</dt><dd>${eu(paid)}</dd></div>
   <div><dt>Saldo</dt><dd>${eu(received-paid)}</dd></div>
  </dl></div>
 </section>`;
}
let financeMode='bank';
function finance(){
 const shopExpenses=state.shopExpenseHistory;
 const combinedExpenses=[...state.expenses,...(shopExpenses||[])];
 const expenseRowsInPeriod=state.expenses.filter(x=>inPeriod(x.date));
 const historicalExpenses=(shopExpenses||[]).filter(x=>inPeriod(x.date)&&(includeArchived||!x.archived));
 const incomeRowsInPeriod=state.incomes.filter(x=>inPeriod(x.date)&&incomeMatchesMode(x,financeMode));
 const expenses=expenseRowsInPeriod.filter(x=>includeArchived||!x.archived);
 const incomes=incomeRowsInPeriod.filter(x=>includeArchived||!x.archived);
 const {documented:total,paid:cashOut}=expenseTotalsForPeriod(combinedExpenses,inPeriod);
 const {paid:out}=expenseTotalsForPeriod(combinedExpenses.filter(x=>inPeriod(x.date)),inPeriod);
 const received=incomes.filter(x=>!x.archived).reduce((sum,x)=>sum+x.amountCents,0);
 const bankOnly=financeMode==='bank';
 const modeControl=`<section class="panel mini-panel finance-mode" aria-label="Modo de contabilidad">
  <h2>Contabilidad</h2>
  <div class="finance-mode-switch" role="group" aria-label="Vista de ingresos">
   <button type="button" class="compact-button" data-finance-mode="bank" aria-pressed="${bankOnly}">1 · Extracto bancario</button>
   <button type="button" class="compact-button" data-finance-mode="all" aria-pressed="${!bankOnly}">2 · Tarjeta y efectivo</button>
  </div>
  <p>${bankOnly?'Ingresos conciliados con el extracto bancario.':'Ingresos del extracto bancario y cobros en efectivo.'} Los gastos son los mismos en ambas vistas.</p>
 </section>`;
 content.innerHTML=`${modeControl}<section class="panel mini-panel finance-stripe"><h3>Stripe</h3><p id="stripe-status">${state.stripe?.keysMatch?'Claves configuradas · '+(state.stripe.mode==='live'?'Producción':'Pruebas'):'Pendiente de comprobar STRIPE_PUBLICABLE y STRIPE_SECRETA'}. ${state.stripe?.webhookConfigured?'Webhook configurado.':'Webhook pendiente.'} Los pagos online todavía no están activados.</p>${btn('Comprobar conexión Stripe','id="check-stripe"')} <a class="compact-button" href="/checkout.html">Previsualizar pago de la cesta</a></section><div class="finance-entry-actions">${btn('+ Añadir ingreso','data-new="incomes"','button light')}${btn('+ Añadir gasto','data-new="expenses"','button')}</div><div class="period-bar">${periodTools()}${btn('Todo el historial','id="finance-all-dates"')}${btn(includeArchived?'Ocultar archivo':'Mostrar archivo','id="toggle-archive"')}${btn('Paquete para asesoría ↓','id="export-package"')}${btn('Ingresos CSV ↓','id="export-incomes"')}${btn('Gastos CSV ↓','id="export-expenses"')}</div>
 ${shopExpenses===null?`<p role="status">No se pudieron cargar los gastos históricos de tienda. Los totales de gastos están incompletos. ${btn('Actualizar','id="refresh-consolidated"')}</p>`:''}
 ${appointmentApp?financeChart(received,cashOut):''}
 <div class="kpi-grid">${kpi('Ingresos registrados',eu(received),'Añadir un ingreso recibido','incomes','new')}${kpi('Gastos documentados',eu(total),'Por fecha del documento','finance')}${kpi('Pagado a proveedores',eu(cashOut),'Por fecha de pago','finance')}${kpi('Saldo de cobros y pagos',eu(received-cashOut),'Ingresos menos pagos del periodo','finance')}</div>
 <section class="panel table-panel" id="income-register">${toolbar('Registro de ingresos','Cobros reales, con o sin cita. Las citas cobradas se incorporan una sola vez.')}${table(['<span class="desktop-table-label">Fecha</span><span class="mobile-table-label">Ingreso</span>','Concepto / categoría','Cliente','Importe recibido','Forma de cobro','Documentos / acciones'],incomes.sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt)).map(x=>{const booking=state.bookings.find(b=>b.id===x.bookingId);return `<tr><td>${esc(x.date)}<div class="mobile-record-summary">${esc(x.description)}</div><small>${esc(x.documentNumber)}</small>${x.archived?'<small>Archivado</small>':''}</td><td>${esc(x.description)}<small>${esc(x.category)}${booking?' · '+esc(service(booking.service)):''}</small></td><td>${esc(fn(state.clients.find(c=>c.id===x.clientId)||{}))||'Sin cliente vinculado'}${booking?'<small>Cobro de cita</small>':''}</td><td><strong>${eu(x.amountCents)}</strong>${btn('Gestionar',`data-manage-finance="incomes" data-id="${x.id}"`,'compact-button mobile-record-manage')}</td><td>${paymentMethods[x.paymentMethod]||esc(x.paymentMethod)}</td><td>${btn('Adjuntar +',`data-upload-type="incomes" data-id="${x.id}"`)}<small>${state.documents.filter(d=>!d.archived&&d.entityType==='incomes'&&d.entityId===x.id).length} archivos</small>${recordActions('incomes',x)}</td></tr>`}).join(''),'incomes')}<div class="finance-total"><span>Ingresos activos del periodo</span><strong>${eu(received)}</strong></div></section>
 <section class="panel table-panel">${toolbar('Registro de gastos','Introduce el impuesto según la factura. Tu asesoría revisa la deducibilidad.')}${table(['<span class="desktop-table-label">Fecha</span><span class="mobile-table-label">Gasto</span>','Categoría / material','Proveedor','Cantidad × precio','Impuesto','Total','Pago','Documentos / acciones'],expenses.map(x=>`<tr><td>${esc(x.date)}<div class="mobile-record-summary">${esc(x.description)}</div><small>${esc(x.invoiceNumber)}</small>${x.archived?'<small>Archivado</small>':''}</td><td>${esc(x.description)}<small>${esc(x.category)}${x.materialSnapshot&&x.materialSnapshot!==x.description?' · '+esc(x.materialSnapshot):''}</small></td><td>${esc(x.supplierSnapshot)||'—'}</td><td>${x.quantity} ${esc(x.unit)} × ${eu(x.priceCents)}</td><td>${eu(x.taxCents)}</td><td><strong>${eu(x.totalCents)}</strong><small class="mobile-record-summary">${x.paymentStatus==='paid'?'Pagado':'Pendiente'}</small>${btn('Gestionar',`data-manage-finance="expenses" data-id="${x.id}"`,'compact-button mobile-record-manage')}</td><td><span class="status-tag ${x.paymentStatus==='paid'?'done':''}">${x.paymentStatus==='paid'?'Pagado':'Pendiente'}</span><small>${esc(x.paidDate)}</small></td><td>${btn('Adjuntar +',`data-upload-type="expenses" data-id="${x.id}"`)}<small>${state.documents.filter(d=>!d.archived&&d.entityType==='expenses'&&d.entityId===x.id).length} archivos</small>${recordActions('expenses',x)}</td></tr>`).join(''),'expenses')}<div class="finance-total"><span>Gastos activos por fecha del documento · pagados en el mismo periodo: ${eu(out)}</span><strong>${eu(total)}</strong></div></section>
 ${historicalExpenses.length?`<section class="panel table-panel">${toolbar('Compras históricas de tienda','Incluidas en los gastos totales')}${table(['Fecha','Concepto','Documento','Total','Pago'],historicalExpenses.map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.description)}</td><td>${esc(x.invoiceNumber)}</td><td>${eu(x.totalCents)}</td><td>${x.paymentStatus==='paid'?'Pagado':'Pendiente'}${x.archived?' · Archivado':''}</td></tr>`).join(''))}</section>`:''}
 <p class="caption">El importe recibido incluye los impuestos que correspondan. No se calcula una tarifa ni se cobra online. Se conservan originales e historial de correcciones; el paquete incluye ingresos y gastos.</p>`;
 bindPeriod();bindFilters();
 content.querySelectorAll('[data-finance-mode]').forEach(button=>button.onclick=()=>{
  financeMode=button.dataset.financeMode;
  render();
  content.querySelector('[aria-pressed="true"][data-finance-mode]')?.focus({preventScroll:true});
 });
 $('#refresh-consolidated')?.addEventListener('click',refresh);
 $('#finance-all-dates').onclick=()=>{
  const dates=[...state.incomes.map(x=>x.date),...state.expenses.flatMap(x=>[x.date,x.paidDate]),...(shopExpenses||[]).flatMap(x=>[x.date,x.paidDate])].filter(Boolean).sort();
  from=dates[0]||today();to=dates.at(-1)>today()?dates.at(-1):today();render();
 };
 $('#export-incomes').onclick=()=>download(new Blob(['\ufeff'+csv(incomeRows(incomeRowsInPeriod))],{type:'text/csv;charset=utf-8'}),'incomes.csv');$('#export-expenses').onclick=()=>download(new Blob(['\ufeff'+csv(expenseRows([...expenseRowsInPeriod,...historicalExpenses]))],{type:'text/csv;charset=utf-8'}),'expenses.csv');$('#export-package').onclick=exportPackage;
}
function manageFinance(type,key){
 const r=state[type]?.find(x=>x.id===key);if(!r)return;if(dialog.open)dialog.close();
 const line=(label,value)=>`<div class="detail-line"><span>${label}</span><strong>${esc(value||'—')}</strong></div>`;
 const client=state.clients.find(c=>c.id===r.clientId),booking=state.bookings.find(b=>b.id===r.bookingId);
 const details=type==='incomes'?line('Importe recibido',eu(r.amountCents))+line('Categoría',r.category)+line('Cliente',client?fn(client):'Sin cliente vinculado')+line('Forma de cobro',paymentMethods[r.paymentMethod])+line('Documento',r.documentNumber)+(booking?line('Cita',`${booking.date} · ${booking.time} · ${service(booking.service)}`):'')+line('Notas',r.notes):line('Total',eu(r.totalCents))+line('Categoría',r.category)+line('Material',r.materialSnapshot)+line('Proveedor',r.supplierSnapshot)+line('Cantidad',`${r.quantity} ${r.unit}`)+line('Precio sin impuestos',eu(r.priceCents))+line('Base',eu(r.netCents))+line('Impuesto',eu(r.taxCents))+line('Pago',r.paymentStatus==='paid'?'Pagado':'Pendiente')+(r.paidDate?line('Fecha de pago',r.paidDate):'')+line('Factura / recibo',r.invoiceNumber);
 const docs=state.documents.filter(d=>!d.archived&&d.entityType===type&&d.entityId===key);
 $('#client-detail').innerHTML=`<p class="eyebrow">${type==='incomes'?'INGRESO':'GASTO'}${r.archived?' · ARCHIVADO':''}</p><h2>${esc(r.description)}</h2>${line('Fecha',r.date)}${details}<h3 class="record-docs-heading">Documentos (${docs.length})</h3><div class="record-documents">${docs.map(d=>`<a class="compact-button" href="/api/admin/documents/${d.id}">${esc(d.name)}</a>`).join('')||'<p class="caption">Sin documentos adjuntos.</p>'}</div><div class="booking-manage-actions">${!r.archived?btn('Editar',`data-edit="${type}" data-id="${key}"`):''}${btn('Adjuntar documento',`data-upload-type="${type}" data-id="${key}"`)}${btn(r.archived?'Restaurar':'Archivar',`data-archive="${type}" data-id="${key}"`)}</div>`;dialog.showModal();
}
function manageRecord(type,key){
 const r=state[type]?.find(x=>x.id===key);if(!r)return;if(dialog.open)dialog.close();
 const line=(label,value)=>`<div class="detail-line"><span>${label}</span><strong>${esc(value||'—')}</strong></div>`;
 let heading=r.name||r.reference,details='',actions='';
 if(type==='materials'){details=line('Marca',r.brand)+line('Referencia / tono',r.sku)+line('Unidad',r.unit)+line('Precio sin impuestos',eu(r.priceCents))+line('Proveedor',state.suppliers.find(x=>x.id===r.supplierId)?.name)+line('Notas',r.notes);actions=recordActions(type,r)+(!r.archived?btn('Añadir gasto',`data-expense-material="${key}"`):'');}
 if(type==='suppliers'){details=line('NIF / CIF',r.nif)+line('Contacto',r.contact)+line('Teléfono',r.phone)+line('Email',r.email)+line('Dirección',r.address)+line('Notas',r.notes);actions=recordActions(type,r)+btn('Adjuntar documento',`data-upload-type="${type}" data-id="${key}"`);}
 if(type==='orders'){details=line('Fecha',r.date)+line('Proveedor',JSON.parse(r.supplierSnapshot).name)+line('Estado',statuses[r.status])+line('Total sin impuestos',eu(r.totalCents))+r.lines.map(l=>line(l.name,`${l.quantity} ${l.unit} × ${eu(l.priceCents)} = ${eu(l.totalCents)}`)).join('')+line('Notas',r.notes);actions=(r.status==='draft'?btn('Editar',`data-edit="orders" data-id="${key}"`):'')+btn('Estado',`data-order-status="${key}"`)+btn('Imprimir / PDF',`data-print-order="${key}"`)+btn('Adjuntar documento',`data-upload-type="orders" data-id="${key}"`);}
 if(type==='documents'){details=line('Fecha',r.date)+line('Tipo',kinds[r.kind])+line('Número',r.number)+line('Vínculo',linkName(r))+line('Tamaño',`${(r.size/1024).toFixed(1)} KB`)+line('SHA-256',r.sha256)+line('Notas',r.notes);actions=`<a class="compact-button" href="/api/admin/documents/${key}">Descargar</a>`+btn('Datos del documento',`data-edit-document="${key}"`)+btn(r.archived?'Restaurar':'Archivar',`data-archive="documents" data-id="${key}"`);}
 $('#client-detail').innerHTML=`<p class="eyebrow">${esc(labels[type])}${r.archived?' · ARCHIVADO':''}</p><h2>${esc(heading)}</h2>${details}<div class="booking-manage-actions">${actions}</div>`;dialog.showModal();
}
function archiveRecord(type,key){
 const r=state[type].find(x=>x.id===key),action=r.archived?'restore':'archive',label=type==='incomes'?'ingreso':type==='expenses'?'gasto':'registro',needsReason=['incomes','expenses'].includes(type);
 openModal((r.archived?'Restaurar ':'Archivar ')+label,`<p class="caption span-2">${esc(r.description||r.name||r.reference||'')}. Se conservan el registro, los documentos y el historial.</p>`+field(needsReason?'Motivo de la corrección':'Motivo (opcional)','correctionReason','','text',`${needsReason?'required ':''}maxlength="1000"`),d=>api(type+'/'+key,'PUT',{action,revision:r.revision,correctionReason:d.get('correctionReason')}));
}
function withReceiptAttachment(type,save){
 let saved,savedData;
 return async data=>{
  const file=data.get('receiptImage');
  data.delete('receiptImage');
  if(!saved){saved=await save(data);savedData=data;}
  if(file?.size){
   const attachment=new FormData();
   attachment.set('file',file);
   attachment.set('entityType',type);
   attachment.set('entityId',saved.id);
   attachment.set('date',savedData.get('date'));
   attachment.set('kind',type==='expenses'?'invoice_received':'receipt');
   attachment.set('number',savedData.get(type==='expenses'?'invoiceNumber':'documentNumber')||'');
   try{await api('documents','POST',attachment);}
   catch(error){
    const form=$('#editor-form');
    for(const element of form.elements)if(element.name&&element.name!=='receiptImage')element.disabled=true;
    throw Error('El registro ya está guardado. Pulsa Guardar para reintentar adjuntar la foto. '+error.message);
   }
  }
  return saved;
 };
}
function editIncome(key,preset={}){
 const old=key?state.incomes.find(x=>x.id===key):null,r={...(old||{}),...preset},linked=state.bookings.find(b=>b.id===r.bookingId);
 const eligible=state.bookings.filter(b=>b.status==='completed'&&!receiptFor(b.id));
 const bookingField=old?(linked?`<p class="caption span-2">Cobro de ${esc(linked.name)} · ${esc(service(linked.service))} · ${esc(linked.date)}. Se conserva el vínculo con esta cita.</p>`:'') :select('Cita completada (opcional)','bookingId','<option value="">Ingreso sin cita</option>'+eligible.map(b=>`<option value="${b.id}" ${b.id===r.bookingId?'selected':''}>${esc(b.date)} · ${esc(b.name)} · ${esc(service(b.service))}</option>`).join(''));
 const html=bookingField+field('Fecha del cobro','date',r.date||today(),'date','required')+`<label class="span-2 finance-description-field">Concepto<textarea name="description" rows="6" maxlength="1000" required>${esc(r.description||(linked?service(linked.service):''))}</textarea></label>`+select('Categoría','category',['Servicios','Productos','Otros'].map(x=>`<option ${x===r.category?'selected':''}>${x}</option>`).join(''))+select('Cliente (opcional)','clientId',options(state.clients,fn,r.clientId||linked?.clientId))+field('Importe recibido, €','amount',r.amountCents===undefined?'':(r.amountCents/100).toFixed(2),'number','required min="0.01" max="1000000" step="0.01" inputmode="decimal"')+select('Forma de cobro','paymentMethod',Object.entries(paymentMethods).map(([v,l])=>`<option value="${v}" ${v===(r.paymentMethod||'cash')?'selected':''}>${l}</option>`).join(''))+field('Número de factura / justificante (si existe)','documentNumber',r.documentNumber,'text','maxlength="100"')+area('Notas','notes',r.notes)+(old?field('Motivo de la corrección','correctionReason','','text','required maxlength="1000"'):'')+`<p class="caption span-2">Registra únicamente dinero ya recibido. Si corresponde a una cita completada, selecciónala: el cobro quedará vinculado sin duplicarse. Puedes adjuntar el justificante después de guardar.</p>`;
 openModal(old?'Editar ingreso':'Añadir ingreso',(old?'':scanFields)+html,withReceiptAttachment('incomes',async d=>{
  const result=await api('incomes'+(old?'/'+old.id:''),old?'PUT':'POST',{...Object.fromEntries(d),bookingId:old?old.bookingId:d.get('bookingId'),amountCents:Math.round(Number(d.get('amount'))*100),revision:old?.revision});
  if(d.get('paymentMethod')==='cash')financeMode='all';
  return result;
 }));
 const f=$('#editor-form');function chooseBooking(){const b=old?linked:state.bookings.find(x=>x.id===f.elements.bookingId.value);f.elements.clientId.disabled=!!b;if(b){f.elements.clientId.value=b.clientId;f.elements.description.value=old?r.description:service(b.service);f.elements.category.value='Servicios'}}
 if(!old){f.elements.bookingId.onchange=chooseBooking;bindFinanceScan(f,'incomes');}chooseBooking();
 if(old?.archived){$('#editor-form button[type=submit]').disabled=true;$('#form-error').textContent='Este ingreso está archivado. Restáuralo desde el registro antes de corregirlo.';}
}
function orderView(){content.innerHTML=`<p class="settings-note">El pedido es una lista de compra, no una factura fiscal. Puedes imprimirlo o guardarlo en PDF y enviarlo al proveedor. Preparar un pedido no genera un gasto automáticamente.</p><section class="panel table-panel">${toolbar('Pedidos a proveedores','Se conserva el nombre y el precio de cada artículo en el momento del pedido',filterTools('orders','Pedido'))}${table(['Número / fecha','Proveedor','Artículos','Importe sin impuestos','Estado','Acciones'],active(state.orders).filter(o=>matches(o.reference,JSON.parse(o.supplierSnapshot).name)).map(o=>`<tr><td>${esc(o.reference)}<small class="mobile-record-summary">${esc(JSON.parse(o.supplierSnapshot).name)} · ${eu(o.totalCents)} · ${statuses[o.status]}</small><small>${esc(o.date)}</small></td><td>${esc(JSON.parse(o.supplierSnapshot).name)}</td><td>${o.lines.length}</td><td>${eu(o.totalCents)}</td><td><span class="status-tag">${statuses[o.status]}</span></td><td>${btn('Gestionar',`data-manage-record="orders" data-id="${o.id}"`,'compact-button mobile-record-manage')}${o.status==='draft'?btn('Editar',`data-edit="orders" data-id="${o.id}"`):''}${btn('Estado',`data-order-status="${o.id}"`)}${btn('Imprimir / PDF',`data-print-order="${o.id}"`)}${btn('Adjuntar +',`data-upload-type="orders" data-id="${o.id}"`)}</td></tr>`).join(''),'orders')}</section>`;bindFilters()}
function linkName(d){if(d.entityType==='general')return 'Archivo general';const r=state[d.entityType]?.find(r=>r.id===d.entityId);return r?d.entityType==='clients'?fn(r):r.name||r.description||r.reference:'Registro vinculado'}
function documentView(){content.innerHTML=`<p class="settings-note">PDF, fotos y capturas de hasta 10 MB por archivo. Se conserva el original y su huella SHA-256. Cada nueva versión se sube por separado. Las facturas emitidas se incorporan desde tu sistema de facturación.</p><section class="panel table-panel">${toolbar('Archivo de documentos','La factura, el justificante de pago y el pedido se guardan como documentos distintos.',`<input id="search" aria-label="Buscar" placeholder="Archivo, número, tipo…" value="${esc(search)}">${btn(includeArchived?'Ocultar archivo':'Mostrar archivo','id="toggle-archive"')}${btn('+ Subir archivos','data-upload-type="general"')}`)}${table(['Fecha / tipo','Archivo','Número','Vínculo','Tamaño','Acciones'],active(state.documents).filter(d=>matches(d.name,d.number,kinds[d.kind],linkName(d))).map(d=>`<tr><td>${esc(d.date)}<div class="mobile-record-summary">${esc(d.name)}</div><small>${kinds[d.kind]||esc(d.kind)}</small></td><td>${esc(d.name)}<small title="${d.sha256}">SHA-256: ${d.sha256.slice(0,14)}…</small></td><td>${esc(d.number)||'—'}</td><td>${esc(linkName(d))}</td><td>${(d.size/1024).toFixed(1)} KB</td><td>${btn('Gestionar',`data-manage-record="documents" data-id="${d.id}"`,'compact-button mobile-record-manage')}<a class="compact-button" href="/api/admin/documents/${d.id}">Descargar ↓</a>${btn('Datos del documento',`data-edit-document="${d.id}"`)}${btn(d.archived?'Restaurar':'Archivar',`data-archive="documents" data-id="${d.id}"`)}</td></tr>`).join(''),'documents')}</section>`;bindFilters()}
function notificationView(){const t=state.telegram,w=state.whatsapp,current=state.notificationChannel;content.innerHTML=`<section class="panel mini-panel notification-channel"><p class="eyebrow">AVISOS DEL SALÓN</p><h3>Canal activo: ${current==='whatsapp'?'WhatsApp':'Telegram'}</h3><p>Las nuevas solicitudes se guardan primero en CRM y se envían al canal elegido. Los avisos anteriores conservan su canal y su historial.</p>${current!=='whatsapp'?btn('Activar WhatsApp para nuevas solicitudes',`id="activate-whatsapp" ${!w.configured||!w.verified||w.testPending?'disabled':''}`):btn('Volver a Telegram','id="activate-telegram"')}${btn('Actualizar estado','id="refresh-notifications"')}</section>
<section class="panel mini-panel whatsapp-settings"><p class="eyebrow">WHATSAPP · GRUPO DEL SALÓN</p><h3>${w.verified?'Conexión verificada':w.configured?'Vincula el grupo':'Preparar conexión de Olga'}</h3><p>Los avisos incluyen servicio, fecha, hora y referencia. No incluyen teléfonos ni emails de clientes. Para gestionar una solicitud, responde a su mensaje con <strong>Confirmar</strong> o <strong>Rechazar</strong>. Basta con pertenecer al grupo; Olga puede responder desde su propio teléfono.</p>${w.groupTitle?`<p>Grupo: <strong>${esc(w.groupTitle)}</strong></p>`:''}<p>${w.pending} avisos de WhatsApp pendientes.</p>${w.lastError?`<p role="status">${esc(w.lastError)}</p>`:''}
<details><summary>Cómo conectar el número de Olga</summary><p>GREEN-API se vincula como dispositivo de su cuenta de WhatsApp. El proveedor puede acceder a mensajes de esa cuenta, incluidos chats personales. Puede haber desconexiones o restricciones del número. La aplicación CULT SPAIN descarta los chats personales y los grupos que no se han seleccionado, sin guardarlos en CRM.</p><ol><li>La titular crea su cuenta e instancia en <a href="https://console.green-api.com/" target="_blank" rel="noopener noreferrer">GREEN-API</a> y autoriza la vinculación desde WhatsApp → Dispositivos vinculados.</li><li>Se guardan apiUrl, idInstance y apiTokenInstance en los ajustes protegidos de Cloudflare. Nunca envíes el token por un chat.</li><li>Genera el comando, envíalo al grupo del salón y comprueba la conexión.</li><li>Responde al mensaje de prueba con VERIFICAR. Después activa WhatsApp como canal de avisos.</li></ol><p>Desconectar el dispositivo desde WhatsApp revoca el acceso del proveedor.</p></details>
${!w.configured?'<p class="settings-note">Pendiente de vincular el número y guardar las credenciales. Telegram sigue funcionando.</p><details><summary>Ajustes para la instalación</summary><p>En Cloudflare, para el Worker CULT SPAIN: WHATSAPP_API_URL = apiUrl; WHATSAPP_INSTANCE_ID = idInstance; WHATSAPP_API_TOKEN = apiTokenInstance (tipo Secret).</p></details>':`<form id="whatsapp-pair-form"><label class="notification-consent"><input type="checkbox" name="authorized" required>Autorizo conectar la instancia exclusiva de Olga y enviar a CULT SPAIN los eventos del proveedor. Entiendo que el dispositivo vinculado puede acceder a sus chats.</label><button class="compact-button" type="submit">Generar comando de vinculación</button></form>${btn('Comprobar grupo','id="whatsapp-connect"')}${w.verified?btn('Reintentar avisos de WhatsApp','id="whatsapp-retry"'):''}`}
${w.testPending?'<p class="settings-note">Mensaje de prueba enviado al grupo. Responde a ESE mensaje con VERIFICAR y pulsa Actualizar estado. Telegram sigue activo hasta que elijas WhatsApp.</p>':''}<div id="whatsapp-connection"></div></section>`+`<section class="panel mini-panel"><p class="eyebrow">TELEGRAM · GRUPO DEL SALÓN</p><h3>${t.tokenSet&&t.connected?'Bot conectado':'Conecta tus avisos'}</h3><p>Las nuevas solicitudes y sus cambios se notifican al grupo. Incluyen servicio, fecha, hora y un enlace a la administración. No se envían teléfonos ni emails de clientes.</p>${t.groupTitle?`<p>Grupo: <strong>${esc(t.groupTitle)}</strong></p>`:''}<p>${t.pending} avisos pendientes de entrega.</p><p>${t.webhookEnabled?'Botones de confirmar y rechazar activados para los miembros del grupo.':'La confirmación desde Telegram todavía no está activada.'}</p>${t.lastError?`<p role="status">Último intento: ${esc(t.lastError)}</p>`:''}${!t.tokenSet?'<p>Añade TELEGRAM_BOT_TOKEN como secreto en Cloudflare. El token nunca se muestra en el sitio.</p>':btn(t.connected?'Vincular otro grupo':'Vincular grupo','id="telegram-pair"')}${t.tokenSet&&t.connected?btn('Reintentar avisos pendientes','id="telegram-retry"')+(!t.webhookEnabled?btn('Activar botones en Telegram','id="telegram-webhook"'):''):''}<div id="telegram-connection"></div></section>`;
 $('#refresh-notifications').onclick=refresh;
 if($('#activate-whatsapp'))$('#activate-whatsapp').onclick=()=>perform(()=>api('notifications/channel','PUT',{channel:'whatsapp'}),'WhatsApp activado para nuevas solicitudes.');
 if($('#activate-telegram'))$('#activate-telegram').onclick=()=>perform(()=>api('notifications/channel','PUT',{channel:'telegram'}),'Telegram activado para nuevas solicitudes.');
 if($('#whatsapp-pair-form'))$('#whatsapp-pair-form').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;try{const result=await api('whatsapp/pair','POST',{authorized:new FormData(e.currentTarget).has('authorized')});$('#whatsapp-connection').innerHTML=`<p>Envía este comando exacto al grupo del salón durante los próximos 10 minutos:</p><p><code>${esc(result.command)}</code></p><p>Después pulsa Comprobar grupo.</p>`}catch(error){feedback(error.message)}finally{button.disabled=false}};
 if($('#whatsapp-connect'))$('#whatsapp-connect').onclick=()=>perform(()=>api('whatsapp/connect','POST',{}),'Mensaje de prueba enviado. Responde VERIFICAR en el grupo.');
 if($('#whatsapp-retry'))$('#whatsapp-retry').onclick=()=>perform(()=>api('whatsapp/retry','POST',{}),'Reintento de WhatsApp completado.');
 if($('#telegram-webhook'))$('#telegram-webhook').onclick=()=>perform(()=>api('telegram/webhook','POST',{}),'Botones de Telegram activados.');
 if($('#telegram-retry'))$('#telegram-retry').onclick=()=>perform(()=>api('telegram/retry','POST',{}),'Reintento completado.');
 if($('#telegram-pair'))$('#telegram-pair').onclick=async()=>{const b=$('#telegram-pair');b.disabled=true;try{const p=await api('telegram/pair','POST',{});$('#telegram-connection').innerHTML=`<p>Añade <strong>@${esc(p.botUsername)}</strong> al grupo del salón y envía allí este comando (válido durante 10 minutos):</p><p><code>${esc(p.command)}</code></p><p>Después pulsa Comprobar conexión.</p>${btn('Comprobar conexión','id="telegram-connect"')}`;$('#telegram-connect').onclick=()=>perform(()=>api('telegram/connect','POST',{}),'Grupo conectado.')}catch(e){feedback(e.message)}finally{b.disabled=false}};
}
const days=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
function schedule(){content.innerHTML=`<p class="settings-note">Los cambios se guardan en la base y se aplican al calendario de reservas. Margen entre citas: 15 minutos.</p><form id="week-form" class="panel table-panel">${toolbar('Horario habitual','Se repite cada semana')}<div class="table-scroll"><table class="schedule-table"><thead><tr><th>Día</th><th>Abierto</th><th>Desde</th><th>Hasta</th><th>Pausa</th><th>Pausa desde</th><th>Hasta</th><th>Copiar de</th></tr></thead><tbody>${[1,2,3,4,5,6,0].map(i=>{const c=state.week[i];return `<tr><td>${days[i]}</td><td><input type="checkbox" name="open-${i}" aria-label="${days[i]}: día laborable" ${c.open?'checked':''}></td>${['start','end','breakStart','breakEnd'].map((k,n)=>`${n===2?`<td><label><input type="checkbox" name="pause-${i}" aria-label="${days[i]}: con pausa" ${c.breakStart||c.breakEnd?'checked':''}> Con pausa</label></td>`:''}<td><input type="time" name="${k}-${i}" aria-label="${days[i]}: ${k}" value="${c[k]}" ${n<2?'required':c.breakStart||c.breakEnd?'required':'disabled'}></td>`).join('')}<td><select data-copy-day="${i}" aria-label="${days[i]}: copiar horario de otro día"><option value="">Copiar de…</option>${[1,2,3,4,5,6,0].filter(j=>j!==i).map(j=>`<option value="${j}">${days[j]}</option>`).join('')}</select></td></tr>`}).join('')}</tbody></table></div><div class="table-actions"><small>Desmarca «Con pausa» para trabajar sin descanso. Copiar de otro día no guarda los cambios hasta pulsar Guardar horario.</small><button class="button light">Guardar horario</button></div></form><section class="panel table-panel">${toolbar('Excepciones por fecha','Sustituye el horario solo en la fecha seleccionada')}<form id="exception-form" class="inline-form"><label>Fecha<input name="date" type="date" min="${today()}" value="${today()}" required></label><label>Modo<select name="mode"><option value="closed">Cerrado</option><option value="open">Horario especial</option></select></label><label>Desde<input name="start" type="time" value="10:00" required></label><label>Hasta<input name="end" type="time" value="17:00" required></label><button class="compact-button">Guardar excepción</button></form>${table(['Fecha','Modo','Horas','Acción'],Object.entries(state.exceptions).sort(([a],[b])=>a.localeCompare(b)).map(([d,c])=>`<tr><td>${esc(d)}</td><td>${c.open?'Horario especial':'Cerrado'}</td><td>${c.open?c.start+'–'+c.end:'Cerrado'}</td><td>${btn('Restaurar horario habitual',`data-reset-day="${d}"`)}</td></tr>`).join(''))}</section>`;const weekForm=$('#week-form');
const syncDay=i=>{const open=weekForm.elements['open-'+i].checked,pause=weekForm.elements['pause-'+i];pause.disabled=!open;for(const key of ['start','end','breakStart','breakEnd']){const input=weekForm.elements[key+'-'+i],isBreak=key.startsWith('break');input.disabled=!open||(isBreak&&!pause.checked);input.required=!input.disabled;}};
for(let i=0;i<7;i++)syncDay(i);
weekForm.onchange=e=>{const input=e.target;if(input.dataset.copyDay!==undefined&&input.value!==''){const to=Number(input.dataset.copyDay),from=Number(input.value);for(const key of ['open','pause','start','end','breakStart','breakEnd']){const a=weekForm.elements[key+'-'+from],b=weekForm.elements[key+'-'+to];if(a.type==='checkbox')b.checked=a.checked;else b.value=a.value;}syncDay(to);input.value='';return;}const match=input.name.match(/^(open|pause)-(\d)$/);if(match)syncDay(Number(match[2]));};
$('#week-form').onsubmit=async e=>{e.preventDefault();const d=new FormData(e.currentTarget),week=Array.from({length:7},(_,i)=>({open:d.has('open-'+i),start:weekForm.elements['start-'+i].value,end:weekForm.elements['end-'+i].value,breakStart:weekForm.elements['pause-'+i].checked?weekForm.elements['breakStart-'+i].value:'',breakEnd:weekForm.elements['pause-'+i].checked?weekForm.elements['breakEnd-'+i].value:''}));await perform(()=>api('schedule','PUT',{week,exceptions:state.exceptions}),'Horario guardado.')};$('#exception-form').onsubmit=async e=>{e.preventDefault();const d=new FormData(e.currentTarget),key=d.get('date');if(state.exceptions[key]&&!confirm('¿Sustituir la excepción de esta fecha?'))return;const c={open:d.get('mode')==='open',start:d.get('start'),end:d.get('end'),breakStart:'',breakEnd:''};await perform(()=>api('schedule','PUT',{week:state.week,exceptions:{...state.exceptions,[key]:c}}),'Excepción guardada.')};}
function field(label,name,value='',type='text',extra=''){return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`}
function area(label,name,value=''){return `<label class="span-2">${label}<textarea name="${name}" rows="3" maxlength="3000">${esc(value)}</textarea></label>`}
function select(label,name,html){return `<label>${label}<select aria-label="${esc(label)}" name="${name}">${html}</select></label>`}
function openModal(heading,html,onSubmit,onSaved){if(dialog.open)dialog.close();$('#client-detail').innerHTML=`<p class="eyebrow">CULT SPAIN · GESTIÓN</p><h2>${heading}</h2><form id="editor-form" class="editor-form">${html}<div class="span-2 form-footer"><p id="form-error" role="alert"></p><button class="button light" type="submit">Guardar</button></div></form>`;dialog.showModal();$('#editor-form').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button[type=submit]');try{b.disabled=true;const result=await onSubmit(new FormData(e.currentTarget));dialog.close();await refresh();feedback('Datos guardados.');if(onSaved)await onSaved(result)}catch(err){$('#form-error').textContent=err.message;b.disabled=false}}}
function serviceOption(service,checked=false){
 return `<label><input type="checkbox" name="services" value="${esc(service.id)}" ${checked?'checked':''}><span>${esc(service.name)}${service.duration?`<small>${service.duration} min</small>`:''}</span></label>`;
}
function serviceChecklist(selected=[]){
 return `<fieldset class="span-2 service-checklist"><legend>Servicios · puedes elegir varios</legend>
 ${services.filter(s=>s.active||selected.includes(s.id)).map(s=>serviceOption(s,selected.includes(s.id))).join('')}
 <details class="inline-new-service">
  <summary>+ Nuevo servicio</summary>
  <label>Nombre<input data-service-name maxlength="180"></label>
  <label>Categoría<select data-service-group>${serviceGroups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>
  <label>Duración orientativa, minutos<input data-service-duration type="number" min="1" step="1"></label>
  <button type="button" class="compact-button" data-create-inline-service>Crear y seleccionar</button>
  <p role="status"></p>
 </details></fieldset>`;
}
document.addEventListener('keydown',event=>{
 if(event.key!=='Enter'||!event.target.matches('.inline-new-service input'))return;
 event.preventDefault();
 event.target.closest('details').querySelector('[data-create-inline-service]').click();
});
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-create-inline-service]');
 if(!button||button.disabled)return;
 const details=button.closest('details'),checklist=details.closest('fieldset');
 const nameField=details.querySelector('[data-service-name]'),durationField=details.querySelector('[data-service-duration]');
 const name=nameField.value.trim(),group=details.querySelector('[data-service-group]').value;
 const duration=durationField.value?Number(durationField.value):null;
 const message=details.querySelector('[role=status]');
 if(!name||!durationField.checkValidity()){
  message.textContent='Introduce un nombre y una duración válida en minutos, o deja la duración en blanco.';
  (!name?nameField:durationField).focus();
  return;
 }
 button.disabled=true;
 try{
  const {id}=await api('services','POST',{name,group,duration,bookable:false});
  const newService={id,name,group,duration,active:true,bookable:false};
  if(!services.some(s=>s.id===id))services=[...services,newService];
  if(!details.isConnected)return;
  const previous=checklist.querySelector('[name=services]');
  details.insertAdjacentHTML('beforebegin',serviceOption(newService));
  const choice=details.previousElementSibling.querySelector('input');
  choice.checked=true;
  choice.onchange=previous?.onchange||null;
  choice.dispatchEvent(new Event('change',{bubbles:true}));
  nameField.value=durationField.value=message.textContent='';
  details.open=false;
  choice.focus();
 }catch(error){message.textContent=error.message;}
 finally{button.disabled=false;}
});
function selectedDuration(form){return [...form.querySelectorAll('[name=services]:checked')].reduce((sum,input)=>sum+(services.find(s=>s.id===input.value)?.duration||0),0)||60;}
function serviceView(){const rows=services.filter(s=>includeArchived||s.active);content.innerHTML=`<section class="panel table-panel">${toolbar('Catálogo de servicios','Edita la carta y los servicios disponibles para reservar.',btn('+ Servicio','data-new-salon-service')+btn(includeArchived?'Ocultar archivo':'Mostrar archivo','data-toggle-service-archive'))}${table(['Servicio','Categoría','Duración','Reserva online','Acciones'],rows.map(s=>`<tr><td>${esc(s.name)}${!s.active?'<small>Archivado</small>':''}</td><td>${esc(serviceGroups.find(g=>g.id===s.group)?.name||s.group)}</td><td>${s.duration?s.duration+' min':'Por acordar'}</td><td>${s.bookable?'Sí':'Consultar'}</td><td>${btn('Editar',`data-edit-salon-service="${s.id}"`)}${btn(s.active?'Archivar':'Restaurar',`data-archive-salon-service="${s.id}"`)}</td></tr>`).join(''))}</section>`;}
function editSalonService(key){const s=services.find(s=>s.id===key)||{};openModal(s.id?'Editar servicio':'Nuevo servicio',field('Nombre','name',s.name||'','text','required maxlength="180"')+select('Categoría','group',serviceGroups.map(g=>`<option value="${g.id}" ${g.id===s.group?'selected':''}>${esc(g.name)}</option>`).join(''))+field('Duración orientativa, minutos','duration',s.duration||'','number','min="1" step="1"')+area('Descripción','description',s.description||'')+`<label class="span-2"><input type="checkbox" name="bookable" ${s.bookable?'checked':''}> Permitir reserva online</label><label class="span-2"><input type="checkbox" name="estimated" ${s.estimated?'checked':''}> Duración orientativa</label><label class="span-2"><input type="checkbox" name="consultation" ${s.consultation?'checked':''}> Consulta previa</label>`,d=>api('services'+(s.id?'/'+s.id:''),s.id?'PUT':'POST',{...Object.fromEntries(d),duration:d.get('duration')?Number(d.get('duration')):null,bookable:d.has('bookable'),estimated:d.has('estimated'),consultation:d.has('consultation'),revision:s.revision}));}
function createBooking(date=agendaDate){
 if(!state)return;
 openModal('Nueva cita',select('Cliente','clientId','<option value="">Nuevo cliente / sin datos</option>'+state.clients.filter(c=>!c.archived).map(c=>`<option value="${c.id}">${esc(fn(c))} · ${esc(c.phone||c.email||c.id.slice(0,8))}</option>`).join(''))+field('Nombre (opcional)','firstName','','text','maxlength="100"')+field('Apellidos (opcional)','lastName','','text','maxlength="100"')+field('Teléfono (opcional)','phone','','tel','maxlength="30"')+field('Email (opcional)','email','','email','maxlength="254"')+serviceChecklist([bookingServices[0]?.id].filter(Boolean))+field('Duración, minutos','duration',bookingServices[0]?.duration||60,'number','required min="1" step="1"')+field('Fecha','date',date,'date','required')+field('Hora','time','10:00','time','required step="60"')+select('Estado','status','<option value="confirmed">Confirmada</option><option value="pending">Pendiente de confirmar</option>')+area('Nota de la cita','notes')+'<p id="new-booking-note" class="caption span-2" aria-live="polite"></p>',d=>api('bookings','POST',{clientId:d.get('clientId'),firstName:d.get('firstName'),lastName:d.get('lastName'),phone:d.get('phone'),email:d.get('email'),services:d.getAll('services'),duration:Number(d.get('duration')),date:d.get('date'),time:d.get('time'),status:d.get('status'),notes:d.get('notes')}),r=>{agendaDate=r.date;switchView('bookings')});
 const f=$('#editor-form');
 const update=()=>{const available=f.querySelector('[name=services]:checked')&&adminTimeAvailable(state,f.elements.date.value,f.elements.time.value,Number(f.elements.duration.value));f.querySelector('[type=submit]').disabled=!available;$('#new-booking-note').textContent=available?'Hora local de Lugo. Puedes reservar fuera del horario habitual. Los datos del cliente son opcionales.':'Revisa la fecha, la hora y la duración: la cita no puede solaparse con otra reserva.'};
 f.elements.clientId.onchange=()=>{const c=state.clients.find(c=>c.id===f.elements.clientId.value);for(const k of ['firstName','lastName','phone','email']){f.elements[k].value=c?.[k]||'';f.elements[k].disabled=!!c;}};
 f.querySelectorAll('[name=services]').forEach(input=>input.onchange=()=>{f.elements.duration.value=selectedDuration(f);update()});
 for(const name of ['date','time','duration'])f.elements[name].oninput=update;update();
}
const bookingFinishFormat = new Intl.DateTimeFormat('es-ES', {dateStyle:'short',timeStyle:'short',timeZone:'UTC'});
function rescheduleBooking(key,confirming=false,targetDate){
 const row=state.bookings.find(x=>x.id===key);if(!row||!['pending','confirmed','completed'].includes(row.status)||confirming&&row.status!=='pending')return;
 if(dialog.open)dialog.close();

 const durationField=field('Duración acordada, minutos','duration',row.duration,'number','required min="1" step="1" inputmode="numeric"');
 openModal(confirming?'Revisar y confirmar cita':targetDate?'Elegir hora para el traslado':'Cambiar fecha, hora o duración',`<p class="caption span-2"><strong>${esc(row.name)}</strong> · ${esc(service(row.service))}<br>Cita actual: ${esc(row.date)} · ${esc(row.time)} · ${row.duration} min<br>${esc(statuses[row.status])}</p>`+durationField+(confirming?'':serviceChecklist(row.service.split('|')))+(confirming?'':field('Fecha','date',targetDate||row.date,'date','required')+field('Hora','time',row.time,'time','required step="60"'))+`<p class="caption span-2" id="duration-availability" aria-live="polite"></p>`,d=>api('bookings/'+key,'PUT',{action:confirming?'confirm':'reschedule',...(confirming?{}:{date:d.get('date'),time:d.get('time'),services:d.getAll('services'),expectedService:row.service}),duration:Number(d.get('duration')),expectedDate:row.date,expectedTime:row.time,expectedDuration:row.duration,expectedService:row.service,expectedStatus:row.status}),confirming?undefined:()=>{
  if(view!=='bookings'||agendaMode!=='calendar'||!$('#booking-results'))return;
  const moved=state.bookings.find(b=>b.id===key);
  if(moved){agendaDate=moved.date;renderBookingResults();}
 });
 const form=$('#editor-form'),submit=form.querySelector('[type=submit]');
 const timeField=confirming?null:form.elements.time;
 if(timeField)timeField.required=true;
 function updateNote(){
  const duration=Number(form.elements.duration.value),valid=validBookingDuration(duration);
  const date=confirming?row.date:form.elements.date.value,at=confirming?row.time:timeField.value;
  const end=bookingEnd(date,at,duration);
  const fits=valid&&(confirming||!!form.querySelector('[name=services]:checked'))&&Number.isFinite(end.getTime())&&adminTimeAvailable(state,date,at,duration,row);
  submit.disabled=!fits;
  if(confirming)submit.textContent=valid?`Confirmar · ${duration} min`:'Confirmar cita';
  $('#duration-availability').textContent=!valid?'Introduce una duración de al menos un minuto, sin decimales.'
   :fits?`Fin: ${bookingFinishFormat.format(end)}.`
   :'No hay una hora disponible para esta duración. Revisa si se solapa con otra cita.';
 }
 form.elements.duration.oninput=updateNote;form.querySelectorAll('[name=services]').forEach(input=>input.onchange=()=>{form.elements.duration.value=selectedDuration(form);updateNote()});
 if(timeField){form.elements.date.oninput=updateNote;timeField.oninput=updateNote;}
 updateNote();
 if(targetDate)timeField?.focus();
}

function edit(type,key,preset={},onSaved){if(type==='incomes')return editIncome(key,preset);const old=key?state[type].find(x=>x.id===key):null,r={...(old||{}),...preset};let html='';if(type==='clients')html=field('Nombre','firstName',r.firstName,'text',' maxlength="100"')+field('Apellidos','lastName',r.lastName,'text','maxlength="100"')+field('Teléfono','phone',r.phone,'tel','maxlength="30"')+field('Email','email',r.email,'email','maxlength="254"')+field('NIF (si se necesita para facturar)','nif',r.nif,'text','maxlength="30"')+field('Dirección de facturación','address',r.address,'text','maxlength="500"')+area('Notas','notes',r.notes);
if(type==='suppliers')html=field('Nombre del proveedor','name',r.name,'text','required maxlength="180"')+field('NIF / CIF','nif',r.nif,'text','maxlength="30"')+field('Persona de contacto','contact',r.contact)+field('Teléfono','phone',r.phone,'tel','maxlength="30"')+field('Email','email',r.email,'email')+field('Dirección','address',r.address,'text','maxlength="500"')+area('Notas','notes',r.notes);
if(type==='materials')html=field('Material, por ejemplo tinte 7/1','name',r.name,'text','required maxlength="180"')+field('Marca','brand',r.brand)+field('Referencia / tono','sku',r.sku)+field('Unidad: ud., tubo, ml…','unit',r.unit||'ud.','text','required maxlength="30"')+field('Precio unitario sin impuestos, €','price',r.priceCents===undefined?'':(r.priceCents/100).toFixed(2),'number','required min="0" max="1000000" step="0.01"')+select('Proveedor habitual','supplierId',options(state.suppliers,'name',r.supplierId))+area('Notas','notes',r.notes);
if(type==='expenses'){html=(old?'':scanFields)+field('Fecha del documento / gasto','date',r.date||today(),'date','required')+select('Categoría','category',['Materiales','Alquiler','Publicidad','Equipamiento','Servicios','Otros'].map(x=>`<option ${x===r.category?'selected':''}>${x}</option>`).join(''))+select('Material del catálogo','materialId',options(state.materials,'name',r.materialId))+`<div class="catalog-inline">${btn('+ Crear material en el catálogo','type="button" id="new-material-from-expense"')}</div>`+select('Proveedor','supplierId',options(state.suppliers,'name',r.supplierId))+`<label class="span-2 finance-description-field">Descripción<textarea name="description" rows="6" maxlength="1000" required>${esc(r.description)}</textarea></label>`+field('Unidad','unit',r.unit||'ud.','text','required maxlength="30"')+field('Cantidad','quantity',r.quantity||1,'number','required min="0.001" max="100000" step="0.001"')+field('Precio unitario sin impuestos, € (negativo para abonos)','price',r.priceCents===undefined?'':(r.priceCents/100).toFixed(2),'number','required min="-1000000" max="1000000" step="0.01"')+field('Impuesto según factura, €','tax',(r.taxCents||0)/100,'number','required min="-1000000" max="1000000" step="0.01"')+field('Número de factura / recibo','invoiceNumber',r.invoiceNumber)+select('Pago','paymentStatus',`<option value="unpaid" ${r.paymentStatus!=='paid'?'selected':''}>Pendiente</option><option value="paid" ${r.paymentStatus==='paid'?'selected':''}>Pagado (registro manual)</option>`)+field('Fecha de pago (si está pagado)','paidDate',r.paidDate||'','date')+select('Pedido vinculado (opcional)','orderId',options(state.orders,'reference',r.orderId))+`<div class="form-total" id="expense-total"></div>`+(old?field('Motivo de la corrección','correctionReason','','text','required maxlength="1000"'):'')}
if(type==='orders'){editOrder(old);return}
openModal((old?'Editar: ':'Añadir: ')+(type==='expenses'?'Gasto':labels[type]),html,withReceiptAttachment(type,async d=>{const b=Object.fromEntries(d);if(old)b.revision=old.revision;if(type==='materials'){b.priceCents=Math.round(Number(b.price)*100);delete b.price}if(type==='expenses'){b.priceCents=Math.round(Number(b.price)*100);b.taxCents=Math.round(Number(b.tax)*100);b.quantity=Number(b.quantity);delete b.price;delete b.tax}return await api(type+(old?'/'+old.id:''),old?'PUT':'POST',b)}),onSaved);
if(type==='expenses'){const f=$('#editor-form'),selectMaterial=f.elements.materialId;if(!old)bindFinanceScan(f,'expenses');$('#new-material-from-expense').onclick=()=>{const d=Object.fromEntries(new FormData(f)),draft={...d,quantity:Number(d.quantity),priceCents:Math.round(Number(d.price)*100),taxCents:Math.round(Number(d.tax)*100)};dialog.close();edit('materials',null,{name:d.description,unit:d.unit,priceCents:draft.priceCents,supplierId:d.supplierId},result=>edit('expenses',key,{...draft,materialId:result.id}))};selectMaterial.onchange=()=>{const m=state.materials.find(m=>m.id===selectMaterial.value);if(m){f.elements.description.value=m.name;f.elements.unit.value=m.unit;f.elements.price.value=(m.priceCents/100).toFixed(2);f.elements.supplierId.value=m.supplierId||''}calcExpense()};for(const n of ['quantity','price','tax'])f.elements[n].oninput=calcExpense;calcExpense()}}
function calcExpense(){const f=$('#editor-form'),net=Math.round(Number(f.elements.quantity.value)*Number(f.elements.price.value)*100),tax=Math.round(Number(f.elements.tax.value)*100);$('#expense-total').innerHTML=`Sin impuestos: <strong>${eu(net)}</strong> · Impuesto: <strong>${eu(tax)}</strong><br>Total: <strong>${eu(net+tax)}</strong>`}
function editOrder(old){const html=field('Fecha del pedido','date',old?.date||today(),'date','required')+select('Proveedor','supplierId',options(state.suppliers,'name',old?.supplierId))+`<div class="span-2" id="order-lines"></div><div class="span-2">${btn('+ Artículo','type="button" id="add-order-line"')}</div>`+area('Comentario para el proveedor','notes',old?.notes);openModal(old?'Editar pedido':'Nuevo pedido al proveedor',html,async d=>{const lines=[...document.querySelectorAll('.order-line')].map(row=>({materialId:row.querySelector('[name=material]').value,quantity:Number(row.querySelector('[name=qty]').value),priceCents:Math.round(Number(row.querySelector('[name=price]').value)*100)}));await api('orders'+(old?'/'+old.id:''),old?'PUT':'POST',{date:d.get('date'),supplierId:d.get('supplierId'),notes:d.get('notes'),lines,status:'draft',revision:old?.revision})});function addLine(l={}){const div=document.createElement('div');div.className='order-line';div.innerHTML=select('Material','material',options(state.materials,'name',l.materialId))+field('Cantidad','qty',l.quantity||1,'number','required min="0.001" step="0.001"')+field('Precio sin impuestos, €','price',(l.priceCents||0)/100,'number','required min="0" step="0.01"')+btn('×','type="button" aria-label="Quitar artículo"','remove-line');$('#order-lines').append(div);div.querySelector('select').onchange=e=>{const m=state.materials.find(m=>m.id===e.target.value);if(m)div.querySelector('[name=price]').value=(m.priceCents/100).toFixed(2)};div.querySelector('button').onclick=()=>div.remove()}$('#add-order-line').onclick=()=>addLine();if(old)old.lines.forEach(addLine);else addLine()}
function uploadModal(type='general',key=''){openModal('Adjuntar documentos',select('Tipo de documento','kind',Object.entries(kinds).map(([v,l])=>`<option value="${v}">${l}</option>`).join(''))+field('Fecha del documento','date',today(),'date','required')+field('Número de documento (si existe)','number')+`<label class="span-2">Originales PDF / JPG / PNG / WebP<input name="files" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" multiple required></label>`+area('Notas','notes'),async d=>{for(const file of d.getAll('files')){const form=new FormData();form.set('file',file);for(const n of ['kind','date','number','notes'])form.set(n,d.get(n));form.set('entityType',type);form.set('entityId',key);await api('documents','POST',form)}})}
function editDocument(key){const r=state.documents.find(x=>x.id===key);openModal('Datos del documento',select('Tipo','kind',Object.entries(kinds).map(([v,l])=>`<option value="${v}" ${v===r.kind?'selected':''}>${l}</option>`).join(''))+field('Fecha','date',r.date,'date','required')+field('Número','number',r.number)+area('Notas','notes',r.notes)+`<p class="caption span-2">El archivo original se conserva sin cambios. SHA-256: ${r.sha256}</p>`,d=>api('documents/'+r.id,'PUT',{...Object.fromEntries(d),revision:r.revision}))}
function contactPhone(phone) {
 const compact = String(phone ?? '').replace(/[\s().-]/g, '');
 let number = '';
 if (compact.startsWith('+')) number = compact.slice(1);
 else if (compact.startsWith('00')) number = compact.slice(2);
 else if (/^[6789]\d{8}$/.test(compact)) number = '34' + compact;
 else if (/^34[6789]\d{8}$/.test(compact)) number = compact;
 const link = /^[1-9]\d{7,14}$/.test(number)
  ? `<a class="whatsapp-contact" href="https://wa.me/${number}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><img src="/assets/whatsapp.svg" width="22" height="22" alt=""></a>`
  : '';
 const call=number?'+'+number:/^\+?\d{6,15}$/.test(compact)?compact:'';
 return `<div class="detail-line"><span>Teléfono</span><div class="detail-phone">${call?`<a class="booking-phone-link" href="tel:${call}">${esc(phone)}</a>`:`<span>${esc(phone)||'No indicado'}</span>`}${link}</div></div>`;
}
function inlineForm(id, fields){
 return `<form id="${id}" class="editor-form">${fields}<div class="span-2 form-footer"><p role="alert"></p></div></form>`;
}

function enableInlineRows(form,save,reopen){
 const footer=form.querySelector('.form-footer');
 const fields=[...form.children].filter(element=>element!==footer);
 let active;
 const editScope=new AbortController();
 dialog.addEventListener('close',()=>{if(!form.isConnected||!dialog.open)editScope.abort();},{signal:editScope.signal});
 footer.hidden=true;
 const snapshot=()=>JSON.stringify([...new FormData(form)]);
 let saving=false;
 async function commit(closeCard=false){
  if(!active||saving)return;
  if(snapshot()===active.original){
   active.close();
   if(closeCard)dialog.close();
   return;
  }
  if(!form.reportValidity())return;
  saving=true;
  const message=footer.querySelector('[role=alert]');
  message.textContent='Guardando…';
  const data=new FormData(form);
  const controls=[...active.field.querySelectorAll('input,select,textarea,button')].filter(control=>!control.disabled);
  for(const control of controls)control.disabled=true;
  try{
   const result=await save(data);
   if(result?.booking||result?.client){
    ++refreshVersion;
    if(result.booking)state.bookings=state.bookings.map(b=>b.id===result.booking.id?result.booking:b);
    if(result.client){
     const {id,firstName,lastName,phone,email}=result.client;
     state.clients=state.clients.map(c=>c.id===id?result.client:c);
     state.bookings=state.bookings.map(b=>b.clientId===id?{...b,firstName,lastName,phone,email,name:fn(result.client)}:b);
    }
    render();
   }else if(result)await refresh();
   if(dialog.open&&form.isConnected){
    editScope.abort();
    if(closeCard)dialog.close();
    else reopen();
    feedback('Datos guardados.');
   }
  }catch(error){message.textContent=error.message;}
  finally{
   for(const control of controls)control.disabled=false;
   saving=false;
  }
 }
 form.onsubmit=event=>{event.preventDefault();void commit();};
 form.addEventListener('keydown',event=>{
  if(!active||event.defaultPrevented)return;
  if(event.key==='Escape'){
   event.preventDefault();
   if(!saving){form.reset();active.close();}
  }else if(event.key==='Enter'&&event.target.matches('input:not([type=checkbox])')&&!event.target.closest('.inline-new-service')){
   event.preventDefault();
   void commit();
  }
 });
 for(const field of fields){
  const controls=[...field.querySelectorAll('input,select,textarea')];
  const legend=field.querySelector('legend');
  const label=legend?'Servicios':field.firstChild.textContent.trim();
  const select=controls[0];
  const value=legend?controls.filter(input=>input.checked).map(input=>service(input.value)).join(', ')
   :select.tagName==='SELECT'?select.selectedOptions[0]?.textContent:select.value;
  const row=document.createElement('div');
  row.className='detail-line editable-detail span-2';
  row.tabIndex=0;
  row.title='Doble clic para editar';
  const name=document.createElement('span');
  name.textContent=label;
  const content=document.createElement('strong');
  content.textContent=value||'—';
  row.append(name,content);
  field.before(row);
  field.hidden=true;
  const close=(restoreFocus=true)=>{
   field.hidden=true;
   row.hidden=false;
   footer.hidden=true;
   footer.querySelector('[role=alert]').textContent='';
   document.removeEventListener('click',outside,true);
   field.removeEventListener('focusout',leaveUnchanged);
   active=undefined;
   form.classList.remove('inline-row-active');
   if(restoreFocus)row.focus();
  };
  const leaveUnchanged=event=>{
   const next=event.relatedTarget;
   if(active&&!saving&&next&&!field.contains(next)&&snapshot()===active.original)active.close(false);
  };
  const outside=event=>{
   if(!dialog.open||!form.isConnected||field.contains(event.target))return;
   if(snapshot()===active.original){
    active.close(false);
    return;
   }
   event.preventDefault();
   event.stopImmediatePropagation();
   void commit(Boolean(event.target.closest('.dialog-close')));
  };
  const open=()=>{
   const current=dialog.querySelector('.inline-row-active');
   if(current&&current!==form)return;
   if(active)return;
   field.hidden=false;
   row.hidden=true;
   footer.hidden=false;
   active={close,field,original:snapshot()};
   document.addEventListener('click',outside,{capture:true,signal:editScope.signal});
   field.addEventListener('focusout',leaveUnchanged,{signal:editScope.signal});
   form.classList.add('inline-row-active');
   controls[0]?.focus();
  };
  row.ondblclick=open;
  row.onkeydown=event=>{
   if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}
  };
 }
}

function bindInlineForm(id, save, reopen){
 enableInlineRows(document.getElementById(id),save,reopen);
}

function clientFields(client){
 return field('Nombre','firstName',client.firstName,'text','maxlength="100"')
  +field('Apellidos','lastName',client.lastName,'text','maxlength="100"')
  +field('Teléfono','phone',client.phone,'tel','maxlength="30"')
  +field('Email','email',client.email,'email','maxlength="254"')
  +field('NIF','nif',client.nif,'text','maxlength="30"')
  +field('Dirección de facturación','address',client.address,'text','maxlength="500"')
  +area('Notas del cliente','notes',client.notes);
}

function bindClientFields(client,reopen){
 bindInlineForm('inline-client',data=>api('clients/'+client.id,'PUT',{
  ...Object.fromEntries(data),revision:client.revision
 }),reopen);
}

function clientHistory(clientId,except){
 const rows=state.bookings.filter(b=>b.clientId===clientId&&b.id!==except)
  .sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
 return `<h3>Citas del cliente</h3>${rows.length?`<ul class="client-appointment-history">${rows.map(b=>`<li><button type="button" class="row-action" data-manage-booking="${esc(b.id)}">${esc(b.date)} · ${esc(b.time)} · ${esc(service(b.service))}</button> <small>${esc(statuses[b.status])}</small></li>`).join('')}</ul>`:'<p>No hay otras citas registradas.</p>'}`;
}

function showBooking(key){
 const row=state.bookings.find(b=>b.id===key);
 if(!row)return;
 const client=state.clients.find(c=>c.id===row.clientId);
 if(dialog.open)dialog.close();
 const scheduleFields=row.status==='cancelled'?'':field('Fecha','date',row.date,'date','required')
  +field('Hora','time',row.time,'time','required')
  +field('Duración, minutos','duration',row.duration,'number','required min="1" step="1"')
  +serviceChecklist(row.service.split('|'));
 const reopen=()=>showBooking(key);
 const statusOptions=Object.entries(statuses).filter(([id])=>['pending','confirmed','completed','cancelled'].includes(id))
  .map(([id,label])=>`<option value="${id}" ${id===row.status?'selected':''}>${esc(label)}</option>`).join('');
 $('#client-detail').innerHTML=`<h2>${esc(client?fn(client):row.name)}</h2>
  <div class="appointment-columns${client?'':' appointment-columns-single'}">
  <section class="appointment-column" aria-labelledby="appointment-details-title">
  <h3 id="appointment-details-title">Cita</h3>
  ${inlineForm('inline-booking',scheduleFields+area('Nota de la cita','notes',row.notes))}
  ${inlineForm('inline-booking-status',select('Estado','status',statusOptions))}
  <div class="detail-line"><span>Fin</span><strong>${esc(bookingFinishFormat.format(bookingEnd(row.date,row.time,row.duration)))}</strong></div>
  ${row.status==='cancelled'?`<div class="detail-line"><span>Fecha y hora</span><strong>${esc(row.date)} · ${esc(row.time)}</strong></div><div class="detail-line"><span>Servicio</span><strong>${esc(service(row.service))}</strong></div><div class="detail-line"><span>Duración</span><strong>${row.duration} min</strong></div>`:''}
  ${row.status==='completed'&&!appointmentApp?receiptAction(row)+btn('Ficha técnica / materiales',`data-booking-visit="${row.id}"`):''}
  </section>
  ${client?`<section class="appointment-column" aria-labelledby="appointment-client-title"><h3 id="appointment-client-title">Ficha del cliente</h3>${contactPhone(client.phone)}${inlineForm('inline-client',clientFields(client))}</section>`:''}
  </div>
  ${clientHistory(row.clientId,key)}${visitHistory(row.clientId)}`;
 bindInlineForm('inline-booking',data=>{
  const selected=data.getAll('services');
  const duration=Number(data.get('duration'));
  const changed=row.status!=='cancelled'&&(data.get('date')!==row.date||data.get('time')!==row.time||
   duration!==row.duration||selected.slice().sort().join('|')!==row.service.split('|').sort().join('|'));
  return api('bookings/'+key,'PUT',{
   inline:true,action:changed?'reschedule':'notes',notes:data.get('notes'),expectedNotes:row.notes||'',
   expectedDate:row.date,expectedTime:row.time,expectedDuration:row.duration,expectedService:row.service,
   expectedStatus:row.status,...(changed?{date:data.get('date'),time:data.get('time'),duration,services:selected}:{})
  });
 },reopen);
 if(client)bindClientFields(client,reopen);
 bindInlineForm('inline-booking-status',data=>{
  const next=data.get('status');
  if(next===row.status)return;
  const action=next==='cancelled'?'cancel':next==='confirmed'&&row.status==='pending'?'confirm':next==='completed'&&row.status==='confirmed'?'complete':'status';
  return api('bookings/'+key,'PUT',{inline:true,action,status:next,expectedStatus:row.status,expectedDate:row.date,expectedTime:row.time});
 },reopen);
 dialog.showModal();
}

function showClient(key){
 const client=state.clients.find(c=>c.id===key);
 if(!client)return;
 if(dialog.open)dialog.close();
 const reopen=()=>showClient(key);
 $('#client-detail').innerHTML=`<h2>${esc(fn(client))}</h2>${contactPhone(client.phone)}
  ${inlineForm('inline-client',clientFields(client))}
  ${clientHistory(key)}${visitHistory(key)}`;
 bindClientFields(client,reopen);
 dialog.showModal();
}
async function perform(action,message='Guardado.'){try{await action();await refresh();feedback(message)}catch(e){feedback(e.message)}}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)}
const csv=rows=>rows.map(r=>r.map(v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(';')).join('\r\n');
function incomeRows(rows){return [['ID','Fecha de cobro','Concepto','Categoría','Cliente ID','Cita ID','Importe recibido EUR','Forma de cobro','Número de documento','Notas','Archivado'],...rows.map(x=>[x.id,x.date,x.description,x.category,x.clientId,x.bookingId,(x.amountCents/100).toFixed(2),paymentMethods[x.paymentMethod],x.documentNumber,x.notes,x.archived])]}
function expenseRows(rows){return [['ID','Fecha','Categoría','Descripción','Material','Proveedor','Cantidad','Ud.','Precio sin impuesto EUR','Base EUR','Impuesto EUR','Total EUR','Número de factura','Estado de pago','Fecha de pago','Archivado'],...rows.map(x=>[x.id,x.date,x.category,x.description,x.materialSnapshot,x.supplierSnapshot,x.quantity,x.unit,...[x.priceCents,x.netCents,x.taxCents].map(value=>Number.isFinite(value)?(value/100).toFixed(2):''),(x.totalCents/100).toFixed(2),x.invoiceNumber,x.paymentStatus,x.paidDate,x.archived])]}
async function exportPackage(){const b=$('#export-package');b.disabled=true;try{feedback('Preparando documentos y registros…');const rows=[...state.expenses,...(state.shopExpenseHistory||[])].filter(x=>inPeriod(x.date)),receipts=state.incomes.filter(x=>inPeriod(x.date)&&incomeMatchesMode(x,financeMode)),ids=new Set(rows.map(x=>x.id)),incomeIds=new Set(receipts.map(x=>x.id)),docs=state.documents.filter(d=>inPeriod(d.date)||d.entityType==='expenses'&&ids.has(d.entityId)||d.entityType==='incomes'&&incomeIds.has(d.entityId)),files=[{name:'incomes.csv',data:'\ufeff'+csv(incomeRows(receipts))},{name:'expenses.csv',data:'\ufeff'+csv(expenseRows(rows))},{name:'clients.csv',data:'\ufeff'+csv([['ID','Nombre','Apellidos','Teléfono','Email','NIF','Dirección'],...state.clients.map(c=>[c.id,c.firstName,c.lastName,c.phone,c.email,c.nif,c.address])])},{name:'suppliers.json',data:JSON.stringify(state.suppliers,null,2)},{name:'materials.json',data:JSON.stringify(state.materials,null,2)},{name:'orders.json',data:JSON.stringify(state.orders.filter(o=>inPeriod(o.date)),null,2)},{name:'documents.json',data:JSON.stringify(docs,null,2)},{name:'audit.json',data:JSON.stringify(await api('audit'),null,2)},{name:'README.txt',data:`CULT SPAIN · Exportación ${from} — ${to}.\nIngresos seleccionados por fecha de cobro y gastos por fecha del documento, incluido el archivo para revisar el historial; los registros archivados no se suman a los informes.\nDocumentos: fecha dentro del periodo o vínculo con un ingreso o gasto del periodo. Los importes no implican deducibilidad fiscal automática.\nPaquete para asesoría. No es una declaración presentada. Huellas SHA-256 de originales en documents.json.\n`}];for(const d of docs){const r=await fetch('/api/admin/documents/'+d.id);if(!r.ok)throw Error('No se ha podido obtener el archivo '+d.name);files.push({name:'documents/'+d.id+'-'+d.name.replace(/[^\p{L}\p{N}._ -]/gu,'_'),data:new Uint8Array(await r.arrayBuffer())})}download(await zipFiles(files),`cult-accounting-${from}-${to}.zip`);feedback('Paquete para asesoría preparado.')}catch(e){feedback(e.message)}finally{b.disabled=false}}
function printOrder(key){const o=state.orders.find(x=>x.id===key),s=JSON.parse(o.supplierSnapshot),w=window.open('','_blank');if(!w)return feedback('Permite abrir la ventana para imprimir el pedido.');w.document.write(`<!doctype html><html lang="es"><meta charset="utf-8"><title>${esc(o.reference)}</title><style>body{font:14px Arial;margin:50px;color:#111}h1{font-size:26px}table{width:100%;border-collapse:collapse;margin:30px 0}th,td{padding:12px;border-bottom:1px solid #ccc;text-align:left}.muted{color:#555}button{padding:10px 20px}@media print{button{display:none}}</style><h1>CULT SPAIN · Pedido de compra</h1><p>${esc(o.reference)} · ${esc(o.date)}</p><p class="muted">Documento de pedido. No es una factura fiscal. No se ha enviado al proveedor.</p><h3>Proveedor: ${esc(s.name)}</h3><p>NIF/CIF: ${esc(s.nif)}<br>${esc(s.address)}<br>${esc(s.email)} · ${esc(s.phone)}</p><table><thead><tr><th>Material</th><th>Cantidad</th><th>Precio sin impuesto</th><th>Importe</th></tr></thead><tbody>${o.lines.map(l=>`<tr><td>${esc(l.name)}</td><td>${l.quantity} ${esc(l.unit)}</td><td>${eu(l.priceCents)}</td><td>${eu(l.totalCents)}</td></tr>`).join('')}</tbody></table><h3>Total sin impuestos: ${eu(o.totalCents)}</h3><p>${esc(o.notes)}</p><button onclick="window.print()">Imprimir / Guardar PDF</button></html>`);w.document.close()}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const key=b.dataset.id;if(b.hasAttribute('data-new-salon-service'))return editSalonService();if(b.dataset.editSalonService)return editSalonService(b.dataset.editSalonService);if(b.hasAttribute('data-toggle-service-archive')){includeArchived=!includeArchived;return serviceView();}if(b.dataset.archiveSalonService){const s=services.find(s=>s.id===b.dataset.archiveSalonService);return perform(()=>api('services/'+s.id,'PUT',{action:s.active?'archive':'restore',revision:s.revision}),'Servicio actualizado.');}if(b.hasAttribute('data-create-booking'))return createBooking(b.dataset.createBooking||agendaDate);if(b.dataset.view)return switchView(b.dataset.view);if(b.dataset.manageRecord)return manageRecord(b.dataset.manageRecord,key);if(b.dataset.manageFinance)return manageFinance(b.dataset.manageFinance,key);if(b.dataset.new)return edit(b.dataset.new);if(b.dataset.newIncomeBooking)return editIncome(null,{bookingId:b.dataset.newIncomeBooking});if(b.dataset.edit){if(dialog.open)dialog.close();return edit(b.dataset.edit,key)}if(b.dataset.manageBooking)return showBooking(b.dataset.manageBooking);if(b.dataset.client)return showClient(b.dataset.client);if(b.dataset.expenseMaterial){const m=state.materials.find(m=>m.id===b.dataset.expenseMaterial);return edit('expenses',null,{category:'Materiales',materialId:m.id,supplierId:m.supplierId,description:m.name,priceCents:m.priceCents,unit:m.unit})}if(b.dataset.uploadType)return uploadModal(b.dataset.uploadType,key||'');if(b.dataset.editDocument)return editDocument(b.dataset.editDocument);if(b.dataset.printOrder)return printOrder(b.dataset.printOrder);if(b.dataset.archive)return archiveRecord(b.dataset.archive,key);if(b.dataset.booking){if(b.dataset.booking==='reschedule')return rescheduleBooking(key);if(b.dataset.booking==='status'){const row=state.bookings.find(x=>x.id===key);openModal('Cambiar estado de la cita',select('Estado','status',Object.entries(statuses).filter(([key])=>['pending','confirmed','completed','cancelled'].includes(key)).map(([key,label])=>`<option value="${key}" ${key===row.status?'selected':''}>${label}</option>`).join(''))+`<p class="caption span-2">El estado de la cita no modifica los cobros registrados. Cancelada la oculta del calendario y conserva el historial.</p>`,d=>api('bookings/'+key,'PUT',{action:'status',status:d.get('status'),expectedDate:row.date,expectedTime:row.time,expectedStatus:row.status}));return;}if(b.dataset.booking==='pay'){openModal('Registrar cobro en el salón',field('Importe recibido, €','amount','','number','required min="0.01" max="1000000" step="0.01"')+`<p class="caption span-2">Introduce el importe realmente recibido en el salón. No hay una tarifa automática ni un pago online.</p>`,d=>api('bookings/'+key,'PUT',{action:'pay',paidCents:Math.round(Number(d.get('amount'))*100),date:today()}));return}if(b.dataset.booking==='confirm')return rescheduleBooking(key,true);if(b.dataset.booking==='cancel'){const row=state.bookings.find(x=>x.id===key);if(dialog.open)dialog.close();const label=row.status==='pending'?'Rechazar solicitud':'Cancelar cita';openModal(label,`<p class="caption span-2"><strong>${esc(row.name)}</strong><br>${esc(row.date)} · ${esc(row.time)} · ${esc(service(row.service))}<br>Se libera el horario y se conserva la cita en el historial.</p>`+area('Motivo (opcional)','reason'),d=>api('bookings/'+key,'PUT',{action:'cancel',reason:d.get('reason'),expectedDate:row.date,expectedTime:row.time,expectedStatus:row.status}));$('#editor-form button[type=submit]').textContent=label;return;}if(dialog.open)dialog.close();return perform(()=>api('bookings/'+key,'PUT',{action:b.dataset.booking,date:today()}),'Cita actualizada.')}if(b.dataset.resetDay){const x={...state.exceptions};delete x[b.dataset.resetDay];return perform(()=>api('schedule','PUT',{week:state.week,exceptions:x}),'Horario habitual restaurado.')}if(b.dataset.orderStatus){const o=state.orders.find(x=>x.id===b.dataset.orderStatus);openModal('Estado del pedido',select('Estado','status',Object.entries(statuses).filter(([k])=>['draft','ordered','received','cancelled'].includes(k)).map(([v,l])=>`<option value="${v}" ${o.status===v?'selected':''}>${l}</option>`).join('')),d=>api('orders/'+o.id,'PUT',{action:'status',status:d.get('status'),supplierId:o.supplierId,revision:o.revision}))}});
$('#admin-section').onchange=e=>switchView(e.target.value);
renderNavigation();rememberNavigation();
$('.dialog-close').onclick=()=>dialog.close();window.addEventListener('hashchange',()=>{const v=location.hash.slice(1);if(labels[v]&&v!==view)switchView(v)});window.addEventListener('focus',()=>{if(!dialog.open&&view!=='schedule'&&Date.now()-lastRefreshAt>60000)refresh()});await refresh();

setInterval(()=>{if(!dialog.open&&['bookings','overview'].includes(view)&&document.visibilityState==='visible'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))refresh()},15000);

const requestedBooking=new URL(location.href).searchParams.get('booking');if(appointmentApp&&requestedBooking&&state){const requested=state.bookings.find(b=>b.id===requestedBooking);if(requested){agendaDate=requested.date;switchView('bookings');showBooking(requested.id);}}

document.addEventListener('icloud-updated',refresh);

function visitHistory(clientId){
 const archivedVisits=(state.visits||[]).filter(v=>v.clientId===clientId&&v.archived);
 const visits=(state.visits||[]).filter(v=>v.clientId===clientId&&!v.archived).sort((a,b)=>b.date.localeCompare(a.date));
 return `<section class="visit-history"><h3>Historial de visitas y materiales</h3><p>${btn('+ Registrar visita',`data-new-visit="${clientId}"`)}</p>${visits.length?visits.map(v=>`<article class="visit-card"><header><strong>${esc(v.date)} · ${esc(v.service)}</strong>${v.stylist?`<small>Profesional: ${esc(v.stylist)}</small>`:''}</header>${v.materials.length?`<h4>Materiales utilizados</h4><ul>${v.materials.map(m=>`<li><strong>${esc(m.name)}</strong> · ${esc(m.quantity)} ${esc(m.unit)}${m.notes?` — ${esc(m.notes)}`:''}</li>`).join('')}</ul>`:'<p>Materiales no registrados.</p>'}${[['Fórmula / mezcla',v.formula],['Trabajo realizado / observaciones',v.notes],['Resultado',v.result],['Recomendaciones / próxima visita',v.recommendations]].filter(([,value])=>value).map(([label,value])=>`<h4>${label}</h4><p class="visit-notes">${esc(value)}</p>`).join('')}<div class="tools">${btn('Editar visita',`data-edit-visit="${v.id}"`)}${btn('Archivar',`data-archive-visit="${v.id}"`)}</div></article>`).join(''):'<p>Las visitas anteriores aparecen en las citas. Añade su ficha técnica para conservar materiales y fórmulas.</p>'}${archivedVisits.length?`<details><summary>Fichas archivadas (${archivedVisits.length})</summary>${archivedVisits.map(v=>`<p>${esc(v.date)} · ${esc(v.service)} ${btn('Restaurar',`data-restore-visit="${v.id}"`)}</p>`).join('')}</details>`:''}</section>`;
}
function editVisit(clientId,key,bookingId){
 const old=(state.visits||[]).find(v=>v.id===key),booking=state.bookings.find(b=>b.id===(old?.bookingId||bookingId)),r=old||{};
 if(dialog.open)dialog.close();const linked=(state.bookings||[]).filter(b=>b.clientId===clientId&&b.status==='completed'&&(!(state.visits||[]).some(v=>v.bookingId===b.id)||b.id===r.bookingId));
 openModal(old?'Editar ficha técnica':'Registrar visita',select('Cita completada (opcional)','bookingId','<option value="">Visita sin cita / anterior</option>'+linked.map(b=>`<option value="${b.id}" ${b.id===(r.bookingId||bookingId)?'selected':''}>${esc(b.date)} · ${esc(service(b.service))}</option>`).join(''))+field('Fecha de la visita','date',r.date||booking?.date||today(),'date','required')+field('Servicios realizados','service',r.service||(booking?service(booking.service):''),'text','required maxlength="500"')+field('Profesional','stylist',r.stylist,'text','maxlength="100"')+`<div class="span-2" id="visit-materials"></div><div class="span-2">${btn('+ Material utilizado','type="button" id="add-visit-material"')}</div>`+area('Fórmula / mezcla y tiempos','formula',r.formula)+area('Trabajo realizado / observaciones','notes',r.notes)+area('Resultado','result',r.result)+area('Recomendaciones / próxima visita','recommendations',r.recommendations)+`<p class="caption span-2">La ficha conserva lo utilizado en esta visita. Guardarla no genera una compra ni un cobro.</p>`,d=>api('visits'+(old?'/'+old.id:''),old?'PUT':'POST',{...Object.fromEntries(d),clientId,revision:old?.revision,materials:[...document.querySelectorAll('.visit-material-line')].map(el=>({materialId:el.querySelector('[name=materialId]').value,name:el.querySelector('[name=materialName]').value,quantity:Number(el.querySelector('[name=materialQuantity]').value),unit:el.querySelector('[name=materialUnit]').value,notes:el.querySelector('[name=materialNotes]').value}))}),()=>showClient(clientId));
 const f=$('#editor-form');if(old)f.elements.bookingId.disabled=true;
 f.elements.bookingId.onchange=()=>{const b=linked.find(b=>b.id===f.elements.bookingId.value);if(b){f.elements.date.value=b.date;f.elements.service.value=service(b.service)}};
 function line(m={}){const el=document.createElement('div');el.className='visit-material-line';el.innerHTML=select('Material del catálogo','materialId','<option value="">Otro material / entrada manual</option>'+state.materials.filter(x=>!x.archived||x.id===m.materialId).map(x=>`<option value="${x.id}" ${x.id===m.materialId?'selected':''}>${esc(x.name)}</option>`).join(''))+field('Nombre del material','materialName',m.name,'text','required maxlength="180"')+field('Cantidad utilizada','materialQuantity',m.quantity||1,'number','required min="0.001" max="100000" step="0.001"')+field('Unidad (g, ml, ud.)','materialUnit',m.unit||'g','text','required maxlength="30"')+field('Zona / tono / detalle','materialNotes',m.notes,'text','maxlength="500"')+btn('Quitar','type="button"','remove-material');$('#visit-materials').append(el);el.querySelector('select').onchange=()=>{const material=state.materials.find(x=>x.id===el.querySelector('select').value);if(material){el.querySelector('[name=materialName]').value=material.name;el.querySelector('[name=materialUnit]').value=material.unit;}};el.querySelector('button').onclick=()=>el.remove();}
 $('#add-visit-material').onclick=()=>line();(r.materials||[]).forEach(line);
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.newVisit)return editVisit(b.dataset.newVisit);if(b.dataset.editVisit){const v=state.visits.find(v=>v.id===b.dataset.editVisit);return editVisit(v.clientId,v.id);}if(b.dataset.bookingVisit){const booking=state.bookings.find(x=>x.id===b.dataset.bookingVisit),v=(state.visits||[]).find(v=>v.bookingId===booking.id);return editVisit(booking.clientId,v?.id,booking.id);}if(b.dataset.archiveVisit||b.dataset.restoreVisit){const restore=!!b.dataset.restoreVisit,v=state.visits.find(v=>v.id===(b.dataset.archiveVisit||b.dataset.restoreVisit));return openModal(restore?'Restaurar ficha técnica':'Archivar ficha técnica',field('Motivo','reason','','text','required maxlength="500"'),d=>api('visits/'+v.id,'PUT',{action:restore?'restore':'archive',revision:v.revision,reason:d.get('reason')}),()=>showClient(v.clientId));}if(b.id==='check-stripe'){b.disabled=true;(async()=>{try{const result=await api('stripe','POST',{});$('#stripe-status').textContent=`Conexión verificada · ${result.mode==='live'?'Producción':'Pruebas'} · ${result.country||''}. ${result.chargesEnabled?'Cuenta habilitada para cobros.':'Stripe todavía no habilita cobros en esta cuenta.'}`;feedback('Conexión Stripe verificada.');}catch(error){feedback(error.message);}finally{b.disabled=false;}})();}});
