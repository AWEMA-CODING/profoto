// Extra-photo pricing: quote rule, offer editing and server-side selection limits.
const {Galleries,quote}=require('../galleries.cjs');const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const photos=Array.from({length:30},(_,i)=>({id:'p'+i,name:i+'.jpg'}));
const g=(limit,selected,modes={},pricing={extras:true,retouch:2000,raw:1000})=>({limit,selected,modes,pricing,photos});
const ids=n=>photos.slice(0,n).map(p=>p.id);
// Within the package: nothing to pay.
assert.equal(quote(g(15,ids(12))).amount,0);
// 15 included, 18 retouched: 3 × 2000.
assert.deepEqual((({extraRetouch,extraRaw,amount})=>({extraRetouch,extraRaw,amount}))(quote(g(15,ids(18)))),{extraRetouch:3,extraRaw:0,amount:6000});
// 15 included, 14 retouched + 4 raw: 1 free slot covers one raw, 3 raw extra → 3000.
const m={};ids(18).slice(14).forEach(id=>m[id]='raw');assert.deepEqual((({retouch,raw,extraRetouch,extraRaw,amount})=>({retouch,raw,extraRetouch,extraRaw,amount}))(quote(g(15,ids(18),m))),{retouch:14,raw:4,extraRetouch:0,extraRaw:3,amount:3000});
// 2 included, 3 retouched + 2 raw: 1×2000 + 2×1000.
const m2={p3:'raw',p4:'raw'};assert.equal(quote(g(2,ids(5),m2)).amount,4000);
// Custom grid and extras disabled.
assert.equal(quote(g(1,ids(3),{},{extras:true,retouch:5000,raw:0})).amount,10000);
assert.equal(quote(g(1,ids(3),{},{extras:false,retouch:5000,raw:0})).amount,0);
// Legacy gallery without pricing: extras off.
assert.equal(quote({limit:2,selected:ids(2),photos}).pricing.extras,false);
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pricing-'));const s=new Galleries(root,async()=>[]);
 s.items=[{id:'g1',title:'T',client:'C',limit:15,photos,selected:ids(12),finals:[],locked:false,revoked:false,expires:Date.now()+1e6,token:'tok',codeHash:'h'}];
 let r=await s.action('set_offer',{id:'g1',limit:10,extras:true,retouch:2500,raw:1200});assert.equal(r.limit,10);assert.equal(r.quote.amount,2*2500);
 await assert.rejects(s.action('set_offer',{id:'g1',limit:10,extras:false}),/déjà choisi 12/);
 const saved=JSON.parse(fs.readFileSync(path.join(root,'galleries.json'),'utf8'))[0];assert.deepEqual(saved.selected,ids(12));assert.equal(saved.token,'tok');assert.equal(saved.pricing.retouch,2500);
 console.log(JSON.stringify({passed:true,checks:['Quote inside package','Retouched extras','Raw covered by free slots','Mixed extras','Custom grid','Extras disabled','Legacy galleries','Offer editing keeps choices','Offer refuses unsafe limit']}));
})().catch(e=>{console.error(e);process.exit(1);});
