const status=document.querySelector('#checkout-status'),error=document.querySelector('#checkout-error');
const appearance={theme:'stripe',inputs:'spaced',labels:'auto',variables:{borderRadius:'4px',colorBackground:'#ffffff',colorDanger:'#df1b41',colorPrimary:'#0570de',colorSuccess:'#00c853',colorText:'#30313d',fontFamily:'default',fontSizeBase:'16px',spacingUnit:'4px'}};
async function json(response){const body=await response.json();if(!response.ok)throw Error(body.error||'El pago no está disponible en este momento.');return body;}
async function start(){
 try{
  if(new URLSearchParams(location.search).has('returned')){status.textContent='Estamos verificando el estado del pago. Contacta con el salón antes de volver a pagar.';return;}
  let items=[];try{items=JSON.parse(localStorage.getItem('cultspain.shop.cart')||'[]');}catch{}
  if(!Array.isArray(items)||!items.length)throw Error('Tu cesta está vacía. Añade productos en la tienda antes de continuar.');
  const config=await fetch('/api/admin/checkout-config',{cache:'no-store'}).then(json);
  if(!config.configured)throw Error('El pago online todavía no está disponible. Puedes consultar tu pedido con el salón.');
  if(typeof window.Stripe!=='function')throw Error('No se pudo cargar el formulario de pago. Vuelve a intentarlo.');
  const stripe=window.Stripe(config.publishableKey);
  const clientSecret=fetch('/api/admin/create-checkout-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:items.map(x=>({id:x.id,quantity:x.quantity})),delivery:'pickup'})}).then(json).then(body=>{const summary=document.querySelector('#checkout-summary');if(body.summary&&summary){const format=new Intl.NumberFormat('es-ES',{style:'currency',currency:body.summary.currency});const heading=document.createElement('h2');heading.textContent='Tu pedido';summary.replaceChildren(heading);for(const item of body.summary.items){const row=document.createElement('p');row.textContent=`${item.name} × ${item.quantity} · ${format.format(item.priceCents*item.quantity/100)}`;summary.append(row);}const total=document.createElement('strong');total.textContent='Total · '+format.format(body.summary.totalCents/100)+' · IVA incluido';summary.append(total);summary.hidden=false;}return body.client_secret;});
  const checkout=stripe.initCheckoutFormSdk({clientSecret,appearance});
  const form=checkout.createForm({layout:'expanded'});form.mount('#checkout-form');
  const result=await checkout.loadActions();if(result.type!=='success')throw Error('No se pudo preparar el formulario de pago.');
  status.textContent='';form.on('confirm',async event=>{error.textContent='';try{await result.actions.confirm({formConfirmEvent:event});}catch{error.textContent='No se pudo confirmar el pago. Revisa el formulario antes de volver a intentarlo.';}});
 }catch(err){status.textContent='';error.textContent=err.message;}
}
start();
