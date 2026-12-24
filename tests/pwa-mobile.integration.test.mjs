import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const runtime=process.env.PWA_PLAYWRIGHT_MODULE;
test('iPhone/iPad-sized touch WebKit update UI preserves edits (emulation, not physical device acceptance)',{skip:!runtime,timeout:60000},async()=>{
  const {webkit}=await import(runtime);await mkdir('.test-artifacts/results',{recursive:true});const results=[];
  for(const [name,width,height] of [['iphone',390,844],['ipad',1024,1366]]){
    let version='a';const server=http.createServer(async(req,res)=>{let p=new URL(req.url,'http://local').pathname;if(p==='/')p='/index.html';try{const b=await readFile(`.test-artifacts/pwa/${version}`+p);res.writeHead(200,{'Content-Type':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'text/html','Cache-Control':'no-cache'});res.end(b);}catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const browser=await webkit.launch(),context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true}),page=await context.newPage();
    try{await page.goto('http://127.0.0.1:'+server.address().port);await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await page.waitForFunction(()=>!!window.pwaFixture);version='b';await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
      await page.getByRole('button',{name:'儲存完成，確認更新'}).tap();await page.waitForFunction(()=>document.body.textContent.includes('完成或取消編輯'));assert.equal(await page.evaluate(()=>window.pwaFixture.version),'pwa-aaaaaaaaaaaaaaaa');
      await page.screenshot({path:`.test-artifacts/results/pwa-${name}-emulated.png`});results.push({name,width,height,engine:'WebKit touch emulation',editPreserved:true,physicalDevice:false,installedPWA:false});
    }finally{await context.close();await browser.close();await new Promise(r=>server.close(r));}
  }await writeFile('.test-artifacts/results/mobile-results.json',JSON.stringify(results,null,2));
});
