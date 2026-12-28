import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const runtime=process.env.PWA_PLAYWRIGHT_MODULE,chrome=process.env.CONSULTATION_CHROME_EXECUTABLE,origin=process.env.EXCHANGE_TEST_ORIGIN;
for(const engine of ['chromium','webkit']){
  test(`mobile import sheet ${engine}: manual first, source choice, capture, cancel, image review, focus and responsive footer`,{skip:!runtime||!chrome||!origin,timeout:120000},async()=>{
    const drivers=await import(runtime),browser=await drivers[engine].launch(engine==='chromium'?{executablePath:chrome}:{});
    await mkdir('.test-artifacts/results',{recursive:true});
    try{
      for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1024,1366]]){
        const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
        const page=await context.newPage(),external=[],errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await context.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/')||/^(blob:|data:|about:)/.test(u))return route.continue();external.push(u);return route.abort();});
        try{
          await page.goto(origin+'/tests/fixtures/exchange.html');await page.waitForFunction(()=>!!window.exchangeTest);
          assert.equal(await page.getByRole('dialog',{name:'QR Code 匯入',exact:true}).count(),0);
          assert.equal(await page.locator('input[type=file]').count(),0);
          await page.getByPlaceholder('輸入姓名',{exact:true}).fill('手動內容不可消失');
          assert.equal(await page.getByPlaceholder('輸入姓名',{exact:true}).inputValue(),'手動內容不可消失');
          const footer=page.getByTestId('chart-save-actions');
          assert.equal(await footer.getByRole('button').count(),4);
          for(const button of await footer.getByRole('button').all()){
            const box=await button.boundingBox();assert.ok(box&&box.height>=44&&box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height,JSON.stringify({width,height,box}));
          }
          if(width===390)await page.screenshot({path:`.test-artifacts/results/import-sheet-${engine}-manual.png`});
          await page.getByRole('button',{name:'QR Code',exact:true}).click();
          const dialog=page.getByRole('dialog',{name:'QR Code 匯入',exact:true});await dialog.waitFor();
          assert.equal(await page.locator('input[placeholder="輸入姓名"]').inputValue(),'手動內容不可消失');
          assert.equal(await dialog.getByRole('button').count(),4);
          assert.equal(await page.locator('video').count(),0);
          assert.equal(await dialog.getByLabel('拍照匯入命盤').getAttribute('capture'),'environment');
          assert.equal(await dialog.getByLabel('命盤圖片').getAttribute('capture'),null);
          if(width===390)await page.screenshot({path:`.test-artifacts/results/import-sheet-${engine}-chooser.png`});
          const [photoChooser]=await Promise.all([page.waitForEvent('filechooser'),dialog.getByRole('button',{name:/^拍照/}).click()]);
          assert.equal(await photoChooser.element().getAttribute('capture'),'environment');
          await photoChooser.setFiles([]);
          const back=dialog.getByRole('button',{name:'返回選擇匯入方式',exact:true});
          const backBox=await back.boundingBox();assert.ok(backBox&&backBox.height>=44&&backBox.y>=0&&backBox.y+backBox.height<=height);
          assert.equal(await back.innerText(),'← 返回');
          await back.click();
          assert.equal(await dialog.getByRole('button',{name:/^拍照/}).count(),1);
          assert.equal(await dialog.getByRole('button',{name:/^選圖/}).count(),1);
          assert.equal(await dialog.getByRole('button',{name:/^掃 QR Code/}).count(),1);
          const [cancelImage]=await Promise.all([page.waitForEvent('filechooser'),dialog.getByTestId('select-chart-image').click()]);
          await cancelImage.setFiles([]);
          await back.click();
          assert.equal(await dialog.getByRole('button',{name:/^選圖/}).count(),1);
          await dialog.getByRole('button',{name:'關閉 QR Code 匯入',exact:true}).click();
          assert.equal(await page.getByPlaceholder('輸入姓名',{exact:true}).inputValue(),'手動內容不可消失');
          await page.waitForFunction(()=>document.activeElement?.textContent==='QR Code');
          await page.getByRole('button',{name:'QR Code',exact:true}).click();
          await page.keyboard.press('Shift+Tab');
          assert.ok(await dialog.evaluate(root=>root.contains(document.activeElement)));
          await page.keyboard.press('Escape');
          assert.equal(await dialog.count(),0);
          assert.equal(await page.getByPlaceholder('輸入姓名',{exact:true}).inputValue(),'手動內容不可消失');
          if(width!==390)continue;
          const png=await page.evaluate(async()=>{const t=window.exchangeTest,c=await t.renderBirthQR(t.client,false);return c.toDataURL('image/png').split(',')[1];});
          await page.getByRole('button',{name:'QR Code',exact:true}).click();
          const [imageChooser]=await Promise.all([page.waitForEvent('filechooser'),dialog.getByTestId('select-chart-image').click()]);
          assert.equal(await imageChooser.element().getAttribute('capture'),null);
          await imageChooser.setFiles({name:'fixture-qr.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
          await dialog.getByRole('button',{name:'開始辨識',exact:true}).click();
          await dialog.getByText('辨識結果需核對，尚未儲存',{exact:true}).waitFor();
          assert.equal(await page.locator('input[placeholder="輸入姓名"]').inputValue(),'手動內容不可消失');
          assert.equal(await page.evaluate(()=>window.saved.length),0);
          await page.screenshot({path:`.test-artifacts/results/import-sheet-${engine}-review.png`});
          await dialog.getByRole('button',{name:'填入命盤表單並核對',exact:true}).click();
          assert.equal(await dialog.count(),0);
          assert.equal(await page.getByPlaceholder('YYYY',{exact:true}).inputValue(),'1985');
          assert.equal(await page.evaluate(()=>window.saved.length),0);
          assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
        }catch(error){await page.screenshot({path:`.test-artifacts/results/import-sheet-${engine}-${width}-failure.png`});await writeFile(`.test-artifacts/results/import-sheet-${engine}-${width}-failure.json`,JSON.stringify({error:String(error),text:await page.locator('body').innerText(),external,errors},null,2));throw error;}
        finally{await context.close();}
      }
    }finally{await browser.close();}
  });
  test(`mobile camera ${engine}: denied permission, explicit-only requests, actual QR frame decoding, close and late-grant cleanup`,{skip:!runtime||!chrome||!origin,timeout:120000},async()=>{
    const drivers=await import(runtime),browser=await drivers[engine].launch(engine==='chromium'?{executablePath:chrome}:{});
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const page=await context.newPage(),external=[],errors=[];
    await context.route('**/*',route=>{const u=route.request().url();if(u.startsWith(origin+'/')||/^(blob:|data:|about:)/.test(u))return route.continue();external.push(u);return route.abort();});
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto(origin+'/tests/fixtures/exchange.html');await page.waitForFunction(()=>!!window.exchangeTest);
      await page.evaluate(()=>{window.cameraCalls=0;Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{window.cameraCalls++;throw new DOMException('denied','NotAllowedError');}}});});
      await page.getByRole('button',{name:'QR Code',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.cameraCalls),0);
      const dialog=page.getByRole('dialog',{name:'QR Code 匯入',exact:true});
      await dialog.getByRole('button',{name:/^掃 QR Code/}).click();await dialog.getByRole('alert').filter({hasText:'相機權限未開啟'}).waitFor();
      assert.equal(await page.evaluate(()=>window.cameraCalls),1);
      await dialog.getByRole('button',{name:'返回選擇匯入方式',exact:true}).click();
      await page.evaluate(()=>{Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async constraints=>{
        window.cameraCalls++;window.lastCameraConstraints=constraints;
        const t=window.exchangeTest;window.cameraFrame=await t.renderBirthQR(t.client,false);
        window.cameraCanvas=document.createElement('canvas');window.cameraCanvas.width=window.cameraFrame.width;window.cameraCanvas.height=window.cameraFrame.height;
        window.fakeCamera=window.cameraCanvas.captureStream(5);window.cameraTracks=window.fakeCamera.getTracks();
        const timer=setInterval(()=>{if(window.cameraTracks.every(t=>t.readyState==='ended'))return clearInterval(timer);window.cameraCanvas.getContext('2d').drawImage(window.cameraFrame,0,0);},100);
        return window.fakeCamera;
      }}});});
      await dialog.getByRole('button',{name:/^掃 QR Code/}).click();
      await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
      await dialog.getByRole('button',{name:'掃描',exact:true}).click();
      await dialog.getByText('辨識結果需核對，尚未儲存',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.lastCameraConstraints.audio),false);
      assert.equal(await page.evaluate(()=>window.lastCameraConstraints.video.facingMode),'environment');
      assert.ok(await page.evaluate(()=>window.cameraTracks.every(t=>t.readyState==='ended')));
      await dialog.getByRole('button',{name:'填入命盤表單並核對',exact:true}).click();
      assert.equal(await page.getByPlaceholder('YYYY',{exact:true}).inputValue(),'1985');
      assert.equal(await page.evaluate(()=>window.saved.length),0);
      await page.getByRole('button',{name:'QR Code',exact:true}).click();
      await dialog.getByRole('button',{name:/^掃 QR Code/}).click();
      await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
      await dialog.getByRole('button',{name:'返回選擇匯入方式',exact:true}).click();
      assert.ok(await page.evaluate(()=>window.cameraTracks.every(t=>t.readyState==='ended')));
      assert.equal(await dialog.getByRole('button',{name:/^拍照/}).count(),1);
      await page.evaluate(()=>{Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>new Promise(resolve=>{window.resolveLateCamera=resolve;})}});});
      await dialog.getByRole('button',{name:/^掃 QR Code/}).click();
      await dialog.getByRole('button',{name:'關閉 QR Code 匯入',exact:true}).click();
      await page.evaluate(()=>{window.fakeCamera=window.cameraCanvas.captureStream(5);window.cameraTracks=window.fakeCamera.getTracks();window.resolveLateCamera(window.fakeCamera);});
      await page.waitForFunction(()=>window.cameraTracks.every(t=>t.readyState==='ended'));
      assert.equal(await dialog.count(),0);assert.equal(await page.evaluate(()=>window.saved.length),0);
      assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    }catch(error){await page.screenshot({path:`.test-artifacts/results/import-camera-${engine}-failure.png`});await writeFile(`.test-artifacts/results/import-camera-${engine}-failure.json`,JSON.stringify({error:String(error),text:await page.locator('body').innerText(),external,errors},null,2));throw error;}
    finally{await context.close();await browser.close();}
  });
}
