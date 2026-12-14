const {Photobooks}=require('../photobook.cjs');
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'profoto-resume-')),dir=path.join(root,'books');
 const a=path.join(root,'a.jpg'),b=path.join(root,'b.jpg');fs.writeFileSync(a,'fixture-a');fs.writeFileSync(b,'fixture-b');
 const options={imageInfo:async p=>({width:100,height:100,thumbnail:'data:image/jpeg;base64,YQ=='})};
 let api=new Photobooks(dir,options),book=await api.action('create',{title:'Resume'});
 book=await api.action('import',{id:book.id,paths:[a]});const saved=JSON.stringify(book);
 await assert.rejects(api.action('import',{id:book.id,paths:[b,path.join(root,'missing.jpg')]}));
 assert.equal(JSON.stringify(await api.action('get',{id:book.id})),saved,'failed batch leaves committed batch intact');
 api=new Photobooks(dir,options);book=await api.action('import',{id:book.id,paths:[a,b]});assert.equal(book.photos.length,2);
 const bad=new Photobooks(dir,{imageInfo:async()=>{throw Error('decode failure');}});
 const c=path.join(root,'c.jpg');fs.writeFileSync(c,'fixture-c');await assert.rejects(bad.action('import',{id:book.id,paths:[c]}));
 assert.equal((await api.action('get',{id:book.id})).photos.length,2);
 // Capacity is counted after path deduplication, so an already complete import can be retried.
 book.photos=Array.from({length:1000},(_,i)=>({...book.photos[0],id:require('crypto').randomUUID(),path:i===0?a:path.join(root,`existing-${i}.jpg`)}));api.write(book);
 book=await api.action('import',{id:book.id,paths:[a,a]});assert.equal(book.photos.length,1000);
 await assert.rejects(api.action('import',{id:book.id,paths:[b]}),/1000/);
 assert.equal((await api.action('get',{id:book.id})).photos.length,1000);
 assert.equal(fs.readFileSync(a,'utf8'),'fixture-a');assert.equal(fs.readFileSync(b,'utf8'),'fixture-b');
 console.log('PASS import resume: committed batches, restart, missing/unreadable photo, retry/dedup at capacity, immutable fixtures',root);
})().catch(e=>{console.error(e);process.exitCode=1;});
