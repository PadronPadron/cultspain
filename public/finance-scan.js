const moneyPattern = /(?:[-−]\s*)?\d+(?:[. ]\d{3})*,\d{2}(?!\d)/g;

function amountFor(lines, label) {
 const values = lines.filter(line => label.test(line)).flatMap(line => {
  const match = [...line.matchAll(moneyPattern)].at(-1)?.[0];
  return match ? [Math.round(Number(match.replace(/[.\s]/g,'').replace(',','.').replace('−','-'))*100)] : [];
 });
 return new Set(values).size===1 ? values[0] : undefined;
}

export function parseReceipt(text) {
 const lines=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 const dateMatch=text.match(/\b(\d{2})[./-](\d{2})[./-](\d{4})\b/);
 const date=dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : '';
 const total=amountFor(lines,/^(?:importe(?:\s+total)?|total(?:\s+(?:fra\.?|a pagar|factura))?)\s*[:€\d-]/i);
 const base=amountFor(lines,/^(?:base(?:\s+imponible)?|subtotal)\s*[:€\d-]/i);
 const vat=amountFor(lines,/^(?:iva|cuota\s+iva)\s*[:€\d-]/i);
 const tax=base!==undefined&&total!==undefined&&(vat===undefined||base+vat===total)?total-base:undefined;
 const invoice=lines.map(line=>line.match(/^(?:factura|recibo|ticket)\s*(?:n[º°o.]*)?\s*[:#]?\s*([\w./-]*\d[\w./-]*)\s*$/i)?.[1]).find(Boolean);
 return {date,total,base:tax===undefined?undefined:base,tax,invoice};
}

export const scanFields=`<section class="span-2 finance-scan">
 <label class="compact-button">Escanear factura o recibo <input name="receiptImage" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"></label>
 <p data-scan-status role="status"></p>
 <details data-scan-text hidden><summary>Texto reconocido</summary><pre></pre></details>
 </section>`;

export function bindFinanceScan(form,type){
 const input=form.elements.receiptImage;
 const panel=input.closest('section'),message=panel.querySelector('[data-scan-status]');
 const transcript=panel.querySelector('[data-scan-text]');
 const submit=form.querySelector('[type=submit]');
 const set=(name,value)=>{if(value!==undefined&&value!=='')form.elements[name].value=value;};
 input.onchange=async()=>{
  const file=input.files[0];
  if(!file)return;
  if(file.size>10*1024*1024){message.textContent='La foto supera los 10 MB.';input.value='';return;}
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
   message.textContent='Elige una imagen JPG, PNG o WebP.';input.value='';return;
  }
  input.disabled=submit.disabled=true;
  transcript.hidden=true;
  message.textContent='Leyendo la foto…';
  let worker;
  try{
   const {createWorker}=await import('/receipt-ocr/tesseract.esm.min.js');
   const root=new URL('/receipt-ocr/',location.origin).href;
   worker=await createWorker('spa',1,{
    workerPath:root+'worker.min.js',corePath:root+'tesseract-core-lstm.wasm.js',
    langPath:root,workerBlobURL:false
   });
   const {data:{text}}=await worker.recognize(file);
   if(!form.isConnected)return;
   const result=parseReceipt(text);
   transcript.querySelector('pre').textContent=text.trim();
   transcript.hidden=!text.trim();
   set('date',result.date);
   if(type==='incomes'){
    set('amount',result.total>0?(result.total/100).toFixed(2):undefined);
    set('documentNumber',result.invoice);
    if(!form.elements.description.value) set('description','Cobro según justificante');
    if(/\b(?:tarjeta|visa|mastercard|tpv)\b/i.test(text))set('paymentMethod','card');
   }else{
    if(result.base!==undefined){
     set('quantity',1);set('price',(result.base/100).toFixed(2));set('tax',(result.tax/100).toFixed(2));
     form.elements.price.dispatchEvent(new Event('input'));
    }
    set('invoiceNumber',result.invoice);
   }
   message.textContent='Foto lista para adjuntar. Revisa los datos antes de guardar.';
  }catch{
   message.textContent='No se pudo leer la foto. Puedes rellenar los datos a mano; la foto quedará adjunta.';
  }finally{
   input.disabled=submit.disabled=false;
   if(worker)await worker.terminate().catch(()=>{});
  }
 };
}
