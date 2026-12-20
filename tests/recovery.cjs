const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try {
  const page=await browser.newPage({viewport:{width:375,height:740}});
  const data=fs.readFileSync(process.argv[2]);
  const board=data.toString('ascii',8,32).split('\0')[0];
  const state={board,room:200000,version:''};
  let broken=true,github=null,presets={size:0,compact:0,free:0},installs=[];
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname==='/gd')return route.fulfill({contentType:'text/html',body:fs.readFileSync(__dirname+'/../web/recovery.htm')});
   if(url.pathname==='/gd/status' && !broken)return route.fulfill({json:state});
   if(url.pathname==='/gd/presets' && request.method()==='GET')return route.fulfill({json:presets});
   if(url.pathname==='/gd/status')return route.fulfill({contentType:'text/html',body:'<html>Manager</html>'});
   assert.equal(request.headers()['x-glowdeck'],'1');
   if(url.pathname==='/gd/presets'){
    presets={size:30000,compact:30000,free:110000};
    return route.fulfill({body:'Presets compacted.'});
   }
   if(github)return github(url,route);
   assert.equal(request.headers().origin,url.origin);
   assert.equal(url.pathname,'/gd/install');
   installs.push(url.search);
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
  assert.equal(await page.locator('section:not(#gh):not(#pre) button').count(),1,'no rollback button');
  assert(await page.isVisible('#open'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(!installs.includes('?tight=1'));
  // Only room within the presets margin: explain, ask, and send tight=1 only when accepted.
  Object.assign(state,{room:data.length-1,keep:0,tight:data.length+4096});
  await page.reload();
  await select(data);
  await page.getByText(/WLED keeps for saving presets/).waitFor();
  assert(!await page.isDisabled('#install'));
  let asked=0;
  page.once('dialog',d=>{asked++;assert.match(d.message(),/Install anyway/);d.dismiss()});
  const before=installs.length;
  await page.click('#install');
  await page.waitForTimeout(200);
  assert.equal(asked,1);
  assert.equal(installs.length,before);
  page.once('dialog',d=>{asked++;d.accept()});
  await page.click('#install');
  await page.getByText('Done').waitFor();
  assert.deepEqual(installs.slice(-1),['?tight=1']);
  state.tight=data.length-1;
  await page.reload();
  await select(data);
  await page.getByText(/Insufficient storage/).waitFor();
  assert(await page.isDisabled('#install'));
  Object.assign(state,{room:200000,keep:200000,tight:200000});
  // Presets: hidden unless compacting frees a block; compacting is a POST and the result stays.
  await page.reload();
  assert(!await page.isVisible('#pre'));
  presets={size:76000,compact:30000,free:65536};
  await page.reload();
  await page.getByText(/presets\.json 75 KiB · 30 KiB after compacting · 64 KiB free/).waitFor();
  assert.equal(await page.getAttribute('#pbak','href'),'/presets.json');
  await page.click('#pcomp');
  await page.getByText('Presets compacted.').waitFor();
  await page.getByText(/presets\.json 30 KiB · 108 KiB free/).waitFor();
  assert(await page.isVisible('#pre') && !await page.isVisible('#pcomp'));
  // GitHub: without the gh field the section stays hidden; with it the page checks on load.
  assert(!await page.isVisible('#gh'));
  const calls=[];
  let restart=0;
  Object.assign(state,{version:'2.10.0',fw:'2.10.0',ota:true,repo:'owner/repo',gh:{phase:0,done:0,total:0,tag:'',ok:false,msg:''}});
  github=(url,route)=>{
   calls.push(url.pathname+url.search);
   if(url.pathname==='/gd/check')Object.assign(state.gh,{tag:'v2.11.0',ok:true,msg:'Checked GitHub'});
   else if(url.search==='?fw=1')Object.assign(state.gh,{phase:2,done:25,total:100}),restart=1;
   else Object.assign(state.gh,{phase:3,done:10,total:100});
   return route.fulfill({status:202,body:'Started'});
  };
  const status=state;
  await page.unroute('**/gd/status').catch(()=>{});
  await page.route('**/gd/status',route=>{
   if(restart===1){restart=2;return route.fulfill({json:status})}
   if(restart===2){restart=3;Object.assign(status.gh,{phase:4});return route.fulfill({json:status})}
   if(restart===3){restart=4;return route.abort()}
   if(restart===4){restart=0;Object.assign(status,{fw:'2.11.0',version:'2.11.0',gh:{phase:0,done:0,total:0,tag:'',ok:false,msg:''}})}
   return route.fulfill({json:status});
  });
  await page.reload();
  await page.getByText('Update firmware and interface to 2.11.0').waitFor();
  assert.deepEqual(calls,['/gd/check']);
  assert.match(await page.textContent('#ghv'),/Firmware 2\.10\.0 · Interface 2\.10\.0 · Latest release v2\.11\.0/);
  assert(!await page.isVisible('#ui'),'interface-only update needs matching firmware');
  // Locked firmware updates: explain instead of offering the button.
  status.ota=false;
  await page.click('#chk');
  await page.getByText(/Firmware updates are locked/).waitFor();
  assert(!await page.isVisible('#all'));
  status.ota=true;
  await page.click('#chk');
  await page.click('#all');
  await page.getByText(/Updated to 2\.11\.0/).waitFor({timeout:20000});
  assert.deepEqual(calls.slice(-1),['/gd/fetch?fw=1']);
  // Firmware current, interface behind: offer the interface alone and show progress.
  Object.assign(status,{version:'2.10.0'});
  await page.click('#chk');
  await page.click('#ui');
  assert.deepEqual(calls.slice(-1),['/gd/fetch']);
  await page.getByText(/Downloading interface… 10%/).waitFor();
  assert(await page.isVisible('#bar') && await page.isDisabled('#file'));
  Object.assign(status,{version:'2.11.0',gh:{...status.gh,phase:0,ok:true,msg:'Interface installed'}});
  await page.getByText('Up to date.').waitFor();
  // A release interface that only fits within the presets margin asks first; one that cannot fit
  // at all hides the buttons.
  Object.assign(status,{version:'2.10.0',room:1000,tight:200000,gh:{...status.gh,size:100000,msg:'Checked GitHub'}});
  await page.click('#chk');
  await page.getByText(/WLED keeps for saving presets/).waitFor();
  page.once('dialog',d=>d.accept());
  await page.click('#ui');
  assert.deepEqual(calls.slice(-1),['/gd/fetch?tight=1']);
  Object.assign(status,{version:'2.10.0',tight:50000,gh:{...status.gh,phase:0,ok:true}});
  await page.click('#chk');
  await page.getByText(/only 49 KiB can be freed/).waitFor();
  assert(!await page.isVisible('#ui') && !await page.isVisible('#all'));
  Object.assign(status,{version:'2.11.0',room:200000,tight:200000});
  // A failed job shows the controller's message.
  Object.assign(status.gh,{ok:false,msg:'Firmware checksum mismatch'});
  await page.reload();
  await page.getByText('Firmware checksum mismatch').waitFor();
  assert.equal(await page.getAttribute('#ghmsg','class'),'no');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('Recovery UI checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
