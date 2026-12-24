const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try {
  const page=await browser.newPage({viewport:{width:375,height:740}});
  const data=fs.readFileSync(process.argv[2]);
  const board=data.toString('ascii',8,32).split('\0')[0];
  const state={board,room:200000,version:''};
  let broken=true,github=null,presets={size:0,compact:0,free:0},installs=[],order=[],restarting=0,firmware=null,raw=null;
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.hostname==='raw.githubusercontent.com')return raw(url,route);
   if(url.pathname==='/gd')return route.fulfill({contentType:'text/html',body:fs.readFileSync(__dirname+'/../web/recovery.htm')});
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<title>GlowDeck controls</title>'});
   if(url.pathname==='/gd/status' && restarting>0){restarting--;return route.abort()}
   if(url.pathname==='/gd/status' && !broken)return route.fulfill({json:state});
   if(url.pathname==='/update'){
    // WLED's own firmware upload: multipart with the file in the "update" field.
    order.push('/update');
    assert.equal(request.method(),'POST');
    assert.match(request.headers()['content-type'],/multipart\/form-data/);
    assert(request.postDataBuffer().includes(Buffer.from('name="update"; filename="'+board+'.ota.bin"')));
    return firmware(route);
   }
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
   order.push('/gd/install');
   assert.deepEqual(request.postDataBuffer(),data);
   state.version='2.5.0';
   return route.fulfill({body:'Done'});
  });
  await page.goto('http://controller.local/gd');
  // A successful update opens the controls; come back to the update page.
  const opened=async()=>{
   await page.waitForURL('http://controller.local/?sliders',{timeout:20000});
   await page.goto('http://controller.local/gd');
  };
  await page.getByText(/Invalid controller status/).waitFor();
  assert(await page.isDisabled('#file'));
  broken=false;
  await page.reload();
  await page.getByText(/No valid UI/).waitFor();
  // No type filter: phone pickers grey out .gdu files, which they don't recognize.
  assert.equal(await page.getAttribute('#file','accept'),null);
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
   await page.waitForFunction(()=>document.getElementById('fb').textContent); // the file is read first
   assert.match(await page.textContent('#fb'),/matches this controller/);
   assert.equal(await page.textContent('#fn'),'ui.gdu');
   await page.click('#install');
   await page.getByText('Done Opening GlowDeck').waitFor();
   await opened();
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
  await page.getByText(/space kept for saving presets/).waitFor();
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
  await opened();
  assert.deepEqual(installs.slice(-1),['?tight=1']);
  state.tight=data.length-1;
  await page.reload();
  await select(data);
  await page.getByText(/Insufficient storage/).waitFor();
  assert(await page.isDisabled('#install'));
  Object.assign(state,{room:200000,keep:200000,tight:200000});
  // Firmware from a file: USB images, other boards and locked OTA are refused before uploading.
  const fw=Buffer.alloc(4096,1);
  fw[0]=0xE9;
  const bin=name=>({name,mimeType:'application/octet-stream',buffer:fw});
  const pick=files=>page.setInputFiles('#file',files);
  Object.assign(state,{ota:true,fw:'2.10.0'});
  await page.reload();
  for(const suffix of ['_v2.11.0','_v2.11.0-beta.1']){
   await pick([bin(board+suffix+'.ota.bin')]);
   await page.getByText('✓ '+board+' matches this controller',{exact:true}).waitFor();
   assert(await page.isEnabled('#install'));
   await pick([bin('gd_other_8m'+suffix+'.ota.bin')]);
   await page.getByText(/This firmware is for another board/).waitFor();
   assert(await page.isDisabled('#install'));
   await pick([bin(board+suffix+'.factory.bin')]);
   await page.getByText(/This is a USB image/).waitFor();
   assert(await page.isDisabled('#install'));
  }
  await pick([bin(board+'.factory.bin')]);
  await page.getByText(/This is a USB image/).waitFor();
  assert(await page.isDisabled('#install'));
  await pick([bin('gd_other_8m.ota.bin')]);
  await page.getByText(/This firmware is for another board/).waitFor();
  assert(await page.isDisabled('#install'));
  await pick([{name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('hello')}]);
  await page.getByText('Not a GlowDeck package or firmware file.').waitFor();
  await pick([bin(board+'.ota.bin'),bin('second.bin')]);
  await page.getByText(/at most one firmware file/).waitFor();
  state.ota=false;
  await page.reload();
  await pick([bin(board+'.ota.bin')]);
  await page.getByText(/Firmware updates are locked/).waitFor();
  assert(await page.isDisabled('#install'));
  state.ota=true;
  // Both files: the firmware goes to WLED's /update first, then after the restart the interface.
  firmware=route=>{restarting=2;state.fw='2.11.0';return route.fulfill({contentType:'text/html',body:'<html><body><h2>Update successful!</h2><p>Rebooting...</p></body></html>'})};
  await page.reload();
  await pick([bin(board+'.ota.bin'),{name:'ui.gdu',mimeType:'application/octet-stream',buffer:data}]);
  await page.getByText(/The firmware installs first and the controller restarts/).waitFor();
  assert(await page.isVisible('#fwsum') && await page.isVisible('#sum'));
  assert.match(await page.textContent('#wb'),/matches this controller/);
  await page.click('#install');
  await page.getByText('Firmware 2.11.0 is running. Done').waitFor({timeout:30000});
  assert.deepEqual(order.slice(-2),['/update','/gd/install']);
  await opened();
  // A refused firmware shows WLED's message and the interface is not sent.
  firmware=route=>route.fulfill({status:500,contentType:'text/html',body:'<html><body><h2>Update failed!</h2><p>This firmware file is missing compatibility metadata.</p></body></html>'});
  const sent=order.length;
  await pick([bin(board+'.ota.bin'),{name:'ui.gdu',mimeType:'application/octet-stream',buffer:data}]);
  await page.click('#install');
  await page.getByText('Update failed! This firmware file is missing compatibility metadata.').waitFor();
  assert.deepEqual(order.slice(sent),['/update']);
  await page.waitForTimeout(2000);
  assert.equal(new URL(page.url()).pathname,'/gd','a failed install stays on the page');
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
  let hang=0,down=0;
  await page.unroute('**/gd/status').catch(()=>{});
  await page.route('**/gd/status',route=>{
   if(hang){hang--;return}  // never answered, as a controller busy with a download can do
   if(down){down--;return route.abort()}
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
  await page.getByText(/Updated to 2\.11\.0\. Opening GlowDeck/).waitFor({timeout:20000});
  assert.deepEqual(calls.slice(-1),['/gd/fetch?fw=1']);
  await opened();
  // The controller stops answering during the firmware download and comes back on the old
  // firmware: the page says it is busy (not restarting), then shows the controller's reason.
  Object.assign(status,{fw:'2.10.0',version:'2.10.0',gh:{phase:0,done:0,total:0,tag:'v2.11.0',size:0,ok:true,msg:'Checked GitHub'}});
  await page.click('#chk');
  const usual=github;
  github=(url,route)=>{
   calls.push(url.pathname+url.search);
   if(url.pathname==='/gd/check')Object.assign(state.gh,{tag:'v2.11.0',ok:true,msg:'Checked GitHub'});
   else {Object.assign(state.gh,{phase:2,done:5,total:100});down=4;}
   return route.fulfill({status:202,body:'Started'});
  };
  await page.click('#all');
  await page.getByText(/busy with the update and not answering yet/).waitFor({timeout:20000});
  assert(!/restart/.test(await page.textContent('#ghmsg')));
  Object.assign(status.gh,{phase:0,ok:false,msg:'The controller crashed during the firmware download, so nothing was installed. Try again.'});
  await page.getByText(/crashed during the firmware download/).waitFor({timeout:20000});
  assert.equal(await page.getAttribute('#ghmsg','class'),'no');
  // A failed update offers this release's files for a manual install.
  assert(await page.isVisible('#dl'));
  assert.equal(await page.getAttribute('#dfw','href'),'https://github.com/owner/repo/releases/download/v2.11.0/'+board+'_v2.11.0.ota.bin');
  assert.equal(await page.getAttribute('#dui','href'),'https://github.com/owner/repo/releases/download/v2.11.0/'+board+'_v2.11.0.gdu');
  assert.match(await page.textContent('#dlt'),/Install from files/);
  assert(await page.isVisible('#all'));
  github=usual;
  Object.assign(status,{fw:'2.11.0',version:'2.11.0'});
  // Firmware current, interface behind: offer the interface alone and show progress.
  Object.assign(status,{version:'2.10.0'});
  await page.click('#chk');
  await page.click('#ui');
  assert.deepEqual(calls.slice(-1),['/gd/fetch']);
  await page.getByText(/Downloading interface… 10%/).waitFor();
  assert(await page.isVisible('#bar') && await page.isDisabled('#file'));
  // One status request is never answered: the page times out, keeps the progress and asks again.
  hang=1;
  await page.waitForTimeout(1500);
  Object.assign(status,{version:'2.11.0',gh:{...status.gh,phase:0,ok:true,msg:'Interface installed'}});
  assert.match(await page.textContent('#ghmsg'),/Downloading interface… 10%/);
  await page.getByText('Interface 2.11.0 installed. Opening GlowDeck').waitFor({timeout:20000});
  assert(!await page.isVisible('#dl'));
  await opened();
  await page.getByText('Up to date.').waitFor({timeout:20000});
  // Short of memory: the controller says it restarts, continues the download on its own after the
  // restart, and the page still opens GlowDeck at the end.
  Object.assign(status,{version:'2.10.0'});
  await page.click('#chk');
  await page.click('#ui');
  await page.getByText(/Downloading interface… 10%/).waitFor();
  Object.assign(status.gh,{phase:4,done:0,total:0,msg:'Memory is too fragmented to download. Restarting to free it; the download then continues on its own…'});
  await page.getByText(/Restarting to free it/).waitFor({timeout:20000});
  down=2;
  Object.assign(status.gh,{phase:3,done:40,total:100,msg:'Restarted to free memory. Continuing the download…'});
  await page.getByText(/Downloading interface… 40%/).waitFor({timeout:20000});
  Object.assign(status,{version:'2.11.0',gh:{...status.gh,phase:0,ok:true,msg:'Interface installed'}});
  await page.getByText('Interface 2.11.0 installed. Opening GlowDeck').waitFor({timeout:20000});
  await opened();
  await page.getByText('Up to date.').waitFor({timeout:20000});
  // A release interface that only fits within the presets margin asks first; one that cannot fit
  // at all hides the buttons.
  Object.assign(status,{version:'2.10.0',room:1000,tight:200000,gh:{...status.gh,size:100000,msg:'Checked GitHub'}});
  await page.click('#chk');
  await page.getByText(/space kept for saving presets/).waitFor();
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
  assert(await page.isVisible('#dl'));
  // Firmware larger than the update slot: only a USB install helps, so offer the USB image.
  Object.assign(status.gh,{ok:false,usb:true,msg:"The firmware (1795 KiB) is larger than this controller's update slot (1536 KiB)."});
  await page.reload();
  await page.getByText(/larger than this controller's update slot/).waitFor();
  assert.equal(await page.getAttribute('#dfw','href'),'https://github.com/owner/repo/releases/download/v2.11.0/'+board+'_v2.11.0.factory.bin');
  assert.match(await page.textContent('#dlt'),/one-time USB install/);
  // A failed check has no release tag: link the latest release.
  Object.assign(status.gh,{tag:'',usb:false,msg:'Could not connect to GitHub'});
  github=(url,route)=>route.fulfill({status:202,body:'Started'});
  await page.reload();
  await page.getByText('Could not connect to GitHub').waitFor();
  assert.equal(await page.getAttribute('#dfw','href'),'https://github.com/owner/repo/releases/latest');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Original ESP32 without PSRAM (gh.web): this page downloads the release files from the
  // update-files branch, checks them and installs them through the same uploads as files.
  const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
  const rawCalls=[];
  let offline=true,badGdu=false,versioned=true;
  raw=(url,route)=>{
   rawCalls.push(url.pathname);
   if(offline)return route.abort();
   const cors={'access-control-allow-origin':'*'},at='/owner/repo/update-files/';
   const profile=versioned?board+'_v2.11.0':board;
   const files={
    'latest.json':JSON.stringify({tag:'v2.11.0',versioned,gdu:{[board]:data.length,gd_other_8m:5}}),
    'v2.11.0/SHA256SUMS.txt':hash(fw)+'  '+profile+'.ota.bin\n'+hash(data)+'  '+profile+'.gdu\n'+hash(fw)+'  '+profile+'.factory.bin\n',
    ['v2.11.0/'+profile+'.ota.bin']:fw,
    ['v2.11.0/'+profile+'.gdu']:badGdu?Buffer.concat([data.subarray(0,-1),Buffer.from([data[data.length-1]^1])]):data,
   };
   const body=url.pathname.startsWith(at)&&files[url.pathname.slice(at.length)];
   return route.fulfill(body?{headers:cors,body}:{status:404,headers:cors,body:'404: Not Found'});
  };
  github=null;
  Object.assign(status,{fw:'2.10.0',version:'2.10.0',ota:true,room:200000,tight:200000,gh:{web:true,phase:0,done:0,total:0,tag:'',size:0,ok:false,usb:false,msg:''}});
  await page.reload();
  // The phone has no internet (e.g. on the GlowDeck access point): say so and offer the files.
  await page.getByText(/This phone or computer could not reach GitHub/).waitFor();
  assert(await page.isVisible('#dl'));
  assert.equal(rawCalls.length,1);
  assert.match(rawCalls[0],/^\/owner\/repo\/update-files\/latest\.json$/);
  offline=false;
  await page.click('#chk');
  await page.getByText(/Version 2\.11\.0 is available\. This page downloads both files/).waitFor();
  assert.match(await page.textContent('#ghv'),/Latest release v2\.11\.0/);
  // A damaged download is refused before anything is sent to the controller.
  const sentBefore=order.length;
  badGdu=true;
  await page.click('#all');
  await page.getByText('Interface checksum mismatch. Try again.').waitFor({timeout:20000});
  assert.equal(order.length,sentBefore);
  assert.equal(await page.getAttribute('#ghmsg','class'),'no');
  badGdu=false;
  // Both files: firmware first, then after the restart the interface, then the controls open.
  firmware=route=>{restarting=2;state.fw='2.11.0';return route.fulfill({contentType:'text/html',body:'<html><body><h2>Update successful!</h2><p>Rebooting...</p></body></html>'})};
  await page.click('#all');
  await page.getByText(/Updated to 2\.11\.0\. Opening GlowDeck/).waitFor({timeout:30000});
  assert.deepEqual(order.slice(sentBefore),['/update','/gd/install']);
  assert.deepEqual(installs.slice(-1),['']);
  await opened();
  assert(rawCalls.includes('/owner/repo/update-files/v2.11.0/'+board+'_v2.11.0.ota.bin'));
  // Interface only from a legacy mirror.
  versioned=false;
  Object.assign(status,{fw:'2.11.0',version:'2.10.0'});
  await page.reload();
  await page.getByText('Install interface 2.11.0').waitFor();
  await page.click('#ui');
  await page.getByText(/Interface 2\.5\.0 installed\. Opening GlowDeck/).waitFor({timeout:20000});
  assert.deepEqual(order.slice(-1),['/gd/install']);
  await opened();
  assert(!rawCalls.some(p=>p.includes('factory')));
  console.log('Recovery UI checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
