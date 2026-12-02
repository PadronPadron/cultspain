import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
function fixture(){
 const nodes=new Map(),stored=new Map();
 const node=s=>{if(!nodes.has(s))nodes.set(s,{textContent:'',hidden:false,open:false,focus(){},addEventListener(){},show(){this.open=true},close(){this.open=false}});return nodes.get(s)};
 const form=node('#shop-order-form');form.elements=Object.fromEntries(['firstName','lastName','phone','email','delivery','address','postalCode','city','notes'].map(k=>[k,{value:k==='delivery'?'pickup':'',focus(){}}]));
 class FormData{constructor(f){this.entries=Object.entries(f.elements).map(([k,v])=>[k,v.value]);}[Symbol.iterator](){return this.entries[Symbol.iterator]();}}
 let source=readFileSync(new URL('../public/shop.js',import.meta.url),'utf8').replace(/^import.*\n/gm,'').replace('remember();load();',`globalThis.cartTest={add,openCart,renderCart,setProducts:p=>{products=p;catalogueLoaded=true},read:()=>({cart,requestKey,orderDraft})};`);
 const context={document:{querySelector:node,addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},crypto:{randomUUID:()=>Math.random().toString()},setTimeout:()=>1,clearTimeout(){},esc:x=>x||'',money:x=>x.toFixed(2),shopCategories:{},FormData};runInNewContext(source,context);return{api:context.cartTest,node,form,stored};
}
const product={id:'p',name:'Champú',size:'300 ml',priceCents:1999,photos:[]};
test('adding visibly confirms the product and keeps both basket counts in sync',()=>{const f=fixture();f.api.setProducts([product]);f.api.add('p');f.api.add('p');assert.equal(f.node('#cart-count').textContent,2);assert.equal(f.node('#floating-cart-count').textContent,2);assert.equal(f.node('#floating-cart').hidden,false);assert.match(f.node('#cart-toast').textContent,/Champú.*añadido/);assert.equal(JSON.parse(f.stored.get('cultspain.shop.cart'))[0].quantity,2);});
test('basket starts without contact fields, proceeds explicitly and retains draft when returning',()=>{const f=fixture();f.api.setProducts([product]);f.api.add('p');const key=f.api.read().requestKey;f.api.openCart();assert.equal(f.node('#cart-order-step').hidden,true);assert.equal(f.node('#cart-dialog').open,true);assert.match(f.node('#cart-content').innerHTML,/19.99/);f.node('#cart-next').onclick();assert.equal(f.node('#cart-order-step').hidden,false);assert.equal(f.node('.shop-cart-items').hidden,true);f.form.elements.firstName.value='Ana';f.node('#cart-back').onclick();assert.equal(f.node('#cart-order-step').hidden,true);f.api.renderCart();assert.equal(f.form.elements.firstName.value,'Ana');assert.equal(f.api.read().requestKey,key);assert.equal(f.api.read().cart.length,1);});
test('quantity limits do not claim another unit was added or change the request key',()=>{const f=fixture();f.api.setProducts([product]);for(let i=0;i<99;i++)f.api.add('p');const key=f.api.read().requestKey;f.api.add('p');assert.equal(f.api.read().cart[0].quantity,99);assert.equal(f.api.read().requestKey,key);assert.match(f.node('#cart-toast').textContent,/límite/);});
