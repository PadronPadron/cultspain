import Stripe from 'stripe';
import {env} from 'cloudflare:workers';
import {InputError} from './accounting';
import {stripeConfiguration} from './stripe-config';

export const checkoutApiVersion='2026-11-18.endive' as const;
export function checkoutParameters():Stripe.Checkout.SessionCreateParams {
 const mode='payment' as const;
 return {
  mode,
  ui_mode:'form',
  line_items:[{price:env.STRIPE_CHECKOUT_PRICE_ID||'{{PRICE_ID}}',quantity:1}],
  billing_address_collection:'auto',
  phone_number_collection:{enabled:false},
  automatic_tax:{enabled:false},
  submit_type:'auto',
  name_collection:{individual:{enabled:true}},
  integration_identifier:'custom_embedded_web_0001',
  // payment_method_collection only applies to subscription mode in this integration.
 };
}
export function checkoutPublicConfiguration(){const c=stripeConfiguration();return {publishableKey:c.publicKeyConfigured?env.STRIPE_PUBLICABLE:null,configured:c.keysMatch&&!!env.STRIPE_CHECKOUT_PRICE_ID,mode:c.mode};}
export async function createCheckoutSession(){
 const c=stripeConfiguration();if(!c.keysMatch)throw new InputError('Stripe no está disponible en este momento.',503);
 const params=checkoutParameters();if(params.line_items?.some(line=>line.price==='{{PRICE_ID}}'))throw new InputError('El pago online está pendiente de configurar. Puedes consultar tu pedido con el salón.',503);
 const stripe=new Stripe(env.STRIPE_SECRETA!,{apiVersion:checkoutApiVersion,httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:1,timeout:15000});
 try{const session=await stripe.checkout.sessions.create(params);if(!session.client_secret)throw new Error('Missing client secret');return {client_secret:session.client_secret};}
 catch{throw new InputError('No se ha podido abrir el pago. Inténtalo de nuevo más tarde.',502);}
}
