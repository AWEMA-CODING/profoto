const {_electron}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict'),os=require('os');
const root=path.resolve(__dirname,'..');
(async()=>{const profile=fs.mkdtempSync(path.join(os.tmpdir(),'signe-album-test-')),pdf=path.join(profile,'album-test.pdf');let app;try{
 app=await _electron.launch({executablePath:path.join(root,'application','SIGNE.exe'),args:['--photobooks','--user-data-dir='+profile]});
 const page=await app.firstWindow();await page.waitForFunction(()=>!!window.studio);
 await app.evaluate(({dialog},output)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:output});},pdf);
 const result=await page.evaluate(async filename=>{let b=await window.studio.request('photobook:create',{title:'Test intégré été'});b=await window.studio.request('photobook:import',{id:b.id,paths:[filename]});b.cover.photoId=b.photos[0].id;b.pages=[{id:'p1',layout:'single',photoIds:[b.photos[0].id],caption:'Test retouche et export'}];b.photos[0].edits.brightness=120;b=await window.studio.request('photobook:save',{book:b,expectedRevision:b.revision});return {book:b,pdf:await window.studio.request('photobook:export',{id:b.id})};},path.join(root,'public','awema-logo.png'));
 assert.equal(result.pdf.path,pdf);assert.equal(result.pdf.pages,2);assert(fs.readFileSync(pdf).subarray(0,4).equals(Buffer.from('%PDF')));assert.equal(result.book.photos[0].edits.brightness,120);
 await app.evaluate(({dialog})=>{dialog.showSaveDialog=async()=>({canceled:true});});assert((await page.evaluate(id=>window.studio.request('photobook:export',{id}),result.book.id)).canceled);
 console.log(JSON.stringify({success:true,pdf,bytes:fs.statSync(pdf).size,profile,bookId:result.book.id}));
 }finally{if(app)await app.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
