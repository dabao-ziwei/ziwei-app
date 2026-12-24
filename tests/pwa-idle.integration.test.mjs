import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const runtime=process.env.PWA_PLAYWRIGHT_MODULE,chrome=process.env.CONSULTATION_CHROME_EXECUTABLE;
test('five-minute idle in both engines creates no repeating resource downloads or reloads', {skip:!runtime||!chrome,timeout:340000},async()=>{
  const {chromium,webkit}=await import(runtime);const results=[];await mkdir('.test-artifacts/results',{recursive:true});
  await Promise.all(['chromium','webkit'].map(async engine=>{
    const requests=[];const server=http.createServer(async(req,res)=>{let p=new URL(req.url,'http://local').pathname;if(p==='/')p='/index.html';requests.push({at:Date.now(),path:p});try{const data=await readFile('.test-artifacts/pwa/a'+p);res.writeHead(200,{'Content-Type':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'text/html'});res.end(data);}catch{res.writeHead(404);res.end();}});
    await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await(engine==='webkit'?webkit.launch():chromium.launch({executablePath:chrome}));const context=await browser.newContext();const page=await context.newPage();let navigations=0;page.on('request',r=>{if(r.isNavigationRequest())navigations++;});
    try{await page.goto('http://127.0.0.1:'+server.address().port);await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await page.waitForFunction(()=>!!window.pwaFixture);await page.waitForTimeout(1000);
      const count=requests.length,loads=navigations;await page.waitForTimeout(300000);const idle=requests.slice(count);assert.equal(navigations,loads);assert.ok(idle.length<=2&&idle.every(r=>['/sw.js','/favicon.ico'].includes(r.path)),JSON.stringify(idle));results.push({engine,seconds:300,idleRequests:idle,reloads:0});
    }finally{await context.close();await browser.close();await new Promise(r=>server.close(r));}
  }));await writeFile('.test-artifacts/results/idle-results.json',JSON.stringify(results,null,2));
});
