import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const base = process.env.CRM_TEST_URL, artifacts = process.env.CRM_REAL_ARTIFACTS;
if (!base || !artifacts) throw Error('Use run_task09.py');
const sql = query => execFileSync(process.env.CRM_MYSQL_BIN+'/mysql.exe', ['--no-defaults','--protocol=tcp','--host=127.0.0.1',`--port=${process.env.CRM_DB_PORT}`,'--user=root','--batch','--skip-column-names','--default-character-set=utf8mb4',`--database=${process.env.CRM_DB_NAME}`], {input:query,encoding:'utf8'}).trim();
const records=[];
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE});
async function run(name, work, width=1440) {
  await test(name, async () => {
    const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();
    page.setDefaultTimeout(10000);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource:'))errors.push(m.text());});
    page.on('response', async r=>{if(new URL(r.url()).pathname.startsWith('/api/')) {let body;try{body=await r.json();}catch{} requests.push({url:r.url(),method:r.request().method(),status:r.status(),body});}});
    let status='PASS',detail='';
    try {await work(page,context);assert.deepEqual(errors,[],'runtime errors');}
    catch(e){status='FAIL';detail=e.stack;throw e;}
    finally {
      const file=name.replace(/[^a-zA-Z0-9-]/g,'_');
      await page.screenshot({path:artifacts+'/'+file+'.png',fullPage:true}).catch(()=>{});
      const redact = value => {
        if (Array.isArray(value)) return value.map(redact);
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,/password|token/i.test(k)?'[REDACTED]':redact(v)]));
        if (typeof value === 'string') return value.replace(/([?&]token=)[^&\s"']+/g,'$1[REDACTED]');
        return value;
      };
      records.push(redact({name,status,detail,errors,requests}));
      writeFileSync(artifacts+'/browser-results.json',JSON.stringify(records,null,2));
      await context.close();
    }
  });
}
async function login(context){const r=await context.request.post(base+'/api/auth/login.php',{data:{login_id:'seller.one@example.test',password:'DemoCrm2026'}});assert.equal(r.status(),200,await r.text());}
async function registerConfirm(page,email){
  await page.goto(base+'/register');
  await page.locator('#reg-email').fill(email);
  await page.locator('#reg-password').fill('Task09Password2026');
  await page.locator('#reg-password-confirm').count().then(async n=>{await page.locator(n?'#reg-password-confirm':'[name=password_confirm]').fill('Task09Password2026');});
  await page.locator('#reg-name').fill('Task09 Browser');
  await page.getByLabel('Avatar',{exact:true}).setInputFiles(process.env.CRM_PROFILE_PNG);
  await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  await page.getByRole('button',{name:'Đăng ký',exact:true}).waitFor();
}
try {
  await run('registration three steps activation and real login',async(page,context)=>{
    const email='browser09@example.test';
    const before=sql('SELECT COUNT(*) FROM users');
    await registerConfirm(page,email);
    assert.equal(sql('SELECT COUNT(*) FROM users'),before);
    await page.getByRole('button',{name:'Sửa lại'}).click();
    assert.equal(await page.locator('#reg-email').inputValue(),email);
    await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
    await page.getByRole('button',{name:'Đăng ký',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Đăng ký thành công'}).waitFor();
    assert.equal(sql(`SELECT status FROM users WHERE email='${email}'`),'0');
    const token=sql(`SELECT activation_token FROM users WHERE email='${email}'`);
    await page.goto(base+'/activate?token='+token);
    await page.getByRole('status').filter({hasText:'Bạn có thể đăng nhập'}).waitFor();
    assert.equal(sql(`SELECT status FROM users WHERE email='${email}'`),'1');
    await page.goto(base+'/login');
    await page.locator('input[name=login_id]').fill(email);
    await page.locator('input[type=password]').fill('Task09Password2026');
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await page.waitForURL('**/home');
    assert.equal((await (await context.request.get(base+'/api/auth/me.php')).json()).data.email,email);
  });
  await run('registration confirmation masks password',async page=>{
    await registerConfirm(page,'mask09@example.test');
    assert.equal((await page.locator('body').innerText()).includes('Task09Password2026'),false,'plaintext password exposed at confirmation');
  });
  await run('registration keyboard errors and loading',async(page,context)=>{
    await page.goto(base+'/register');
    await page.locator('#reg-email').focus();await page.keyboard.press('Enter');
    await page.locator('#reg-email[aria-invalid=true]').waitFor();
    assert.ok(await page.getByRole('alert').count()>=4);
    const cdp=await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:700,downloadThroughput:1000000,uploadThroughput:1000000});
    await page.locator('#reg-email').fill('loading09@example.test');await page.locator('#reg-password').fill('Task09Password2026');
    await page.locator('#reg-password-confirm').fill('Task09Password2026');await page.locator('#reg-name').fill('Loading');
    await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
    assert.equal(await page.locator('form').getAttribute('aria-busy'),'true');
    assert.equal(await page.locator('fieldset').evaluate(e=>e.disabled),true);
    await page.getByRole('button',{name:'Đăng ký',exact:true}).waitFor();
  });
  await run('activation browser expired and used tokens',async(page,context)=>{
    const r=await context.request.post(base+'/api/user/register.php',{data:{email:'expired09@example.test',name:'Expired',password:'Task09Password2026',password_confirm:'Task09Password2026',phase:'commit'}});
    assert.equal(r.status(),200);
    const token=sql("SELECT activation_token FROM users WHERE email='expired09@example.test'");
    sql("UPDATE users SET token_expired=NOW()-INTERVAL 1 HOUR WHERE email='expired09@example.test'");
    await page.goto(base+'/activate?token='+token);await page.getByRole('link',{name:'Đăng ký lại'}).waitFor();
    assert.equal(sql("SELECT status FROM users WHERE email='expired09@example.test'"),'0');
    await page.goto(base+'/activate?token=already-used');await page.getByRole('alert').waitFor();
  });
  await run('registration network failure retry retains form',async(page,context)=>{
    await page.goto(base+'/register');
    await page.locator('#reg-email').fill('retry09@example.test');await page.locator('#reg-password').fill('Task09Password2026');
    await page.locator('#reg-password-confirm').fill('Task09Password2026');await page.locator('#reg-name').fill('Retry');
    await context.setOffline(true);await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.getByRole('alert').waitFor();
    assert.equal(await page.locator('#reg-email').inputValue(),'retry09@example.test');
    await context.setOffline(false);await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.getByRole('button',{name:'Đăng ký',exact:true}).waitFor();
  });
  await run('report browser no data',async(page,context)=>{
    await login(context);await page.goto(base+'/report');await page.locator('.kpi').first().waitFor();
    await page.getByLabel('Từ tháng',{exact:true}).fill('2020-01');await page.getByLabel('Đến tháng',{exact:true}).fill('2020-01');
    await page.getByRole('button',{name:'Xem báo cáo'}).click();await page.getByText('Chưa có dữ liệu trong khoảng thời gian này.',{exact:true}).waitFor();
    assert.equal(await page.locator('.kpi').count(),7);assert.equal(await page.locator('canvas').count(),0);
  });
  await run('forgot keyboard validation success non enumeration',async(page,context)=>{
    await page.goto(base+'/forgot-password');
    await page.locator('#forgot-email').waitFor();
    assert.equal(await page.locator('#forgot-email').evaluate(e=>document.activeElement===e),true);
    await page.keyboard.press('Enter');
    await page.getByRole('alert').waitFor();
    assert.equal(await page.locator('#forgot-email').getAttribute('aria-invalid'),'true');
    let notice;
    for(const email of ['seller.one@example.test','unknown09@example.test']){
      await page.getByLabel('Email',{exact:true}).fill(email);
      await page.keyboard.press('Enter');
      await page.getByRole('status').waitFor();
      const current=await page.getByRole('status').innerText();
      if(notice)assert.equal(current,notice);notice=current;
    }
    assert.equal(sql('SELECT reset_requested FROM users WHERE id=1'),'1');
    assert.equal((await context.request.post(base+'/api/auth/forgot_password.php',{data:{email:'unknown09@example.test'}})).status(),200);
  });
  await run('CSV browser preview confirm customers orders picker',async(page,context)=>{
    await login(context);
    const before=sql('SELECT COUNT(*) FROM customers');
    await page.goto(base+'/customers/import');
    const template=await context.request.get(base+'/web/import_template.csv');assert.equal(template.status(),200);
    await page.getByLabel('Tệp CSV',{exact:true}).setInputFiles({name:'task09.csv',mimeType:'text/csv',buffer:Buffer.from('\ufeffcode,name,type,email,phone,facebook,note\nBROWSER09,Nguyễn CSV,lead,browser-csv09@example.test,,,\n')});
    await page.getByRole('button',{name:/Kiểm tra/}).click();
    await page.getByRole('button',{name:'Nhập 1 dòng'}).waitFor();
    assert.equal(sql('SELECT COUNT(*) FROM customers'),before);
    await page.getByRole('button',{name:'Nhập 1 dòng'}).click();
    await page.getByRole('status').filter({hasText:'Đã nhập:'}).waitFor();
    assert.equal(Number(sql('SELECT COUNT(*) FROM customers')),Number(before)+1);
    const cid=sql("SELECT id FROM customers WHERE code='BROWSER09'");
    const picker=await (await context.request.get(base+'/api/orders/index.php?mode=customers')).json();
    assert.ok(picker.data.items.some(x=>String(x.id)===cid));
    await page.goto(base+'/orders/new?customer_id='+cid);
    await page.waitForFunction(id=>document.querySelector('#order-customer_id')?.value===id,cid);
  });
  await run('imported customer visible in Customers destination',async(page,context)=>{
    await login(context);
    const response=page.waitForResponse(r=>r.url().includes('/api/customers/index.php'));
    await page.goto(base+'/customers');
    const r=await response;assert.equal(r.status(),200,await r.text());
    await page.getByText('Nguyễn CSV',{exact:true}).waitFor();
  });
  await run('report real month filter seven KPI four charts top links',async(page,context)=>{
    await login(context);await page.goto(base+'/report');
    await page.locator('.kpi').first().waitFor();
    assert.equal(await page.locator('.kpi').count(),7);
    assert.equal(await page.locator('canvas').count(),4);
    const month=sql("SELECT DATE_FORMAT(MAX(order_date),'%Y-%m') FROM orders WHERE user_id=1");
    await page.getByLabel('Từ tháng',{exact:true}).fill(month);await page.getByLabel('Đến tháng',{exact:true}).fill(month);
    const response=page.waitForResponse(r=>r.url().includes('/api/report/index.php')&&r.url().includes('from='+month));
    await page.getByRole('button',{name:'Xem báo cáo'}).click();
    const data=await (await response).json();
    const expected=sql(`SELECT SUM(total_amount) FROM orders WHERE user_id=1 AND payment_status<>4 AND DATE_FORMAT(order_date,'%Y-%m')='${month}'`);
    assert.equal(String(data.data.kpi.revenue),expected);
    await page.getByRole('button',{name:'Xem báo cáo'}).waitFor({state:'visible'});
    const top=page.locator('table tbody tr');assert.equal(await top.count(),data.data.top_customers.length);
    const link=top.first().getByRole('link');assert.equal(await link.getAttribute('href'),'/customers/'+data.data.top_customers[0].id);
    await page.getByLabel('Từ tháng',{exact:true}).fill('2026-12');await page.getByLabel('Đến tháng',{exact:true}).fill('2026-01');
    await page.getByRole('button',{name:'Xem báo cáo'}).click();await page.locator('#report-from[aria-invalid=true]').waitFor();
    await page.getByLabel('Từ tháng',{exact:true}).fill(month);await page.getByLabel('Đến tháng',{exact:true}).fill(month);
    await page.getByRole('button',{name:'Xem báo cáo'}).click();assert.equal(await page.locator('#report-from').getAttribute('aria-invalid'),'false');
  });
  await run('real protected return retains customer query',async page=>{
    await page.goto(base+'/orders/new?customer_id=1');await page.waitForURL('**/login');
    await page.locator('input[name=login_id]').fill('seller.one@example.test');await page.locator('input[type=password]').fill('DemoCrm2026');
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await page.waitForURL('**/orders/new*');
    assert.equal(new URL(page.url()).search,'?customer_id=1');
  });
  await run('dashboard contact link real API',async(page,context)=>{
    await login(context);await page.goto(base+'/home');
    const response=page.waitForResponse(r=>r.url().includes('/api/customers/index.php'));
    await page.locator('a[href="/customers?need_contact=1"]').first().click();
    const r=await response;assert.equal(r.status(),200,await r.text());
  });
  for(const width of [1440,768,375,320])for(const path of ['/register','/forgot-password','/activate?token=invalid','/customers/import','/report']){
    await run('viewport '+width+' '+path,async(page,context)=>{
      if(path==='/report'||path==='/customers/import')await login(context);
      await page.goto(base+path);await page.locator('h1').waitFor();
      if(path==='/report')await page.locator('.kpi').first().waitFor();
      if(path.startsWith('/activate'))await page.getByRole('alert').waitFor();
      await page.evaluate(()=>document.fonts.ready);
      const geometry=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(e=>({tag:e.tagName,class:e.className,right:e.getBoundingClientRect().right}))}));
      assert.ok(geometry.document<=width+1,JSON.stringify(geometry));
      for(const input of await page.locator('input:not([type=hidden]):not([type=radio])').all())assert.ok(await input.evaluate(e=>e.labels.length>0),'missing label');
      await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement!==document.body),true);
    },width);
  }
} finally {await browser.close();}
