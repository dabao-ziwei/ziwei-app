import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const runtime = process.env.PWA_PLAYWRIGHT_MODULE;
const chrome = process.env.CONSULTATION_CHROME_EXECUTABLE;
test('production PWA policies in real Chromium and WebKit, upgrade/offline/cache/multiwindow/idle', {skip:!runtime||!chrome,timeout:180000}, async()=>{
  const {chromium,webkit} = await import(runtime);
  await mkdir('.test-artifacts/results',{recursive:true});
  const results=[];
  for(const engine of ['chromium','webkit']){
    let version='a', failure=0;
    const requests=[];
    const server=http.createServer(async(req,res)=>{
      const pathname=new URL(req.url,'http://local').pathname;
      let path=pathname==='/'||pathname.startsWith('/chart/')||pathname==='/list'?'/index.html':pathname;
      let bytes,status=200;
      try{bytes=await readFile(`.test-artifacts/pwa/${version}${path}`);}catch{status=404;bytes=Buffer.from('missing');}
      const asset=path.startsWith('/assets/');
      if(failure&&path==='/index.html'&&req.headers.referer?.endsWith('/sw.js')){status=failure;bytes=Buffer.from('isolated failure');}
      const etag='"'+createHash('md5').update(bytes).digest('hex')+'"';
      if(status===200&&req.headers['if-none-match']===etag){status=304;bytes=Buffer.alloc(0);}
      requests.push({at:Date.now(),path,status,referer:req.headers.referer||null});
      res.writeHead(status,{'Content-Type':path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':path.endsWith('.webmanifest')?'application/manifest+json':'text/html',ETag:etag,'Cache-Control':asset?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate'});res.end(bytes);
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
    const browser=await(engine==='webkit'?webkit.launch():chromium.launch({executablePath:chrome}));
    const context=await browser.newContext({recordHar:{path:`.test-artifacts/results/pwa-${engine}.har`,content:'omit'}});
    const page=await context.newPage();const documentLoads=[];
    page.on('request',request=>{if(request.isNavigationRequest())documentLoads.push(request.url());});
    const text=async()=>page.locator('body').innerText();
    const removeForms=async()=>page.evaluate(()=>{document.querySelector('#edit')?.remove();document.querySelector('#notes')?.remove();});
    const swUpdate=async()=>page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
    const missingCache=async()=>page.evaluate(async()=>{if(location.hostname!=='127.0.0.1')throw Error();for(const name of await caches.keys())if(name.startsWith('dabao-static-')){const c=await caches.open(name);for(const key of await c.keys())if(new URL(key.url).pathname==='/index.html')await c.delete(key);}});
    try{
      await page.goto(origin);await page.waitForFunction(()=>!!window.pwaFixture);await page.evaluate(()=>navigator.serviceWorker.ready);
      await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      await page.evaluate(()=>localStorage.setItem('dabao:pwa:diagnostics-enabled','on'));
      await page.waitForTimeout(500);
      const beforeIdle=requests.length;await page.waitForTimeout(30_000);
      const idle=requests.slice(beforeIdle);assert.ok(idle.length<=2&&idle.every(r=>['/sw.js','/favicon.ico'].includes(r.path)),JSON.stringify(idle));
      version='b';await swUpdate();await page.getByTestId('pwa-update-notice').waitFor();
      const beforeUpdate=documentLoads.length;await page.waitForTimeout(500);assert.equal(documentLoads.length,beforeUpdate);
      await page.getByRole('button',{name:'儲存完成，確認更新'}).click();assert.ok((await text()).includes('完成或取消編輯'));assert.equal(documentLoads.length,beforeUpdate);
      await page.evaluate(()=>{document.querySelector('#edit').remove();history.pushState({},'', '/chart/fixture');});
      await page.getByRole('button',{name:'儲存完成，確認更新'}).click();assert.ok((await text()).includes('正在論命'));
      await page.evaluate(()=>history.pushState({},'', '/list'));
      await page.getByLabel('測試筆記').fill('虛構且未儲存的筆記');
      await page.getByRole('button',{name:'儲存完成，確認更新'}).click();assert.ok((await text()).includes('尚有輸入內容'));assert.equal(await page.getByLabel('測試筆記').inputValue(),'虛構且未儲存的筆記');
      await removeForms();
      await context.setOffline(true);
      await page.getByRole('button',{name:'儲存完成，確認更新'}).click();assert.ok((await text()).includes('目前離線'));assert.equal(documentLoads.length,beforeUpdate);
      await context.setOffline(false);
      const other=await context.newPage();await other.goto(origin+'/list');await other.waitForFunction(()=>!!window.pwaFixture);
      await other.evaluate(()=>{document.querySelector('#edit')?.remove();document.querySelector('#notes')?.remove();});
      await Promise.all([page.getByRole('button',{name:'儲存完成，確認更新'}).click(),other.getByRole('button',{name:'儲存完成，確認更新'}).click()]);
      await page.waitForFunction(()=>document.body.textContent.includes('其他排盤'));
      await other.waitForFunction(()=>document.body.textContent.includes('其他排盤'));assert.equal(documentLoads.length,beforeUpdate);
      await other.close();
      await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name:'儲存完成，確認更新'}).click()]);
      await page.waitForFunction(()=>window.pwaFixture?.version==='pwa-bbbbbbbbbbbbbbbb');assert.equal(documentLoads.length,beforeUpdate+1);
      const afterManual=documentLoads.length;await page.waitForTimeout(1000);assert.equal(documentLoads.length,afterManual);
      await removeForms();
      // Storage entry survives reload; repeat version cannot trigger another update.
      assert.ok((await page.evaluate(()=>localStorage.getItem('dabao:pwa:reload-v1'))).includes('pwa-bbbbbbbbbbbbbbbb'));
      await context.setOffline(true);await page.reload();await page.waitForFunction(()=>!!window.pwaFixture);await context.setOffline(false);
      await missingCache();const recoveryStart=requests.length;await page.reload();await page.waitForFunction(()=>!!window.pwaFixture);
      assert.equal(requests.slice(recoveryStart).filter(r=>r.path==='/index.html').length,1);
      const repairedStart=requests.length;
      for(let navigation=0;navigation<4;navigation++){await page.reload();await page.waitForFunction(()=>!!window.pwaFixture);}
      assert.equal(requests.slice(repairedStart).filter(r=>r.path==='/index.html').length,0);
      const fiveNavigationHTMLFetches=requests.slice(recoveryStart).filter(r=>r.path==='/index.html').length;
      assert.equal(fiveNavigationHTMLFetches,1);
      // A failed fallback never schedules retries/reloads and has a 60-second fuse.
      await missingCache();failure=503;const failedStart=requests.length;
      await page.reload();assert.ok((await text()).includes('暫時無法載入'));
      const errorsStart=documentLoads.length;await page.waitForTimeout(2000);assert.equal(documentLoads.length,errorsStart);
      await page.reload();assert.ok((await text()).includes('暫時無法載入'));
      assert.equal(requests.slice(failedStart).filter(r=>r.path==='/index.html').length,1);
      const phases={idleNetwork:idle.length,backgroundUpdateReloads:0,confirmedUpdateReloads:1,cacheRepairFetches:1,fiveNavigationHTMLFetches,subsequentNavigationHTMLFetches:0,failedRecoveryNetwork:1};
      results.push({engine,version:browser.version(),phases,requests,documentLoads});
    }finally{await writeFile(`.test-artifacts/results/requests-${engine}.json`,JSON.stringify(requests,null,2));await writeFile(`.test-artifacts/results/body-${engine}.txt`,await page.locator('body').innerText().catch(()=>''));await context.close();await browser.close();await new Promise(r=>server.close(r));}
  }
  await writeFile('.test-artifacts/results/pwa-browser-results.json',JSON.stringify(results,null,2));
});
