import {catalogueCopy} from './shop-copy';
import {cataloguePhoto,catalogueCode} from './shop-photos';
import {env} from 'cloudflare:workers';
import {InputError,text,required,cents,date,email,sniffFile} from './accounting';
import {admin,sameOrigin,database,all,one,stmt,camel,id,now,auditStmt,guardedBatch,revisionBatch} from './store';
import {ensureShop} from './shop-schema';
const json=(data:any,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const categories=['champu','acondicionador','mascarilla','aceite','tratamiento','styling','barba','otros'];
const orderStatuses=['requested','contacted','preparing','ready','shipped','completed','cancelled'];
function integer(value:any,label:string,nullable=false){if(nullable&&(value===null||value===''))return null;if(!Number.isSafeInteger(value)||value<0||value>1000000)throw new InputError(`Revisa ${label}.`);return value;}
const imageURL=(image:any,privateImage=false)=>`/api/${privateImage?'admin/':''}shop/images/${image.id}`;
async function products(privateData=false){
 const rows=await all(`SELECT * FROM shop_products ${privateData?'':"WHERE archived=0 AND published=1"} ORDER BY name`),images=await all('SELECT id,product_id FROM shop_images WHERE archived=0 ORDER BY created_at,id');
 return rows.map(p=>{
  const photos=images.filter(i=>i.product_id===p.id).map(i=>({id:i.id,url:imageURL(i,privateData)}));
  const copy=catalogueCopy(p.name,p.brand),category=p.category==='otros'&&copy?copy.category:p.category,description=p.description||copy?.description||'';
  const fallback=cataloguePhoto(p.name,p.brand,p.size);if(!photos.length&&fallback)photos.push({id:'',url:fallback});
  if(privateData)return {...camel(p),category,description,sku:p.sku||catalogueCode(p.name,p.brand,p.size),photos};
  return {id:p.id,name:copy&&p.name===p.name.toUpperCase()?copy.name:p.name,brand:p.brand,category,size:p.size,description,priceCents:p.price_cents,availability:p.stock===0?'out':'consult',photos};
 });
}
async function orders(){
 const rows=await all('SELECT o.*,c.first_name,c.last_name,c.phone,c.email,i.amount_cents AS paid_cents,i.archived AS income_archived,i.payment_method FROM shop_orders o JOIN shop_customers c ON c.id=o.customer_id LEFT JOIN shop_incomes i ON i.id=o.income_id ORDER BY o.created_at DESC LIMIT 1000');
 const lines=await all('SELECT * FROM shop_order_lines ORDER BY rowid');
 return rows.map(row=>({...camel(row),name:[row.first_name,row.last_name].filter(Boolean).join(' ')||'Sin nombre',paymentStatus:row.income_id&&!row.income_archived?'paid':'unpaid',paidCents:row.income_id&&!row.income_archived?row.paid_cents:0,lines:lines.filter(l=>l.order_id===row.id).map(camel)}));
}
export async function putProduct(key:string|undefined,b:any,actor:string){
 const old=key?await one('SELECT * FROM shop_products WHERE id=?',[key]):null;
 if(key&&!old)throw new InputError('Producto no encontrado.',404);
 if(old&&b.revision!==old.revision)throw new InputError('El producto ha cambiado. Actualiza la página.',409);
 if(old&&b.action==='price'){
  const price=b.priceCents===null?null:cents(b.priceCents);if(price===0)throw new InputError('Introduce un precio mayor que cero.');
  await revisionBatch('shop_products',key!,old.revision,[stmt('UPDATE shop_products SET price_cents=?,revision=revision+1,updated_at=? WHERE id=?',[price,now(),key]),auditStmt(actor,'shop_products',key!,'retail_price',old,{priceCents:price})]);return {id:key,revision:old.revision+1,priceCents:price};
 }
 if(old&&['archive','restore'].includes(b.action)){
  const archived=b.action==='archive'?1:0;await revisionBatch('shop_products',key!,old.revision,[stmt('UPDATE shop_products SET archived=?,published=CASE WHEN ?=1 THEN 0 ELSE published END,revision=revision+1,updated_at=? WHERE id=?',[archived,archived,now(),key]),auditStmt(actor,'shop_products',key!,b.action,old,{archived})]);return {id:key};
 }
 const price=b.priceCents===null||b.priceCents===undefined?null:cents(b.priceCents);
 if(price===0)throw new InputError('Introduce un precio mayor que cero o déjalo sin confirmar.');
 if(!categories.includes(b.category))throw new InputError('Selecciona una categoría.');
 const supplierId=b.supplierId===undefined?(old?.supplier_id||null):b.supplierId||null;if(supplierId&&!await one('SELECT id FROM suppliers WHERE id=? AND (archived=0 OR id=?)',[supplierId,old?.supplier_id||'']))throw new InputError('Proveedor no encontrado.');
 const values:any={supplier_id:supplierId,name:required(b.name,'Producto',180),brand:text(b.brand,100),category:b.category,size:text(b.size,80),sku:text(b.sku,100),description:text(b.description,3000),price_cents:price,cost_cents:old?old.cost_cents:cents(b.costCents??0),stock:integer(b.stock??null,'las existencias',true),published:b.published===true?1:0,updated_at:now()};
 const keyId=key||id();if(!old){values.id=keyId;values.created_at=values.updated_at;}
 const fields=Object.keys(values),command=old?stmt(`UPDATE shop_products SET ${fields.map(f=>f+'=?').join(',')},revision=revision+1 WHERE id=?`,[...Object.values(values),keyId]):stmt(`INSERT INTO shop_products(${fields.join(',')}) VALUES(${fields.map(()=>'?')})`,Object.values(values));
 const commands=[command,auditStmt(actor,'shop_products',keyId,old?'update':'create',old,values)];
 if(values.stock!==(old?.stock??null)){
  const reason=old?required(b.stockReason,'Motivo del ajuste de existencias',500):'Inventario inicial';
  if(values.stock===null&&old?.stock!==null)throw new InputError('Las existencias confirmadas se corrigen con un inventario, no se eliminan.');
  if(values.stock!==null)commands.push(stockMovement({productId:keyId,kind:old?.stock===null||!old?'initial':'adjustment',delta:values.stock-(old?.stock??0),before:old?.stock??null,after:values.stock,cost:values.cost_cents,date:now().slice(0,10),reason,actor}));
 }
if(old)await revisionBatch('shop_products',keyId,old.revision,commands);else await database().batch(commands);return {id:keyId};
}
export async function importMaterials(ids:any,actor:string){
 if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(x=>typeof x!=='string'))throw new InputError('Selecciona los materiales que quieres trasladar.');
 const materials=[];for(const key of new Set<string>(ids)){const m=await one('SELECT * FROM materials WHERE id=? AND archived=0',[key]);if(!m)throw new InputError('El material ha cambiado. Actualiza la página.',409);materials.push(m);}
 const commands:D1PreparedStatement[]=[],conditions:string[]=[],args:any[]=[];
 for(const m of materials){
  if(await one('SELECT id FROM shop_products WHERE source_material_id=?',[m.id]))throw new InputError('Este material ya se ha trasladado.',409);
  const productId=id(),stamp=now(),name=m.name.replace(/^B\s*&\s*K\s*/i,'').trim();
  const category=catalogueCopy(name,m.brand)?.category||(/SHAMPOO|CHAMP[UÚ]/i.test(name)?'champu':/CONDITIONER/i.test(name)?'acondicionador':/MASK/i.test(name)?'mascarilla':/OIL/i.test(name)?'aceite':'otros');
  conditions.push('EXISTS(SELECT 1 FROM materials WHERE id=? AND revision=? AND archived=0)');args.push(m.id,m.revision);
  // Existing material prices are purchase costs; retail prices and stock remain unconfirmed.
  commands.push(stmt('INSERT INTO shop_products(id,created_at,updated_at,name,brand,category,size,sku,cost_cents,supplier_id,source_material_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[productId,stamp,stamp,name,m.brand,category,m.sku,catalogueCode(name,m.brand,m.sku),m.price_cents,m.supplier_id,m.id]),stmt('UPDATE materials SET archived=1,revision=revision+1,updated_at=? WHERE id=?',[stamp,m.id]),auditStmt(actor,'materials',m.id,'move_to_shop',m,{productId}),auditStmt(actor,'shop_products',productId,'import_material',null,{materialId:m.id,costCents:m.price_cents}));
 }
 await guardedBatch(conditions.join(' AND '),args,commands);return {count:materials.length};
}
export async function createShopOrder(b:any){
 const requestKey=required(b.requestKey,'Solicitud',80);if(!/^[a-f0-9-]{36}$/.test(requestKey))throw new InputError('Actualiza la cesta y vuelve a intentarlo.');
 const duplicate=await one('SELECT reference FROM shop_orders WHERE request_key=?',[requestKey]);if(duplicate)return {reference:duplicate.reference};
 const firstName=required(b.firstName,'Nombre',100),lastName=text(b.lastName,100),phone=text(b.phone,30),mail=email(b.email);
 if(!phone&&!mail)throw new InputError('Añade un teléfono o un email para contactar contigo.');if(phone&&!/^[+0-9 ()-]{6,30}$/.test(phone))throw new InputError('Revisa el teléfono.');
 if(!['pickup','shipping'].includes(b.delivery))throw new InputError('Selecciona cómo quieres recibir el pedido.');
 const shipping=b.delivery==='shipping',address=shipping?required(b.address,'Dirección',500):'',city=shipping?required(b.city,'Localidad',100):'',postal=shipping?required(b.postalCode,'Código postal',5):'';
 if(shipping&&!/^\d{5}$/.test(postal))throw new InputError('Revisa el código postal de España.');
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>30)throw new InputError('Añade entre 1 y 30 productos.');
 const quantities=new Map<string,number>();for(const item of b.items){const key=required(item.id,'Producto',80),qty=integer(item.quantity,'la cantidad');if(!qty||qty>99)throw new InputError('Entre 1 y 99 unidades por producto.');quantities.set(key,(quantities.get(key)||0)+qty);if(quantities.get(key)!>99)throw new InputError('Máximo 99 unidades por producto.');}
 const lines:any[]=[],conditions:string[]=[],args:any[]=[];
 for(const [key,qty]of quantities){const p=await one('SELECT * FROM shop_products WHERE id=? AND archived=0 AND published=1',[key]);if(!p||p.stock!==null&&p.stock<qty)throw new InputError('Un producto no está disponible en esa cantidad. Actualiza la cesta.',409);lines.push({...p,quantity:qty});conditions.push('EXISTS(SELECT 1 FROM shop_products WHERE id=? AND revision=? AND archived=0 AND published=1 AND (stock IS NULL OR stock>=?))');args.push(key,p.revision,qty);}
 const matches=(await all('SELECT * FROM shop_customers')).filter(c=>c.first_name.toLowerCase()===firstName.toLowerCase()&&c.last_name.toLowerCase()===lastName.toLowerCase()&&(phone&&c.phone.replace(/\D/g,'')===phone.replace(/\D/g,'')||mail&&c.email.toLowerCase()===mail.toLowerCase()));
 const clientId=matches.length===1?matches[0].id:id(),key=id(),stamp=now(),reference='CS-'+stamp.slice(0,10).replaceAll('-','')+'-'+key.slice(0,8).toUpperCase();
 const subtotal=lines.some(l=>l.price_cents===null)?null:cents(lines.reduce((sum,l)=>sum+l.quantity*l.price_cents,0));
 const commands:D1PreparedStatement[]=[];
 if(matches.length!==1)commands.push(stmt('INSERT INTO shop_customers(id,created_at,updated_at,first_name,last_name,phone,email,notes) VALUES(?,?,?,?,?,?,?,?)',[clientId,stamp,stamp,firstName,lastName,phone,mail,'Cliente de tienda CULT SPAIN']));
 commands.push(stmt('INSERT INTO shop_orders(id,reference,request_key,created_at,updated_at,customer_id,delivery,address,postal_code,city,notes,subtotal_cents,shipping_cents) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[key,reference,requestKey,stamp,stamp,clientId,b.delivery,address,postal,city,text(b.notes,1000),subtotal,shipping?null:0]));
 for(const l of lines)commands.push(stmt('INSERT INTO shop_order_lines(id,order_id,product_id,name,size,quantity,price_cents) VALUES(?,?,?,?,?,?,?)',[id(),key,l.id,l.name,l.size,l.quantity,l.price_cents]));
 commands.push(auditStmt('shop-request','shop_orders',key,'create',null,{reference,clientId,delivery:b.delivery}));
 try{await guardedBatch(conditions.join(' AND '),args,commands);}catch(error){const saved=await one('SELECT reference FROM shop_orders WHERE request_key=?',[requestKey]);if(saved)return {reference:saved.reference};throw error;}
 return {reference};
}
export async function createManualOrder(b:any,actor:string){
 const requestKey=required(b.requestKey,'Solicitud',80);if(!/^[a-f0-9-]{36}$/.test(requestKey))throw new InputError('Actualiza el formulario.');
 const previous=await one('SELECT id,reference FROM shop_orders WHERE request_key=?',[requestKey]);if(previous)return previous;
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>30)throw new InputError('Añade entre 1 y 30 productos.');
 const paid=b.paid===true,payDate=date(b.date),seen=new Set<string>(),lines:any[]=[],conditions:string[]=[],args:any[]=[];
 for(const item of b.items){const key=required(item.id,'Producto',80);if(seen.has(key))throw new InputError('Agrupa las unidades de un mismo producto en una línea.');seen.add(key);const qty=integer(item.quantity,'la cantidad');if(!qty||qty>999)throw new InputError('Revisa las unidades.');const price=cents(item.priceCents);if(!price)throw new InputError('Introduce el precio de venta acordado.');const p=await one('SELECT * FROM shop_products WHERE id=? AND archived=0',[key]);if(!p)throw new InputError('Producto no encontrado.');if(paid&&(p.stock===null||p.stock<qty))throw new InputError('Confirma existencias suficientes de '+p.name+' en Almacén.',409);lines.push({...p,quantity:qty,salePrice:price});conditions.push('EXISTS(SELECT 1 FROM shop_products WHERE id=? AND revision=? AND archived=0)');args.push(key,p.revision);}
 const amount=cents(lines.reduce((sum,l)=>sum+l.quantity*l.salePrice,0));
 if(paid&&!['cash','card','transfer','other'].includes(b.paymentMethod))throw new InputError('Selecciona la forma de cobro.');
 const commands:D1PreparedStatement[]=[],stamp=now(),recordId=id(),reference='VM-'+payDate.replaceAll('-','')+'-'+recordId.slice(0,8).toUpperCase();
 let customerId=b.customerId?required(b.customerId,'Cliente',80):'';
 if(customerId&&!await one('SELECT id FROM shop_customers WHERE id=?',[customerId]))throw new InputError('Cliente no encontrado.');
 if(!customerId){
  const firstName=text(b.firstName,100),lastName=text(b.lastName,100),phone=text(b.phone,30),mail=email(b.email);
  if(firstName||lastName||phone||mail){customerId=id();commands.push(stmt('INSERT INTO shop_customers(id,created_at,updated_at,first_name,last_name,phone,email,notes) VALUES(?,?,?,?,?,?,?,?)',[customerId,stamp,stamp,firstName,lastName,phone,mail,'Cliente de venta manual']));}
  else{customerId='walk-in';commands.push(stmt("INSERT OR IGNORE INTO shop_customers(id,created_at,updated_at,first_name,notes) VALUES(?,?,?,'Venta en salón','system:walk-in')",[customerId,stamp,stamp]));}
 }
 const incomeId=paid?id():null;
 if(paid)commands.push(stmt('INSERT INTO shop_incomes(id,created_at,updated_at,date,category,description,customer_id,amount_cents,payment_method,document_number,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[incomeId,stamp,stamp,payDate,'Productos','Venta en salón '+reference,customerId,amount,b.paymentMethod,reference,text(b.notes,1000)]));
 // Customer must exist before its receipt and order in the same atomic batch.
 commands.push(stmt('INSERT INTO shop_orders(id,reference,request_key,created_at,updated_at,customer_id,status,delivery,notes,subtotal_cents,shipping_cents,payment_status,income_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[recordId,reference,requestKey,stamp,stamp,customerId,paid?'completed':'requested','pickup',text(b.notes,1000),amount,0,paid?'paid':'unpaid',incomeId]));
 for(const l of lines){commands.push(stmt('INSERT INTO shop_order_lines(id,order_id,product_id,name,size,quantity,price_cents) VALUES(?,?,?,?,?,?,?)',[id(),recordId,l.id,l.name,l.size,l.quantity,l.salePrice]));if(paid)commands.push(stmt('UPDATE shop_products SET stock=stock-?,revision=revision+1,updated_at=? WHERE id=?',[l.quantity,stamp,l.id]),stockMovement({productId:l.id,kind:'sale',delta:-l.quantity,before:l.stock,after:l.stock-l.quantity,cost:l.cost_cents,date:payDate,reason:'Venta en salón '+reference,actor,orderId:recordId,eventKey:'sale:'+recordId+':'+l.id}));}
 commands.push(auditStmt(actor,'shop_orders',recordId,'manual_sale',null,{reference,paid,amountCents:amount,customerId}));
 try{await guardedBatch(conditions.join(' AND '),args,commands);}catch(error){const saved=await one('SELECT id,reference FROM shop_orders WHERE request_key=?',[requestKey]);if(saved)return saved;throw error;}
 return {id:recordId,reference};
}

export async function changeShopOrder(key:string,b:any,actor:string){
 const old=await one('SELECT * FROM shop_orders WHERE id=?',[key]);if(!old)throw new InputError('Pedido no encontrado.',404);
 if(b.revision!==old.revision)throw new InputError('El pedido ha cambiado. Actualiza la página.',409);
 if(b.action==='paid'){
  if(old.income_id)throw new InputError('El cobro ya está registrado. Corrígelo en Ingresos.',409);
  if(old.status==='cancelled')throw new InputError('Revisa primero el estado del pedido.');
  const amount=cents(b.amountCents);if(!amount)throw new InputError('Introduce el importe realmente recibido.');
  if(!['cash','card','transfer','other'].includes(b.paymentMethod))throw new InputError('Selecciona la forma de cobro.');
  const receipt=id(),stamp=now(),conditions=['EXISTS(SELECT 1 FROM shop_orders WHERE id=? AND revision=? AND income_id IS NULL)'],args:any[]=[key,old.revision];
  const commands:D1PreparedStatement[]=[];
  for(const l of await all('SELECT * FROM shop_order_lines WHERE order_id=?',[key])){
   const p=await one('SELECT * FROM shop_products WHERE id=?',[l.product_id]);
   if(p.stock===null)throw new InputError('Confirma las existencias en Almacén antes de registrar la venta de '+p.name+'.',409);
   if(p.stock<l.quantity)throw new InputError('No hay existencias suficientes de '+p.name+'. Revisa Almacén.',409);
   conditions.push('EXISTS(SELECT 1 FROM shop_products WHERE id=? AND stock=? AND revision=? AND stock>=?)');args.push(l.product_id,p.stock,p.revision,l.quantity);
   commands.push(stockMovement({productId:p.id,kind:'sale',delta:-l.quantity,before:p.stock,after:p.stock-l.quantity,cost:p.cost_cents,date:date(b.date),reason:'Venta '+old.reference,actor,orderId:key,eventKey:'sale:'+key+':'+p.id}));

   commands.push(stmt('UPDATE shop_products SET stock=CASE WHEN stock IS NULL THEN NULL ELSE stock-? END,revision=revision+1,updated_at=? WHERE id=?',[l.quantity,stamp,l.product_id]));
  }
  commands.push(stmt('INSERT INTO shop_incomes(id,created_at,updated_at,date,category,description,customer_id,amount_cents,payment_method,document_number,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[receipt,stamp,stamp,date(b.date),'Productos','Pedido '+old.reference,old.customer_id,amount,b.paymentMethod,old.reference,'Cobro vinculado al pedido '+old.reference]),stmt("UPDATE shop_orders SET income_id=?,payment_status='paid',updated_at=?,revision=revision+1 WHERE id=?",[receipt,stamp,key]),auditStmt(actor,'shop_orders',key,'paid',old,{incomeId:receipt,amountCents:amount,method:b.paymentMethod}));
  await guardedBatch(conditions.join(' AND '),args,commands);return {id:key,incomeId:receipt};
 }
 if(!orderStatuses.includes(b.status))throw new InputError('Selecciona un estado.');
 await revisionBatch('shop_orders',key,old.revision,[stmt('UPDATE shop_orders SET status=?,shipping_cents=?,notes=?,revision=revision+1,updated_at=? WHERE id=?',[b.status,b.shippingCents===null||b.shippingCents===undefined&&old.shipping_cents===null?null:cents(b.shippingCents??old.shipping_cents),text(b.notes,1000),now(),key]),auditStmt(actor,'shop_orders',key,'status',old,b)]);return {id:key};
}
function stockMovement(m:any){return stmt('INSERT INTO shop_stock_movements(id,created_at,date,product_id,kind,delta,stock_before,stock_after,unit_cost_cents,invoice_number,reason,actor,order_id,document_id,event_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[id(),now(),m.date,m.productId,m.kind,m.delta,m.before,m.after,m.cost,m.invoiceNumber||'',m.reason||'',m.actor,m.orderId||null,m.documentId||null,m.eventKey||null]);}
export async function changeStock(key:string,b:any,actor:string){
 const p=await one('SELECT * FROM shop_products WHERE id=? AND archived=0',[key]);if(!p)throw new InputError('Producto no encontrado.',404);if(b.revision!==p.revision)throw new InputError('Las existencias han cambiado. Actualiza Almacén.',409);
 if(!['initial','receipt','adjustment','return'].includes(b.kind))throw new InputError('Selecciona el tipo de movimiento.');
 const qty=integer(b.quantity,'la cantidad');if(b.kind!=='initial'&&p.stock===null)throw new InputError('Registra primero el inventario inicial.');if(b.kind==='initial'&&p.stock!==null)throw new InputError('Ya hay un inventario inicial. Usa una entrada o un ajuste.');
 if(['receipt','return'].includes(b.kind)&&!qty)throw new InputError('La cantidad debe ser al menos una unidad.');
 const after=['initial','adjustment'].includes(b.kind)?qty:p.stock+qty;integer(after,'las existencias finales');
 const reason=b.kind==='adjustment'?required(b.reason,'Motivo del ajuste',500):text(b.reason,500)||({initial:'Inventario inicial',receipt:'Entrada de mercancía',return:'Devolución de mercancía'} as any)[b.kind];
 const documentId=b.documentId?required(b.documentId,'Documento',80):null;if(documentId&&!await one('SELECT id FROM shop_documents WHERE id=?',[documentId]))throw new InputError('Documento no encontrado.');
 if(b.kind==='receipt'&&!documentId&&!text(b.invoiceNumber,100))throw new InputError('Indica el número de factura o adjunta el justificante de la entrada.');
 const cost=b.costCents===undefined?p.cost_cents:cents(b.costCents);
 if(cost!==p.cost_cents&&!documentId&&!text(b.invoiceNumber,100))throw new InputError('Indica la factura para actualizar el coste de compra.');
 await revisionBatch('shop_products',key,p.revision,[stmt('UPDATE shop_products SET stock=?,cost_cents=?,revision=revision+1,updated_at=? WHERE id=?',[after,cost,now(),key]),stockMovement({productId:key,kind:b.kind,delta:after-(p.stock??0),before:p.stock,after,cost,date:date(b.date),reason,actor,invoiceNumber:text(b.invoiceNumber,100),documentId}),auditStmt(actor,'shop_products',key,'stock',p,{kind:b.kind,stock:after,documentId,invoiceNumber:b.invoiceNumber,reason})]);return {id:key,stock:after};
}
export async function stockInventory(b:any,actor:string){
 if(!Array.isArray(b.products)||!b.products.length||b.products.length>100)throw new InputError('Selecciona los productos.');const qty=integer(b.quantity,'las unidades'),reason=required(b.reason,'Motivo del inventario',500),day=date(b.date),conditions:string[]=[],args:any[]=[],commands:D1PreparedStatement[]=[];
 for(const item of b.products){const p=await one('SELECT * FROM shop_products WHERE id=? AND archived=0',[required(item.id,'Producto',80)]);if(!p||p.revision!==item.revision)throw new InputError('El stock ha cambiado. Actualiza la página.',409);conditions.push('EXISTS(SELECT 1 FROM shop_products WHERE id=? AND revision=?)');args.push(p.id,p.revision);commands.push(stmt('UPDATE shop_products SET stock=?,revision=revision+1,updated_at=? WHERE id=?',[qty,now(),p.id]),stockMovement({productId:p.id,kind:p.stock===null?'initial':'adjustment',delta:qty-(p.stock??0),before:p.stock,after:qty,cost:p.cost_cents,date:day,reason,actor}),auditStmt(actor,'shop_products',p.id,'inventory',p,{stock:qty,reason}));}
 await guardedBatch(conditions.join(' AND '),args,commands);return {count:b.products.length};
}
export async function putPurchaseOrder(key:string|undefined,b:any,actor:string){
 const old=key?await one('SELECT * FROM shop_purchase_orders WHERE id=?',[key]):null;if(key&&!old)throw new InputError('Pedido no encontrado.',404);if(old&&b.revision!==old.revision)throw new InputError('El pedido ha cambiado. Actualiza la página.',409);
 if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>100)throw new InputError('Añade entre 1 y 100 productos.');if(!['draft','prepared','ordered','cancelled'].includes(b.status))throw new InputError('Selecciona un estado.');
 const supplierRow=await one('SELECT * FROM suppliers WHERE id=? AND archived=0',[required(b.supplierId,'Proveedor',80)]);if(!supplierRow)throw new InputError('Selecciona un proveedor activo.');
 const lines:any[]=[],seen=new Set();for(const item of b.lines){const product=await one('SELECT * FROM shop_products WHERE id=? AND archived=0',[required(item.productId,'Producto',80)]);if(!product)throw new InputError('Producto no encontrado.');if(product.supplier_id!==supplierRow.id)throw new InputError('Este producto pertenece a otro proveedor. Revisa la selección.');if(seen.has(product.id))throw new InputError('Agrupa las unidades de un mismo producto.');seen.add(product.id);const quantity=integer(item.quantity,'las unidades');if(!quantity)throw new InputError('Al menos una unidad por producto.');lines.push({id:id(),productId:product.id,name:product.name,sku:product.sku||catalogueCode(product.name,product.brand,product.size),size:product.size,quantity});}
 const recordId=key||id(),stamp=now(),day=date(b.date),supplier=supplierRow.name,notes=text(b.notes,2000),commands:D1PreparedStatement[]=[];
 if(old)commands.push(stmt('UPDATE shop_purchase_orders SET date=?,supplier_name=?,supplier_id=?,status=?,notes=?,revision=revision+1,updated_at=? WHERE id=?',[day,supplier,supplierRow.id,b.status,notes,stamp,recordId]),stmt('DELETE FROM shop_purchase_lines WHERE order_id=?',[recordId]));
 else commands.push(stmt('INSERT INTO shop_purchase_orders(id,created_at,updated_at,reference,date,supplier_name,supplier_id,status,notes) VALUES(?,?,?,?,?,?,?,?,?)',[recordId,stamp,stamp,'PC-'+day.replaceAll('-','')+'-'+recordId.slice(0,8).toUpperCase(),day,supplier,supplierRow.id,b.status,notes]));
 for(const l of lines)commands.push(stmt('INSERT INTO shop_purchase_lines(id,order_id,product_id,name,sku,size,quantity) VALUES(?,?,?,?,?,?,?)',[l.id,recordId,l.productId,l.name,l.sku,l.size,l.quantity]));commands.push(auditStmt(actor,'shop_purchase_orders',recordId,old?'update':'create',old,{supplier,lines,status:b.status}));if(old)await revisionBatch('shop_purchase_orders',recordId,old.revision,commands);else await database().batch(commands);return {id:recordId};
}
export async function putShopSupplier(key:string|undefined,b:any,actor:string){
 const old=key?await one('SELECT * FROM suppliers WHERE id=?',[key]):null;if(key&&!old)throw new InputError('Proveedor no encontrado.',404);if(old&&b.revision!==old.revision)throw new InputError('El proveedor ha cambiado. Actualiza la página.',409);
 if(old&&['archive','restore'].includes(b.action)){await revisionBatch('suppliers',key!,old.revision,[stmt('UPDATE suppliers SET archived=?,revision=revision+1,updated_at=? WHERE id=?',[b.action==='archive'?1:0,now(),key]),auditStmt(actor,'suppliers',key!,b.action,old,{area:'shop'})]);return {id:key};}
 const values:any={name:required(b.name,'Proveedor',180),nif:text(b.nif,30),phone:text(b.phone,30),email:email(b.email),contact:text(b.contact,150),address:text(b.address,500),notes:text(b.notes,3000),updated_at:now()},recordId=key||id();if(!old){values.id=recordId;values.created_at=values.updated_at;}const fields=Object.keys(values),command=old?stmt(`UPDATE suppliers SET ${fields.map(k=>k+'=?').join(',')},revision=revision+1 WHERE id=?`,[...Object.values(values),recordId]):stmt(`INSERT INTO suppliers(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')})`,Object.values(values)),commands=[command,auditStmt(actor,'suppliers',recordId,old?'update':'create',old,{...values,area:'shop'})];if(old)await revisionBatch('suppliers',recordId,old.revision,commands);else await database().batch(commands);return {id:recordId};
}
async function purchaseOrders(){const lines=await all('SELECT * FROM shop_purchase_lines ORDER BY rowid');return(await all('SELECT * FROM shop_purchase_orders ORDER BY created_at DESC LIMIT 1000')).map(o=>({...camel(o),lines:lines.filter(l=>l.order_id===o.id).map(camel)}));}
export async function shopAPI(request:Request){
 const u=new URL(request.url),privatePath=u.pathname.startsWith('/api/admin/'),parts=u.pathname.split('/').filter(Boolean).slice(privatePath?3:2),[type,key,action]=parts;
 if(request.method!=='GET')sameOrigin(request);
 const actor=privatePath?await admin(request):'';await ensureShop();
 if(type==='images'&&request.method==='GET'){
  const row=await one('SELECT i.*,p.published,p.archived AS product_archived FROM shop_images i JOIN shop_products p ON p.id=i.product_id WHERE i.id=? AND i.archived=0',[key]);
  if(!row||!privatePath&&(!row.published||row.product_archived))throw new InputError('Imagen no disponible.',404);
  const object=await env.BUCKET?.get(row.object_key);if(!object)throw new InputError('Imagen no disponible.',404);
  return new Response(object.body,{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(!privatePath){
  if(request.method==='GET'&&!type)return json({products:await products(),paymentEnabled:false,delivery:['pickup','shipping']});
  if(request.method==='POST'&&type==='orders')return json(await createShopOrder(await request.json()),201);
  throw new InputError('Ruta no encontrada.',404);
 }
 if(request.method==='GET'&&!type)return json({products:await products(true),orders:await orders(),purchases:await purchaseOrders(),suppliers:(await all('SELECT * FROM suppliers ORDER BY name')).map(camel),movements:(await all('SELECT m.*,p.name AS product_name,o.reference AS order_reference FROM shop_stock_movements m JOIN shop_products p ON p.id=m.product_id LEFT JOIN shop_orders o ON o.id=m.order_id ORDER BY m.created_at DESC LIMIT 1000')).map(camel),customers:(await all("SELECT * FROM shop_customers WHERE id!='walk-in' ORDER BY first_name")).map(camel),incomes:(await all('SELECT * FROM shop_incomes ORDER BY date DESC')).map(camel),expenses:(await all('SELECT * FROM shop_expenses ORDER BY date DESC')).map(camel),materials:(await all('SELECT * FROM materials WHERE archived=0 ORDER BY name')).map(camel),paymentEnabled:false});
 if(type==='suppliers'&&['POST','PUT'].includes(request.method))return json(await putShopSupplier(key,await request.json(),actor));
 if(type==='inventory'&&request.method==='POST')return json(await stockInventory(await request.json(),actor));
 if(type==='purchases'&&['POST','PUT'].includes(request.method))return json(await putPurchaseOrder(key,await request.json(),actor));
 if(type==='manual-orders'&&request.method==='POST')return json(await createManualOrder(await request.json(),actor),201);
 if(type==='documents'&&key&&request.method==='GET'){
  const d=await one('SELECT * FROM shop_documents WHERE id=?',[key]);if(!d)throw new InputError('Documento no encontrado.',404);const object=await env.BUCKET?.get(d.object_key);if(!object)throw new InputError('Archivo no encontrado.',404);
  return new Response(object.body,{headers:{'Content-Type':d.mime,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }
 if(type==='documents'&&request.method==='POST'){
  if(!env.BUCKET)throw new InputError('R2 no está conectado.',503);if(Number(request.headers.get('content-length'))>11*1024*1024)throw new InputError('Archivo de hasta 10 MB.',413);
  const data=await request.formData(),file=data.get('file');if(!(file instanceof File)||!file.size||file.size>10*1024*1024)throw new InputError('Archivo de hasta 10 MB.');const bytes=new Uint8Array(await file.arrayBuffer()),mime=sniffFile(bytes),key=id(),objectKey='shop-documents/'+key,hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  await env.BUCKET.put(objectKey,bytes,{httpMetadata:{contentType:mime}});try{await database().batch([stmt('INSERT INTO shop_documents(id,created_at,name,mime,size,object_key,sha256) VALUES(?,?,?,?,?,?,?)',[key,now(),text(file.name,250).replace(/[\r\n]/g,''),mime,file.size,objectKey,hash]),auditStmt(actor,'shop_documents',key,'upload',null,{name:file.name,sha256:hash})]);}catch(e){await env.BUCKET.delete(objectKey);throw e;}return json({id:key});
 }
 if(type==='stock'&&key&&request.method==='POST')return json(await changeStock(key,await request.json(),actor));
 if(request.method==='POST'&&type==='publish'){
  const b:any=await request.json();if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>100)throw new InputError('Selecciona los productos.');
  const commands:D1PreparedStatement[]=[],conditions:string[]=[],args:any[]=[];
  for(const key of new Set(b.ids)){const p=await one('SELECT * FROM shop_products WHERE id=? AND archived=0',[key]);if(!p)throw new InputError('Actualiza los productos.',409);conditions.push('EXISTS(SELECT 1 FROM shop_products WHERE id=? AND revision=? AND archived=0)');args.push(p.id,p.revision);commands.push(stmt('UPDATE shop_products SET published=1,revision=revision+1,updated_at=? WHERE id=?',[now(),p.id]),auditStmt(actor,'shop_products',p.id,'publish',p,{published:1}));}
  await guardedBatch(conditions.join(' AND '),args,commands);return json({count:b.ids.length});
 }
 if(request.method==='PUT'&&type==='customers'&&key){
  const b:any=await request.json(),old=await one('SELECT * FROM shop_customers WHERE id=?',[key]);if(!old)throw new InputError('Cliente no encontrado.',404);if(b.revision!==old.revision)throw new InputError('Actualiza la ficha.',409);
  const values={firstName:required(b.firstName,'Nombre',100),lastName:text(b.lastName,100),phone:text(b.phone,30),email:email(b.email),notes:text(b.notes,3000)};
  await revisionBatch('shop_customers',key,old.revision,[stmt('UPDATE shop_customers SET first_name=?,last_name=?,phone=?,email=?,notes=?,updated_at=?,revision=revision+1 WHERE id=?',[values.firstName,values.lastName,values.phone,values.email,values.notes,now(),key]),auditStmt(actor,'shop_customers',key,'update',old,values)]);return json({id:key});
 }
 if(request.method==='POST'&&type==='import')return json(await importMaterials((await request.json() as any).ids,actor));
 if(type==='products'){
  if((request.method==='POST'||request.method==='PUT')&&!action)return json(await putProduct(key,await request.json(),actor));
  if(request.method==='POST'&&key&&action==='images'){
   if(!env.BUCKET)throw new InputError('R2 no está conectado.',503);
   if(!await one('SELECT id FROM shop_products WHERE id=?',[key]))throw new InputError('Producto no encontrado.',404);
   if((await all('SELECT id FROM shop_images WHERE product_id=? AND archived=0',[key])).length>=6)throw new InputError('Hasta 6 fotos por producto.');
   if(Number(request.headers.get('content-length'))>9*1024*1024)throw new InputError('Foto de hasta 8 MB.',413);
   const form=await request.formData(),file=form.get('file');if(!(file instanceof File)||!file.size||file.size>8*1024*1024)throw new InputError('Selecciona una foto de hasta 8 MB.');
   const bytes=new Uint8Array(await file.arrayBuffer()),mime=sniffFile(bytes);if(!['image/jpeg','image/png','image/webp'].includes(mime))throw new InputError('Selecciona una foto JPEG, PNG o WebP.');
   const imageId=id(),objectKey='products/'+imageId;await env.BUCKET.put(objectKey,bytes,{httpMetadata:{contentType:mime}});
   try{await database().batch([stmt('INSERT INTO shop_images(id,product_id,object_key,mime,size,created_at) VALUES(?,?,?,?,?,?)',[imageId,key,objectKey,mime,file.size,now()]),auditStmt(actor,'shop_products',key,'photo',null,{imageId})]);}catch(error){await env.BUCKET.delete(objectKey);throw error;}return json({id:imageId});
  }
 }
 if(request.method==='PUT'&&type==='images'&&key){const image=await one('SELECT * FROM shop_images WHERE id=?',[key]);if(!image)throw new InputError('Foto no encontrada.',404);await database().batch([stmt('UPDATE shop_images SET archived=1 WHERE id=?',[key]),auditStmt(actor,'shop_products',image.product_id,'archive_photo',image,{archived:1})]);return json({id:key});}
 if(['incomes','expenses'].includes(type)&&['POST','PUT'].includes(request.method)){
  const table='shop_'+type,b:any=await request.json(),old=key?await one(`SELECT * FROM ${table} WHERE id=?`,[key]):null;
  if(key&&!old)throw new InputError('Registro no encontrado.',404);if(old&&b.revision!==old.revision)throw new InputError('El registro ha cambiado.',409);
  const values:any={updated_at:now()};
  if(b.action==='archive'||b.action==='restore'){if(!old)throw new InputError('Registro no encontrado.');values.archived=b.action==='archive'?1:0;values.notes=old.notes+'\n'+required(b.reason,'Motivo',500);}
  else{const amount=cents(b.amountCents);if(!amount)throw new InputError('Introduce el importe recibido o pagado.');if(!['cash','card','transfer','other'].includes(b.paymentMethod))throw new InputError('Selecciona la forma de pago.');Object.assign(values,{date:date(b.date),category:required(b.category,'Categoría',100),description:required(b.description,'Concepto',1000),amount_cents:amount,payment_method:b.paymentMethod,document_number:text(b.documentNumber,100),notes:text(b.notes,1000)});if(old)required(b.reason,'Motivo de la corrección',500);}
  if(type==='expenses'&&!b.action){const status=b.paymentStatus??old?.payment_status??'unpaid';if(!['paid','unpaid'].includes(status))throw new InputError('Selecciona el estado de pago.');values.payment_status=status;values.paid_date=status==='paid'&&b.paidDate?date(b.paidDate):'';}
  const recordId=key||id();if(!old){values.id=recordId;values.created_at=values.updated_at;}
  const fields=Object.keys(values),command=old?stmt(`UPDATE ${table} SET ${fields.map(f=>f+'=?').join(',')},revision=revision+1 WHERE id=?`,[...Object.values(values),recordId]):stmt(`INSERT INTO ${table}(${fields.join(',')}) VALUES(${fields.map(()=>'?')})`,Object.values(values));
  const commands=[command,auditStmt(actor,table,recordId,b.action||'save',old,{...values,reason:b.reason})];if(old)await revisionBatch(table,recordId,old.revision,commands);else await database().batch(commands);return json({id:recordId});
 }
 if(request.method==='PUT'&&type==='orders'&&key)return json(await changeShopOrder(key,await request.json(),actor));
 throw new InputError('Ruta no encontrada.',404);
}
