import Stripe from 'stripe';
import {env} from 'cloudflare:workers';
import {InputError} from './accounting';
import {stripeConfiguration} from './stripe-config';
import {one} from './store';
import {ensureShop} from './shop-schema';
import {catalogueCopy} from './shop-copy';

export const checkoutApiVersion='2026-11-18.endive' as const;
export function checkoutParameters(lines:{name:string;priceCents:number;quantity:number}[],origin:string):Stripe.Checkout.SessionCreateParams {
 const mode='payment' as const;
 return {
  mode,
  ui_mode:'form',
  line_items:lines.map(line=>({price_data:{currency:'eur',product_data:{name:line.name},unit_amount:line.priceCents,tax_behavior:'inclusive'},quantity:line.quantity})),
  return_url:new URL('/checkout.html?returned=1',origin).href,
  billing_address_collection:'auto',
  phone_number_collection:{enabled:false},
  automatic_tax:{enabled:false},
  submit_type:'auto',
  name_collection:{individual:{enabled:true}},
  integration_identifier:'custom_embedded_web_0001',
  // payment_method_collection only applies to subscription mode in this integration.
 };
}
export function checkoutPublicConfiguration(){const c=stripeConfiguration();return {publishableKey:c.publicKeyConfigured?env.STRIPE_PUBLICABLE:null,configured:c.keysMatch,mode:c.mode};}
export async function createCheckoutSession(body:any,origin:string){
 const c=stripeConfiguration();if(!c.keysMatch)throw new InputError('Stripe no está disponible en este momento.',503);
 if(body.delivery&&body.delivery!=='pickup')throw new InputError('El envío requiere confirmar antes el coste con el salón.');
 if(!Array.isArray(body.items)||body.items.length<1||body.items.length>30)throw new InputError('Añade entre1 y30 productos a la cesta.');
 const quantities=new Map<string,number>();for(const item of body.items){if(typeof item.id!=='string'||item.id.length>80||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>99)throw new InputError('Revisa los productos y cantidades de la cesta.');const qty=(quantities.get(item.id)||0)+item.quantity;if(qty>99)throw new InputError('Máximo99 unidades por producto.');quantities.set(item.id,qty);}
 await ensureShop();const lines=[];
 for(const [id,qty] of quantities){const product=await one('SELECT name,brand,size,price_cents,stock FROM shop_products WHERE id=? AND published=1 AND archived=0',[id]);if(!product||!Number.isSafeInteger(product.price_cents)||product.price_cents<1)throw new InputError('Un producto no está disponible para pago. Actualiza la cesta.',409);if(product.stock===null||product.stock<qty)throw new InputError('Confirma la disponibilidad de este producto con el salón.',409);const copy=catalogueCopy(product.name,product.brand);lines.push({name:(copy?.name||product.name)+(product.size?' · '+product.size:''),priceCents:product.price_cents,quantity:qty});}
 const params=checkoutParameters(lines,origin);
 const stripe=new Stripe(env.STRIPE_SECRETA!,{apiVersion:checkoutApiVersion,httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:1,timeout:15000});
 try{const session=await stripe.checkout.sessions.create(params);if(!session.client_secret)throw new Error('Missing client secret');return {client_secret:session.client_secret,summary:{currency:'eur',items:lines,totalCents:lines.reduce((sum,line)=>sum+line.priceCents*line.quantity,0)}};}
 catch{throw new InputError('No se ha podido abrir el pago. Inténtalo de nuevo más tarde.',502);}
}
