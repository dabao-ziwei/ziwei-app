import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { startLocalQRSandbox, sandboxAccount } from '../scripts/local-qr-sandbox.mjs';
const module={exports:{}};
new Function('require','module','exports',buildSync({entryPoints:['src/logic/exchange/link.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'}).outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const {encodeExchangeLink}=module.exports;
const runtime=process.env.PWA_PLAYWRIGHT_MODULE,executablePath=process.env.CONSULTATION_CHROME_EXECUTABLE;
test('camera deep link: login handoff, reload, checked save, cancellation, corruption and no payload requests in Chromium/WebKit', {skip:!runtime||!executablePath,timeout:120000},async()=>{
  const {chromium,webkit}=await import(runtime);
  for(const engine of ['chromium','webkit']){
    const folder=await mkdtemp(path.join(os.tmpdir(),'ziwei-qr-link-'));
    const sandbox=await startLocalQRSandbox({port:0,dataPath:path.join(folder,'data.json')});
    const browser=await(engine==='webkit'?webkit.launch():chromium.launch({executablePath}));
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const page=await context.newPage(),requests=[],external=[],errors=[],dialogs=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
    await context.route('**/*',route=>{const url=route.request().url();requests.push(url);if(url.startsWith(sandbox.origin+'/')||/^(blob:|data:|about:)/.test(url))return route.continue();external.push(url);return route.abort();});
    const birth={format:'dabao.ziwei.birth',version:1,name:'手機掃碼假命例',gender:'男',date:{calendar:'solar',year:1972,month:3,day:12,leap:false},time:{kind:'clock',hour:10,minute:20},timeBasis:'original'};
    const link=encodeExchangeLink(birth,sandbox.origin);
    try{
      await page.goto(link);await page.getByText('已讀取命例 QR，請登入後核對並匯入。尚未儲存任何命盤。').waitFor();
      assert.equal(page.url(),sandbox.origin+'/import-chart');
      await page.getByPlaceholder('name@example.com').fill(sandboxAccount.email);await page.locator('input[type="password"]').fill(sandboxAccount.password);await page.locator('form button').click();
      await page.getByPlaceholder('YYYY',{exact:true}).waitFor();assert.equal(await page.getByPlaceholder('YYYY',{exact:true}).inputValue(),'1972');
      assert.equal(await page.getByPlaceholder('輸入姓名',{exact:true}).inputValue(),birth.name);
      assert.equal(JSON.parse(await readFile(sandbox.dataPath)).clients.length,2);
      await page.reload();await page.getByPlaceholder('YYYY',{exact:true}).waitFor();assert.equal(await page.getByPlaceholder('YYYY',{exact:true}).inputValue(),'1972');
      await page.screenshot({path:`.test-artifacts/results/qr-link-${engine}-review.png`});
      assert.equal(await page.locator('[data-pwa-editing="true"]').count(),1);
      await page.getByRole('button',{name:'儲存',exact:true}).click();assert.ok(dialogs.pop()?.includes('核對'));
      await page.getByLabel('我已核對 QR Code 內容、性別、出生曆法、年月日及時間；所有儲存內容由我確認。').check();
      await page.getByRole('button',{name:'儲存',exact:true}).click();await page.waitForURL('**/list');
      await page.getByText(birth.name,{exact:true}).waitFor();assert.equal(JSON.parse(await readFile(sandbox.dataPath)).clients.length,3);
      await page.goto(sandbox.origin+'/import-chart');await page.getByRole('alert').filter({hasText:'過期'}).waitFor();
      await page.goto(link);await page.getByRole('button',{name:'取消',exact:true}).click();await page.waitForURL('**/list');
      await page.goto(sandbox.origin+'/import-chart');await page.getByRole('alert').filter({hasText:'過期'}).waitFor();
      await page.goto(sandbox.origin+'/import-chart#DZ1:bad');await page.getByRole('alert').waitFor();assert.equal(page.url(),sandbox.origin+'/import-chart');
      await page.screenshot({path:`.test-artifacts/results/qr-link-${engine}-invalid.png`});
      assert.equal(JSON.parse(await readFile(sandbox.dataPath)).clients.length,3);
      assert.ok(requests.every(url=>!url.includes('DZ1')&&!url.includes('手機掃碼')));assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
    }finally{await context.close();await browser.close();await new Promise(resolve=>sandbox.server.close(resolve));}
  }
});
