const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try {
  const page=await browser.newPage({viewport:{width:375,height:740}});
  const data=fs.readFileSync(process.argv[2]);
  const board=data.toString('ascii',8,32).split('\0')[0];
  const state={board,room:200000,version:''};
  let broken=true;
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname==='/gd')return route.fulfill({contentType:'text/html',body:fs.readFileSync(__dirname+'/../web/recovery.htm')});
   if(url.pathname==='/gd/status' && !broken)return route.fulfill({json:state});
   if(url.pathname==='/gd/status')return route.fulfill({contentType:'text/html',body:'<html>Manager</html>'});
   assert.equal(request.headers()['x-glowdeck'],'1');
   assert.equal(request.headers().origin,url.origin);
   assert.equal(url.pathname,'/gd/install');
   assert.deepEqual(request.postDataBuffer(),data);
   state.version='2.5.0';
   return route.fulfill({body:'Done'});
  });
  await page.goto('http://controller.local/gd');
  await page.getByText(/Invalid controller status/).waitFor();
  assert(await page.isDisabled('#file'));
  broken=false;
  await page.reload();
  await page.getByText(/No valid UI/).waitFor();
  const select=buffer=>page.setInputFiles('#file',{name:'ui.gdu',mimeType:'application/octet-stream',buffer});
  const bad=Buffer.from(data);
  bad[8]^=1;
  await select(bad);
  await page.getByText(/compatible GlowDeck/).waitFor();
  assert(await page.isDisabled('#install'));
  assert(await page.isVisible('#sum'));
  assert.equal(await page.getAttribute('#fb','class'),'no');
  state.room=data.length-1;
  await page.reload();
  await select(data);
  await page.getByText(/Insufficient storage: the package needs \d+ KiB and \d+ KiB is free/).waitFor();
  assert(await page.isDisabled('#install'));
  state.room=200000;
  await page.reload();
  for(let i=0;i<2;i++){
   await select(data);
   assert.match(await page.textContent('#fb'),/matches this controller/);
   assert.equal(await page.textContent('#fn'),'ui.gdu');
   await page.click('#install');
   await page.getByText('Done').waitFor();
  }
  // Without room to keep the current interface, the update replaces it and says so.
  state.keep=data.length-1;
  await page.reload();
  await select(data);
  await page.getByText(/not room to keep the current interface during the update, so it is removed first/).waitFor();
  assert(!await page.isDisabled('#install'));
  assert.equal(await page.locator('button').count(),1,'no rollback button');
  assert(await page.isVisible('#open'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('Recovery UI checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
