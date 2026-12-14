// Fixed link (named Cloudflare tunnel): settings validation, token never returned, fixed port with fallback.
const {Galleries}=require('../galleries.cjs');const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict');
(async()=>{let a,b;try{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fixed-'));a=await new Galleries(root,async()=>[]).start();
 let i=await a.action('tunnel_get');assert.equal(i.mode,'temporaire');assert.equal(i.port,47810);assert.equal(i.portOk,true);
 await assert.rejects(a.action('tunnel_set',{hostname:'pas une adresse',token:'x'.repeat(80)}),/Adresse invalide/);
 await assert.rejects(a.action('tunnel_set',{hostname:'galerie.exemple.com',token:'court'}),/Jeton/);
 const token='eyJ'+'A'.repeat(120);i=await a.action('tunnel_set',{hostname:'https://Galerie.Exemple.com/',token});
 assert.equal(i.mode,'fixe');assert.equal(i.hostname,'galerie.exemple.com');assert.ok(!JSON.stringify(i).includes(token),'token must not be returned');
 assert.ok(!JSON.stringify(await a.action('list')).includes(token),'token must not appear in list');
 i=await a.action('tunnel_set',{hostname:'photos.exemple.com',token:''});assert.equal(i.hostname,'photos.exemple.com');
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,'tunnel.json'),'utf8')).token,token,'empty token keeps the saved one');
 // Second instance: port taken → random port, fixed mode reports the problem.
 const root2=fs.mkdtempSync(path.join(os.tmpdir(),'fixed-'));fs.copyFileSync(path.join(root,'tunnel.json'),path.join(root2,'tunnel.json'));b=await new Galleries(root2,async()=>[]).start();
 const j=await b.action('tunnel_get');assert.notEqual(j.port,47810);assert.equal(j.portOk,false);await assert.rejects(b.action('share'),/port 47810 est occupé/);
 i=await a.action('tunnel_clear');assert.equal(i.mode,'temporaire');assert.ok(!fs.existsSync(path.join(root,'tunnel.json')));
 console.log(JSON.stringify({passed:true,checks:['Fixed port 47810','Hostname validation','Token validation','Token never returned','Token kept when left empty','Port conflict fallback','Clear back to temporary link']}));
}catch(e){console.error(e);process.exitCode=1;}finally{a?.close();b?.close();}})();
