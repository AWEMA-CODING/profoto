// Access codes remembered encrypted (vault = Electron safeStorage in the app), never in clear on disk.
const {Galleries}=require('../galleries.cjs');const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const fake={available:()=>true,seal:c=>Buffer.from('X'+c).toString('base64'),open:v=>Buffer.from(v,'base64').toString().slice(1)};
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'codes-'));const s=new Galleries(root,async()=>[]);
 s.items=[{id:'g1',title:'T',client:'C',limit:2,photos:[{id:'p1',name:'1.jpg'}],selected:[],finals:[],locked:false,revoked:false,expires:Date.now()+1e6,token:'tok',codeHash:'h',online:{id:'r1',url:'https://x/g/1',codeSealed:fake.seal('123456')}}];
 // Without vault: nothing remembered (previous behaviour).
 let {code}=await s.action('code',{id:'g1'});assert.equal(s.items[0].codeSealed,undefined);assert.equal(s.summary(s.items[0]).accessCode,'');
 s.vault=fake;({code}=await s.action('code',{id:'g1'}));
 const disk=fs.readFileSync(path.join(root,'galleries.json'),'utf8');assert.ok(!disk.includes('"'+code+'"'),'code en clair sur le disque');
 const sum=s.summary(s.items[0]);assert.equal(sum.accessCode,code);assert.equal(sum.onlineCode,'123456');assert.equal(sum.codeSealed,undefined);assert.equal(sum.online.codeSealed,undefined);
 // Reload (app restart): code still available.
 const s2=new Galleries(root,async()=>[]);s2.vault=fake;assert.equal(s2.summary(s2.items[0]).accessCode,code);
 // Broken vault: no crash, empty code.
 s2.vault={available:()=>true,seal:()=>{throw Error('x');},open:()=>{throw Error('x');}};assert.equal(s2.summary(s2.items[0]).accessCode,'');
 console.log(JSON.stringify({passed:true,checks:['No vault keeps nothing','Sealed not clear on disk','Code back after restart','Online code back','Broken vault safe']}));
})().catch(e=>{console.error(e);process.exit(1);});
