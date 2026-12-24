import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const runtime=process.env.PWA_PLAYWRIGHT_MODULE,chrome=process.env.CONSULTATION_CHROME_EXECUTABLE,legacy=process.env.PWA_LEGACY_ARTIFACTS;
test('actual 0bbd390 autoUpdate worker waits safely while legacy tabs remain; closing all permits transition', {skip:!runtime||!chrome||!legacy,timeout:60000},async()=>{
  const {chromium,webkit}=await import(runtime);await mkdir('.test-artifacts/results',{recursive:true});const results=[];
  const oldFiles={'/':'root.html','/index.html':'root.html','/sw.js':'sw.js','/assets/index-Bpjx142G.js':'main.js','/assets/index-Dt9fJpI0.css':'main.css','/assets/workbox-window.prod.es5-vqzQaGvo.js':'workbox-window.js','/workbox-8c29f6e4.js':'workbox.js','/manifest.webmanifest':'manifest.json','/favicon.ico':'favicon.ico','/pwa-192x192.png':'pwa-192x192.png','/pwa-512x512.png':'pwa-512x512.png'};
  for(const engine of ['chromium','webkit']){
    let phase='legacy';const requests=[];const server=http.createServer(async(req,res)=>{
      const path=new URL(req.url,'http://local').pathname;let data,type=path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':path.endsWith('.ico')?'image/x-icon':'text/html';
      try{data=phase==='legacy'&&oldFiles[path]?await readFile(legacy+'/'+oldFiles[path]):await readFile('.test-artifacts/pwa/b'+(path==='/'||path==='/login'?'/index.html':path));}
      catch{if(oldFiles[path]&&path!=='/sw.js')data=await readFile(legacy+'/'+oldFiles[path]);else{res.writeHead(404);res.end();return;}}
      requests.push({phase,path});res.writeHead(200,{'Content-Type':type,'Cache-Control':'public, max-age=0, must-revalidate','Content-Security-Policy':"connect-src 'self'"});res.end(data);
    });await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
    const browser=await(engine==='webkit'?webkit.launch():chromium.launch({executablePath:chrome}));const context=await browser.newContext();
    try{
      const first=await context.newPage(),second=await context.newPage();let loads=0;for(const p of[first,second])p.on('request',r=>{if(r.isNavigationRequest())loads++;});
      await first.goto(origin);await first.evaluate(()=>navigator.serviceWorker.ready);await first.reload();await second.goto(origin);await first.waitForTimeout(500);
      const before=loads;phase='hotfix';await first.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
      await first.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting);await first.waitForTimeout(1000);assert.equal(loads,before);
      const result=await first.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return new Promise(resolve=>{const c=new MessageChannel();c.port1.onmessage=e=>resolve(e.data);r.waiting.postMessage({protocol:1,type:'PWA_ACTIVATE_CONFIRMED'},[c.port2]);});});
      assert.equal(result.ok,false);assert.equal(result.reason,'other-windows');assert.equal(loads,before);
      await first.close();await second.close();await new Promise(r=>setTimeout(r,1000));
      const next=await context.newPage();await next.goto(origin);await next.waitForFunction(()=>window.pwaFixture?.version==='pwa-bbbbbbbbbbbbbbbb');await next.waitForTimeout(500);
      assert.equal(await next.evaluate(()=>document.querySelector('[data-testid="pwa-update-notice"]')!==null),false);
      results.push({engine,legacyOpenBackgroundReloads:0,multiwindowActivation:'blocked',closedAllThenOpened:'hotfix-b',requests});
    }finally{await context.close();await browser.close();await new Promise(r=>server.close(r));}
  }await writeFile('.test-artifacts/results/legacy-results.json',JSON.stringify(results,null,2));
});
