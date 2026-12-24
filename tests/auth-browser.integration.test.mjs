import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const runtime=process.env.PWA_PLAYWRIGHT_MODULE, executable=process.env.CONSULTATION_CHROME_EXECUTABLE;
test('real app with isolated fake Supabase: new/existing login, chart read/edit/save, expired/denied and transient auth', {skip:!runtime||!executable,timeout:180000},async()=>{
  const {chromium,webkit}=await import(runtime);await mkdir('.test-artifacts/results',{recursive:true});
  let origin, mockHandler;
  const server=http.createServer(async(req,res)=>{
    const u=new URL(req.url,'http://local');
    if(u.pathname.startsWith('/auth/v1/')||u.pathname.startsWith('/rest/v1/')){
      let body='';for await(const chunk of req)body+=chunk;
      return mockHandler({request:()=>({url:()=>origin+req.url,method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>JSON.parse(body||'{}')}),fulfill:({status=200,contentType,headers={},body=''})=>{res.writeHead(status,{'Content-Type':contentType,...headers});res.end(body);},abort:()=>{res.writeHead(403);res.end();}});
    }
    const p=u.pathname.includes('.')?u.pathname:'/index.html';try{let data=await readFile('dist'+p);
      // Test-only backend-origin replacement: every Auth/REST call goes to this
      // loopback fake server, including requests passing through a WebKit SW.
      if(p.endsWith('.js'))data=Buffer.from(data.toString().replaceAll('https://desfvqlxyxharknnjvzi.supabase.co',origin));
      res.writeHead(200,{'Content-Type':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.webmanifest')?'application/manifest+json':'text/html','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"});res.end(data);}catch{res.writeHead(404);res.end('missing');}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;const results=[];
  const uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',cid='11111111-1111-4111-8111-111111111111';
  const user={id:uid,email:'fictional@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
  const session=(expires=Date.now()/1000+3600)=>({access_token:'fixture.'+Buffer.from(JSON.stringify({sub:uid,session_id:'fixture-login',exp:expires,iat:Math.floor(Date.now()/1000),aud:'authenticated',role:'authenticated'})).toString('base64url')+'.fixture',refresh_token:'fictional-refresh',token_type:'bearer',expires_in:3600,expires_at:expires,user});
  const client={id:cid,user_id:uid,name:'虛構既有會員',gender:'女',birth_year:1985,birth_month:6,birth_day:15,birth_hour:14,birth_minute:30,type:'我',is_deleted:false,edit_count:0,major_stars:'天梁',created_at:'2026-01-01T00:00:00Z'};
  try{for(const engine of ['chromium','webkit']){
    const browser=await(engine==='webkit'?webkit.launch():chromium.launch({executablePath:executable}));
    try { for(const kind of ['existing','new','expired','denied','transient']){
      const context=await browser.newContext();const requests=[];let rows=kind==='new'?[]:[{...client}],forceAuthError=0,forceSaveError=false;
      mockHandler=async route=>{
        const req=route.request(),u=new URL(req.url());
        if(!u.pathname.startsWith('/auth/v1/')&&!u.pathname.startsWith('/rest/v1/'))return route.abort();
        requests.push({path:u.pathname,method:req.method()});
        const reply=(data,status=200,headers={})=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS',...headers},body:JSON.stringify(data)});
        if(req.method()==='OPTIONS')return reply({});
        if(u.pathname==='/auth/v1/signup')return reply({user});
        if(u.pathname==='/auth/v1/token')return reply(session());
        if(u.pathname==='/auth/v1/logout')return reply({});
        if(u.pathname==='/auth/v1/user')return forceAuthError?reply({message:'isolated auth error',code:'bad_jwt'},forceAuthError):reply(user);
        if(u.pathname.endsWith('/password_reset_status'))return reply({state:'normal'});
        if(u.pathname==='/rest/v1/profiles')return reply([{id:uid,email:user.email,role:'student',max_charts:200,max_edits_per_chart:5,is_banned:false,feature_flags:{screenshot:true,whiteboard:true},has_claimed_welcome_gift:true}]);
        if(u.pathname==='/rest/v1/clients'){
          if(req.method()==='POST'){const payload=req.postDataJSON();const row={...payload,id:cid,is_deleted:false,created_at:client.created_at};rows.push(row);return reply(row,201);}
          if(req.method()==='PATCH'){if(forceSaveError)return reply({message:'isolated save failure'},503);const id=u.searchParams.get('id')?.replace('eq.','');rows=rows.map(row=>row.id===id?{...row,...req.postDataJSON()}:row);return reply(null);}
          const id=u.searchParams.get('id')?.replace('eq.','');const data=id?rows.filter(row=>row.id===id):rows;
          return reply((req.headers()['accept']||'').includes('vnd.pgrst.object')?data[0]:data,200,{'content-range':`0-${Math.max(data.length-1,0)}/${data.length}`});
        }
        return reply([]);
      };
      const page=await context.newPage();page.setDefaultTimeout(12_000);const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
      try{
        if(['expired','denied','transient'].includes(kind))await page.addInitScript(s=>localStorage.setItem('sb-127-auth-token',JSON.stringify(s)),session(kind==='expired'?Date.now()/1000-60:undefined));
        await page.goto(origin+'/list');
        if(kind==='new'||kind==='existing'){
          await page.getByPlaceholder('name@example.com').fill(user.email);await page.locator('input[type="password"]').fill('Fictional-password-123!');
          if(kind==='new'){
            await page.getByRole('button',{name:'註冊',exact:true}).click();await page.locator('form button').click();await page.getByText('註冊成功！請檢查信箱驗證連結').waitFor();await page.getByRole('button',{name:'返回登入'}).click();
          }
          await page.locator('form button').click();
        }
        if(kind==='new'){
          await page.getByPlaceholder('您的暱稱').fill('虛構新會員');await page.getByRole('button',{name:'下一步'}).click();await page.getByRole('button',{name:/女/}).click();await page.getByRole('button',{name:'開始排盤'}).click();
          await page.getByRole('button',{name:'命盤列表',exact:true}).click();await page.getByRole('heading',{name:'命盤列表',exact:true}).waitFor();assert.equal(rows[0].type,'我');
        }else{
          if(kind==='existing')await page.getByRole('button',{name:'命盤列表',exact:true}).click();
          await page.getByRole('heading',{name:'命盤列表',exact:true}).waitFor();
        }
        if(['existing','new','expired'].includes(kind)){
          if(kind==='existing'){
            const row=page.locator('div.group').filter({has:page.getByText('虛構既有會員',{exact:true})});
            await row.locator('button').nth(3).click();await page.getByPlaceholder('輸入姓名',{exact:true}).fill('虛構修改完成');
            forceSaveError=true;await page.getByRole('button',{name:'儲存',exact:true}).click();await page.waitForTimeout(200);
            assert.equal(await page.getByPlaceholder('輸入姓名',{exact:true}).inputValue(),'虛構修改完成');assert.ok(dialogs.pop()?.includes('儲存'));assert.equal(rows[0].name,'虛構既有會員');
            forceSaveError=false;await page.getByRole('button',{name:'儲存',exact:true}).click();
            await page.waitForFunction(()=>!document.querySelector('[data-pwa-editing="true"]'));assert.equal(rows[0].name,'虛構修改完成');
          }
          await page.goto(origin+'/chart/'+cid);await page.waitForURL('**/chart/'+cid);await page.getByText(rows[0].name,{exact:true}).waitFor();
          assert.ok((await page.locator('body').innerText()).includes('命宮'));
        }
        if(kind==='expired')assert.ok(requests.some(r=>r.path==='/auth/v1/token'));
        if(kind==='denied'||kind==='transient'){
          forceAuthError=kind==='denied'?401:503;
          for(let n=0;n<4;n++){await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForTimeout(50);}
          if(kind==='transient'){
            // Explicit reloads are test inputs, not application behavior. Instead
            // ask three real UI profile checks via separate focus windows in time.
            await page.goto(origin+'/list');
          }
          await page.waitForTimeout(1200);
          if(kind==='denied')await page.getByRole('button',{name:'手動重新驗證'}).waitFor();
          const count=requests.length;await page.waitForTimeout(1500);assert.equal(requests.length,count);
        }
        assert.deepEqual(dialogs,[]);
        await page.screenshot({path:`.test-artifacts/results/auth-${engine}-${kind}.png`});
        results.push({engine,kind,requests,storedCharts:rows.length,passed:true});
      }catch(error){await writeFile(`.test-artifacts/results/auth-failure-${engine}-${kind}.txt`,JSON.stringify({error:String(error),body:await page.locator('body').innerText(),html:await page.locator('body').innerHTML(),requests},null,2));throw error;}finally{await context.close();}
    }}finally{await browser.close();}
  }}finally{await new Promise(r=>server.close(r));await writeFile('.test-artifacts/results/auth-browser-results.json',JSON.stringify(results,null,2));}
});
