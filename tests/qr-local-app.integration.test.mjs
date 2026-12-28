import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startLocalQRSandbox, sandboxAccount } from '../scripts/local-qr-sandbox.mjs';

const runtime = process.env.PWA_PLAYWRIGHT_MODULE, executablePath = process.env.CONSULTATION_CHROME_EXECUTABLE;
test('full local app: branded QR download, direct image chooser, review, duplicate confirmation, durable local save and PWA editing protection', { skip: !runtime || !executablePath, timeout: 120000 }, async () => {
  const { chromium, webkit } = await import(runtime);
  await mkdir('.test-artifacts/results', { recursive: true });
  for (const engine of ['chromium', 'webkit']) {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'ziwei-qr-sandbox-'));
    const sandbox = await startLocalQRSandbox({ port: 0, dataPath: path.join(folder, 'data.json') });
    const browser = await (engine === 'webkit' ? webkit.launch() : chromium.launch({ executablePath }));
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage(), unexpected = [], dialogs = [];
    await context.route('**/*', route => {
      const request = route.request();
      if (request.url().startsWith(sandbox.origin + '/') || /^(blob:|data:|about:)/.test(request.url())) return route.continue();
      unexpected.push(new URL(request.url()).origin); return route.abort();
    });
    page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });
    try {
      await page.goto(sandbox.origin + '/list');
      await page.getByPlaceholder('name@example.com').fill(sandboxAccount.email);
      await page.locator('input[type="password"]').fill(sandboxAccount.password);
      await page.locator('form button').click();
      await page.getByRole('button', { name: '命盤列表', exact: true }).click();
      await page.getByText('QR 示範命例', { exact: true }).click();
      await page.getByRole('button', { name: '命例分享 QR Code', exact: true }).click();
      await page.getByAltText('中央為大寶字樣的命例 QR Code').waitFor();
      await page.screenshot({ path: `.test-artifacts/results/qr-local-${engine}-share.png` });
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '儲存 PNG', exact: true }).click()]);
      const imagePath = await download.path(); assert.ok(imagePath);
      await page.getByRole('button', { name: '關閉命例分享', exact: true }).click();
      await page.getByRole('button', { name: '列表', exact: true }).click();
      await page.getByRole('button', { name: '圖片／QR 匯入', exact: true }).click();
      assert.equal(await page.locator('[data-pwa-editing="true"]').count(), 1);
      assert.equal(await page.getByRole('dialog',{name:'QR Code 匯入',exact:true}).count(),0);
      await page.getByRole('button',{name:'QR Code',exact:true}).click();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('select-chart-image').click()]);
      await chooser.setFiles({ name: 'fictional-qr.png', mimeType: 'image/png', buffer: await readFile(imagePath) });
      await page.getByRole('button', { name: '開始辨識', exact: true }).click();
      await page.getByText('辨識結果需核對，尚未儲存', { exact: true }).waitFor();
      await page.getByRole('button', { name: '填入命盤表單並核對', exact: true }).click();
      assert.equal(await page.getByPlaceholder('YYYY', { exact: true }).inputValue(), '1990');
      await page.getByPlaceholder('輸入姓名', { exact: true }).fill('本機 QR 匯入驗收');
      const initial = JSON.parse(await readFile(sandbox.dataPath)); assert.equal(initial.clients.length, 2);
      await page.getByRole('button', { name: '儲存', exact: true }).click();
      assert.ok(dialogs.pop()?.includes('核對'));
      await page.getByLabel('我已核對原圖、性別、出生曆法、年月日及時間；所有儲存內容由我確認。').check();
      await page.getByRole('button', { name: '儲存', exact: true }).click();
      await page.getByText('有相同出生條件的命例，不一定是同一人', { exact: true }).waitFor();
      assert.equal(JSON.parse(await readFile(sandbox.dataPath)).clients.length, 2);
      await page.getByRole('button', { name: '仍建立新命例（不合併或覆蓋）', exact: true }).click();
      await page.getByText('本機 QR 匯入驗收', { exact: true }).waitFor();
      const saved = JSON.parse(await readFile(sandbox.dataPath)).clients.find(c => c.name === '本機 QR 匯入驗收');
      assert.equal(saved.birth_year, 1990); assert.equal(saved.birth_source.time.minute, 20);
      await page.getByText('本機 QR 匯入驗收', { exact: true }).click();
      await page.getByRole('button', { name: '命例分享 QR Code', exact: true }).waitFor();
      await page.screenshot({ path: `.test-artifacts/results/qr-local-${engine}-saved.png` });
      await page.reload(); await page.getByText('本機 QR 匯入驗收', { exact: true }).waitFor();
      assert.deepEqual(dialogs, []); assert.deepEqual(unexpected, []);
      assert.ok(sandbox.diagnostics.joins >= 1, JSON.stringify(sandbox.diagnostics));
      assert.equal(sandbox.diagnostics.rejectedFrames, 0);
      assert.equal((await fetch(sandbox.origin + '/api/anything')).status, 503);
      assert.equal((await fetch(sandbox.origin + '/auth/v1/user')).status, 401);
      assert.equal((await fetch(sandbox.origin + '/auth/v1/token', { method: 'POST', headers: { Origin: 'https://example.invalid' }, body: '{}' })).status, 403);
    } catch (error) {
      await writeFile(`.test-artifacts/results/qr-local-${engine}-failure.json`, JSON.stringify({ error: String(error), body: await page.locator('body').innerText(), unexpected, dialogs, diagnostics:sandbox.diagnostics }, null, 2)); throw error;
    } finally { await context.close(); await browser.close(); await new Promise(resolve => sandbox.server.close(resolve)); }
  }
});
