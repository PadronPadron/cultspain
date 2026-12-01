import{test}from'node:test';import assert from'node:assert/strict';import{verifyAccessJWT}from'../lib/access.ts';
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test';const config={teamDomain:'cult-test.cloudflareaccess.com',audience:'cult-admin',adminEmail:'owner@example.invalid'};
const encode=v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url');async function token(change={}){const payload={iss:'https://'+config.teamDomain,aud:[config.audience],sub:'test-owner',email:config.adminEmail,exp:Math.floor(Date.now()/1000)+300,...change},data=encode({alg:'RS256',kid:'test'})+'.'+encode(payload),sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(data));return data+'.'+Buffer.from(sig).toString('base64url')}
test('accepts only signed owner tokens for the configured issuer and audience',async()=>{assert.equal((await verifyAccessJWT(await token(),config,async()=>[jwk])).id,'test-owner');for(const change of [{aud:['other']},{email:'other@example.invalid'},{exp:1},{iss:'https://evil.invalid'}])await assert.rejects(()=>token(change).then(t=>verifyAccessJWT(t,config,async()=>[jwk])));await assert.rejects(()=>verifyAccessJWT('',config,async()=>[jwk]));await assert.rejects(()=>verifyAccessJWT('x.y.z',{...config,teamDomain:'evil.invalid'},async()=>[jwk]));const t=await token();await assert.rejects(()=>verifyAccessJWT(t.slice(0,-10)+'abcdefghij',config,async()=>[jwk]))});

test('Beauty LAB and CULT tokens cannot grant access to the other administration',async()=>{const beauty={...config,audience:'beauty-admin',adminEmail:'beauty@example.invalid'},beautyToken=await token({aud:[beauty.audience],email:beauty.adminEmail});assert.equal((await verifyAccessJWT(beautyToken,beauty,async()=>[jwk])).email,beauty.adminEmail);await assert.rejects(()=>verifyAccessJWT(beautyToken,config,async()=>[jwk]));await assert.rejects(async()=>verifyAccessJWT(await token(),beauty,async()=>[jwk]));await assert.rejects(()=>verifyAccessJWT(beautyToken,{...beauty,audience:''},async()=>[jwk]))});


test('each configured administrator needs a valid signed token for the salon audience',async()=>{
 const additional='second@example.invalid';
 const multiple={...config,adminEmail:` ${config.adminEmail}, ${additional.toUpperCase()}, `};
 for(const email of [config.adminEmail,additional]){
  assert.equal((await verifyAccessJWT(await token({email}),multiple,async()=>[jwk])).email,email);
 }
 for(const email of ['other@example.invalid','example.invalid','second@example.invalid.evil','']){
  await assert.rejects(()=>token({email}).then(t=>verifyAccessJWT(t,multiple,async()=>[jwk])));
 }
 await assert.rejects(()=>token({email:additional,aud:['beauty-admin']}).then(t=>verifyAccessJWT(t,multiple,async()=>[jwk])));
 await assert.rejects(()=>token({email:additional,exp:1}).then(t=>verifyAccessJWT(t,multiple,async()=>[jwk])));
 await assert.rejects(()=>token().then(t=>verifyAccessJWT(t,{...config,adminEmail:' , '},async()=>[jwk])));
});
