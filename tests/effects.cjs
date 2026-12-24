// Effects tab: family rows, category chips, search and the badges that show what an effect uses.
// Quick presets show the palette when the saved effect draws from one.
// Usage: node tests/effects.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium,webkit,devices}=require('playwright');
const {assertSceneFits}=require('./scene-layout.cjs');
const assert=require('node:assert/strict');
const {makeDevice,attach}=require('./segments.cjs');
function device(){
 const dev=makeDevice(45);
 // WLED effect metadata: sliders;colors;palette;flags;defaults
 // Represent the pinned ID space; older firmware without these names never shows the category.
 while(dev.fx.length<223)dev.fx.push('RSVD');
 const architectural=['Accent','Color Bands','Comet Trails','Gable Burst','Aurora Drift'];
 architectural.forEach(n=>dev.fx.push('Architectural '+n));
 const layered=['Ribbon','Skyline','Aurora','Celebration'];
 layered.forEach(n=>dev.fx.push('Layered '+n));
 dev.fx.push('Layered Custom Scene');
 const roofline=['Eave Wash','Peak Sweep','Prism Chase','Starfall'];
 roofline.forEach(n=>dev.fx.push('Architectural '+n));
 dev.fx[221]='Legacy alias: Noise 2 to Noise 1';
 dev.info.fxcount=dev.fx.length;
 dev.fxdata=dev.fx.map(()=>'');
 roofline.forEach((n,i)=>dev.fxdata[233+i]='Main motion,Pattern width,Color cycle,Brightness pulse,Overlay motion,Hide overlay,Hide detail,Reverse overlay;Main,Background,Accent;!;1');
 layered.forEach((n,i)=>dev.fxdata[228+i]='Main motion,Pattern width,Color cycle,Brightness pulse,Overlay motion,Hide overlay,Hide detail,Reverse overlay;Main,Background,Accent;!;1');
 dev.fxdata[232]=',,,,Scene slot;;;1;c3=0';
 architectural.forEach((n,i)=>dev.fxdata[223+i]='Motion speed,Pattern width,Spacing,Background level,Color drift;Main,Background,Accent;!;1');
 Object.assign(dev.fxdata,{1:'!,Duty cycle;!,!;!;01',9:'!,Size;;!',64:'!,# of balls;!,!;!;1v',66:'Cooling,Spark rate;;!;1;pal=35',68:'!,Bin;!,!;!;1f'});
 dev.state.AudioReactive={on:false};
 dev.presets={0:{},
  1:{n:'Warm',seg:[{col:[[255,170,90]],fx:0,pal:0}]},
  2:{n:'Party',seg:[{col:[[255,0,0]],fx:9,pal:3}]},
  3:{n:'Alert',seg:[{col:[[255,0,0]],fx:1,pal:0}]},
  4:{n:'Rainbow',seg:[{col:[[0,0,255]],fx:9,pal:0}]},
  5:{n:'Duo',seg:[{col:[[0,0,255],[255,255,0]],fx:1,pal:2}]}};
 return dev;
}
const PALX={m:0,p:{0:[[0,85,0,171],[128,229,0,27],[255,85,0,171]],1:['r','r'],2:['c1','c2'],3:[[0,0,255,0],[255,0,0,255]]}};
(async()=>{
 const browser=await (process.env.GD_BROWSER==='webkit'?webkit:chromium).launch({executablePath:process.env.CHROMIUM||undefined});
 try{
  for(const [name,opts] of [['phone',{...devices['iPhone 13'],deviceScaleFactor:1}],['desktop',{viewport:{width:1280,height:860}}]]){
   const ctx=await browser.newContext(opts),page=await ctx.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const dev=device();
   await attach(page,dev);
   const scenes={version:2,timelineMax:8,id:0,result:'idle',slots:Array(8).fill('00'.repeat(129))};
   let sceneLocked=false,sceneWrites=0,liveWrites=0;
   await page.route('**/gd-scenes',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(scenes)}));
   await page.route('**/json/state',r=>{
    if(r.request().method()!=='POST')return r.fallback();
    const c=r.request().postDataJSON().gdScene;if(!c)return r.fallback();
    scenes.id=c.id;
    if(c.slot===8){
     scenes.result=scenes.liveSlot===8?'saved':'invalid';
     if(scenes.result==='saved'){scenes.live=c.data;liveWrites++}
    }else{
     scenes.result=sceneLocked?'locked':'saved';
     if(!sceneLocked){scenes.slots[c.slot]=c.data;sceneWrites++}
    }
    return r.fulfill({contentType:'application/json',body:'{"success":true}'});
   });
   await page.route('**/json/palx*',r=>r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(PALX)}));
   await page.goto('http://wled.local/');
   await page.waitForTimeout(2500);

   if(process.env.GD_LAYOUT_ONLY){
    await page.evaluate(()=>openTab(1));
    // The holiday library is immediately available; native presets do not
    // use scene slots or modify segment layout/brightness.
    await page.locator('#gdHolidayLaunch').click();
    await page.waitForFunction(()=>document.querySelectorAll('.gdHolidayCard').length===18);
    for(const width of name==='phone'?[320,375,390,440]:[1280]){
     const previous=page.viewportSize();await page.setViewportSize({width,height:previous.height});
     await page.waitForTimeout(300);
     const fit=await page.locator('#gdHolidayDialog').evaluate(d=>{
      const r=d.getBoundingClientRect();
      return d.scrollWidth<=d.clientWidth+1&&r.left>=-.5&&r.right<=innerWidth+.5&&[...d.querySelectorAll('article,canvas,select,button')].every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1});
     });
     assert(fit,name+' holiday cards fit '+width);await page.setViewportSize(previous);
    }
    await page.locator('#gdHolidayFilter').selectOption('0');
    assert.equal(await page.locator('.gdHolidayCard').count(),2);
    const geometry=JSON.stringify(dev.state.seg.map(g=>[g.start,g.stop,g.bri]));
    await page.locator('#gdHolidayList [data-kind="native"]').click();
    await page.waitForTimeout(400);
    assert.equal(dev.state.seg[0].fx,233);assert.equal(dev.state.seg[0].pal,0);
    assert.deepEqual(dev.state.seg[0].col[0],[22,186,85]);
    assert.equal(JSON.stringify(dev.state.seg.map(g=>[g.start,g.stop,g.bri])),geometry);
    assert(scenes.slots.every(s=>s==='00'.repeat(129)));
    // A template opens in the first vacant slot and stays unsaved.
    const occupied=await page.evaluate(()=>gdSceneEncode(gdSceneStarter()));
    scenes.slots[0]=occupied;
    await page.locator('#gdHolidayLaunch').click();
    await page.locator('#gdHolidayFilter').selectOption('0');
    await page.locator('#gdHolidayList [data-kind="timeline"]').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
    assert.equal(await page.inputValue('#gdSceneSlot'),'1');
    assert.equal(await page.inputValue('#gdSceneName'),'Candy Cane Parade');
    assert.equal(await page.locator('.gdTimelineMarker').count(),7);
    assert.equal(scenes.slots[0],occupied);assert.equal(scenes.slots[1],'00'.repeat(129));
    assert(await page.locator('#gdScenePlay').isDisabled());
    assert.equal(await page.locator('#gdSceneTemplate optgroup[data-holiday] option').count(),9);
    page.once('dialog',dlg=>dlg.accept());await page.locator('#gdSceneClose').click();
    scenes.slots[0]='00'.repeat(129);
    await page.locator('#gdSceneLaunch').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
    await page.locator('#gdSceneAdd').click();
    assert.equal(await page.locator('.gdSceneLayer').count(),4);
    await assertSceneFits(page,name);
    // Enable a timeline, create keys using the playhead, edit rate and
    // direction, exercise lane targeting, then save/reopen on the mock.
    await page.locator('#gdTimelineToggle').click();
    await page.locator('#gdTimelineMode').selectOption('1');
    await page.locator('#gdTimelineDuration').fill('12');
    await page.locator('#gdTimelineDuration').evaluate(e=>e.dispatchEvent(new Event('change',{bubbles:true})));
    await page.locator('#gdTimelineScrub').evaluate(e=>{e.value=40;e.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.locator('#gdTimelineAdd').click();
    assert.equal(await page.locator('.gdTimelineMarker').count(),1);
    assert.equal(await page.inputValue('#gdTimelineKeyTime'),'4');
    await page.locator('#gdTimelineEdit [data-tk="direction"]').selectOption('3');
    await page.locator('#gdTimelineEdit [data-tk="opacity"]').evaluate(e=>{e.value=80;e.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.locator('#gdTimelineLayer').selectOption('1');
    await page.locator('#gdTimelineAdd').click();
    assert.equal(await page.locator('.gdTimelineMarker').count(),2);
    const keys=await page.evaluate(()=>gdSceneDraft.timeline.keys.map(k=>[k.tick,k.layer,k.direction,k.opacity]));
    assert.deepEqual(keys[0],[40,0,3,80]);
    assert.equal(keys[1][1],1);
    // Moving layers remaps their keys; removing layers removes orphan keys.
    await page.locator('.gdSceneLayer[data-layer="0"] [data-op="down"]').click();
    assert.equal(await page.evaluate(()=>gdSceneDraft.timeline.keys.find(k=>k.direction===3&&k.opacity===80).layer),1);
    await page.locator('.gdSceneLayer[data-layer="1"] [data-op="up"]').click();
    assert.equal(await page.evaluate(()=>gdSceneDraft.timeline.keys.find(k=>k.direction===3&&k.opacity===80).layer),0);
    await page.locator('#gdTimelineLayer').selectOption('3');
    await page.locator('#gdTimelineScrub').evaluate(e=>{e.value=60;e.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.locator('#gdTimelineAdd').click();
    await page.locator('.gdSceneLayer[data-layer="3"] [data-op="remove"]').click();
    assert.equal(await page.evaluate(()=>gdSceneDraft.timeline.keys.length),2);
    await page.locator('#gdSceneAdd').click();
    // Keep the max number of keys and selected advanced editor populated
    // during every phone/desktop width measurement.
    await page.evaluate(()=>{
     gdTimelineLayer=0;
     for(let tick of [10,20,30,50,60,70]){gdTimelineSeek(tick);document.getElementById('gdTimelineAdd').click()}
    });
    assert.equal(await page.locator('.gdTimelineMarker').count(),8);
    assert(await page.locator('#gdTimelineAdd').isDisabled());
    await assertSceneFits(page,name);
    await page.locator('#gdTimelinePlay').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#gdTimelinePlay').textContent(),'Pause');
    await page.locator('#gdTimelinePlay').click();
    const saved=await page.evaluate(()=>gdSceneEncode(gdSceneDraft));
    assert.equal(saved.length,554);
    assert.equal(scenes.slots[0],'00'.repeat(129));
    await page.locator('#gdSceneSave').click();
    await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Scene saved.'));
    assert.equal(scenes.slots[0],saved);
    await page.locator('#gdScenePlay').click();
    await page.waitForTimeout(500);
    assert.equal(dev.state.seg[0].fx,232);
    await page.locator('#gdSceneLaunch').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
    assert.equal(await page.evaluate(()=>gdSceneEncode(gdSceneDraft)),saved);
    assert.equal(await page.locator('.gdTimelineMarker').count(),8);
    page.once('dialog',dlg=>dlg.accept());
    await page.locator('#gdSceneDelete').click();
    await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Slot cleared.'));
    assert.equal(scenes.slots[0],'00'.repeat(129));
    await page.locator('#gdSceneClose').click();
    // Live-capable firmware: one-tap holiday playback, real state changes,
    // color-only edit preserves timeline timing and existing saved slots.
    scenes.liveSlot=8;scenes.live='00'.repeat(129);scenes.slots[0]=occupied;
    const savedBank=JSON.stringify(scenes.slots),writesBefore=sceneWrites;
    await page.locator('#gdHolidayLaunch').click();
    await page.waitForFunction(()=>document.querySelector('#gdHolidayList [data-kind="timeline"]')?.textContent==='Play on lights');
    await page.locator('#gdHolidayFilter').selectOption('0');
    await page.locator('#gdHolidayList [data-kind="timeline"]').click();
    await page.waitForFunction(()=>!document.getElementById('gdHolidayDialog').open);
    assert.equal(dev.state.seg[0].fx,232);assert.equal(dev.state.seg[0].c3,8);
    assert.equal(JSON.stringify(scenes.slots),savedBank);
    assert.equal(sceneWrites,writesBefore);assert(liveWrites>0);
    const firstLive=scenes.live;
    await page.locator('#gdThemeLaunchEffects').click();
    await page.locator('#gdThemeList [data-theme="1"]').click();
    await page.waitForFunction(()=>!document.getElementById('gdThemeDialog').open);
    assert.notEqual(scenes.live,firstLive);assert.equal(dev.state.seg[0].fx,232);
    assert.equal(await page.locator('#gdThemeNameEffects').textContent(),'Halloween');
    const liveBefore=await page.evaluate(()=>gdSceneDecode(gdSceneEncode(gdLiveScene)));
    await page.locator('#gdSceneLaunch').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
    assert.equal(await page.inputValue('#gdSceneName'),'Candy Cane Parade');
    await page.locator('#gdSceneRandomColors').click();
    await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Playing on lights'));
    const liveAfter=await page.evaluate(()=>gdSceneDecode(gdSceneEncode(gdLiveScene)));
    assert.deepEqual(liveAfter.layers,liveBefore.layers);
    assert.deepEqual(liveAfter.timeline.keys.map(({from,to,...k})=>k),liveBefore.timeline.keys.map(({from,to,...k})=>k));
    assert.notDeepEqual(liveAfter.from,liveBefore.from);
    assert.equal(sceneWrites,writesBefore);assert.equal(JSON.stringify(scenes.slots),savedBank);
    await page.locator('#gdSceneMotion').evaluate(e=>{e.value=50;e.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Playing on lights'));
    assert.equal(await page.evaluate(()=>gdLiveScene.layers[0][6]),Math.round(liveAfter.layers[0][6]/2));
    await assertSceneFits(page,name);
    await page.locator('#gdSceneClose').click();
    assert.equal(dev.state.seg[0].c3,8);
    // Save-as-preset promotes the temporary scene into the first free slot.
    await page.evaluate(()=>gdSaveLiveForPreset());
    assert.equal(dev.state.seg[0].c3,1);
    assert.equal(sceneWrites,writesBefore+1);assert.equal(scenes.slots[0],occupied);
    assert.equal(scenes.slots[1],scenes.live);
    // Apply a theme to a native animation, then change effect without losing its color roles.
    await page.evaluate(async()=>{await gdApplyState([{id:0,fx:233,fxdef:false}]);await gdApplyTheme(0)});
    assert.equal(dev.state.seg[0].pal,0);
    const themeCols=JSON.stringify(dev.state.seg[0].col);
    await page.evaluate(()=>setFX(234));await page.waitForTimeout(500);
    assert.equal(dev.state.seg[0].fx,234);assert.equal(JSON.stringify(dev.state.seg[0].col),themeCols);
    assert.equal(dev.state.seg[0].pal,0);
    assert.equal(JSON.stringify(dev.state.seg.map(g=>[g.start,g.stop,g.bri])),geometry);
    // Firmware that keeps the scene in the preset: no slot is used, even when all are full.
    {
     const slots=scenes.slots.slice();scenes.presetScenes=true;scenes.slots=scenes.slots.map((_,i)=>occupied.slice(0,2)+occupied.slice(2));const writes=sceneWrites;
     await page.evaluate(()=>gdApplyState([{id:0,fx:232,c3:8,fxdef:false}]));
     await page.evaluate(()=>gdSaveLiveForPreset());
     assert.equal(dev.state.seg[0].c3,8);assert.equal(sceneWrites,writes);
     const single=await page.evaluate(()=>{const p=gdSceneToPortable(gdHolidayScene(GD_HOLIDAY_CATALOG[1]).scene);p.name='Jingle Bells';return JSON.stringify(p)});
     const full=await page.evaluate(s=>gdSceneEncode(gdSceneImportText(s)),single);
     // What a phone makes of an AI answer.
     const phone='Here is your scene:\n\u201cEnjoy\u201d\n'+single.replace(/"/g,(_,i)=>i%2?'\u201c':'\u201d').replace('Jingle Bells','Jingle\n Bells').replace(/}$/,',}')+'\nHave fun!';
     assert.equal(await page.evaluate(s=>gdSceneEncode(gdSceneImportText(s)),phone),full);
     assert.equal(await page.evaluate(s=>gdSceneEncode(gdSceneImportText(JSON.stringify(JSON.parse(s),null,2))),single),full);
     await page.locator('#gdSceneImportLaunch').click();await page.locator('#gdImportText').fill(single);
     await page.waitForFunction(()=>!document.getElementById('gdImportPreset').disabled);
     if(process.env.GD_SHOTS)await page.locator('#gdSceneImportDialog').screenshot({path:process.env.GD_SHOTS+'/import-'+name+'.png'});
     await page.locator('#gdImportSave').click();await page.waitForFunction(()=>document.getElementById('gdImportStatus').textContent.includes('Save as preset'));
     const posts=[];page.on('request',q=>{if(q.method()==='POST'&&q.url().endsWith('/json/state'))posts.push(q.postDataJSON())});
     await page.locator('#gdImportPreset').click();await page.waitForFunction(()=>!document.getElementById('gdSceneImportDialog').open);
     const saved=posts.find(q=>q.psave);assert.deepEqual(saved,{psave:saved.psave,n:'Jingle Bells',ib:true,sb:true});assert(saved.psave>5);
     assert.equal(scenes.live,full);assert.equal(sceneWrites,writes);
     await page.waitForTimeout(900);scenes.slots=slots;delete scenes.presetScenes;await page.evaluate(()=>gdSceneFetch());
     await page.evaluate(()=>gdApplyState([{id:0,fx:234,fxdef:false}]));
    }
    // Portable files: preview, live play, safe persistent save, and editor import.
    const portable=await page.evaluate(()=>{const p=gdSceneToPortable(gdHolidayScene(GD_HOLIDAY_CATALOG[0]).scene);p.name='AI Import Test';return p});
    const importJSON=JSON.stringify(portable);
    const importData=await page.evaluate(s=>gdSceneEncode(gdSceneImportText(s)),importJSON);
    const bankBeforeImport=JSON.stringify(scenes.slots),writesBeforeImport=sceneWrites,liveBeforeImport=liveWrites;
    await page.locator('#gdSceneImportLaunch').click();
    await page.locator('#gdImportFile').setInputFiles({name:'AI-Scene.json',mimeType:'application/json',buffer:Buffer.from(importJSON)});
    await page.waitForFunction(()=>!document.getElementById('gdImportPlay').disabled);
    assert.equal(await page.locator('#gdImportName').textContent(),'AI Import Test');
    assert.equal(JSON.stringify(scenes.slots),bankBeforeImport);assert.equal(liveWrites,liveBeforeImport);
    for(const width of name==='phone'?[320,375,390,440]:[1280]){
     const previous=page.viewportSize();await page.setViewportSize({width,height:previous.height});
     const fit=await page.locator('#gdSceneImportDialog').evaluate(d=>{
      const r=d.getBoundingClientRect();
      return d.scrollWidth<=d.clientWidth+1&&r.left>=-.5&&r.right<=innerWidth+.5&&[...d.querySelectorAll('input,textarea,canvas,button')].filter(e=>e.getBoundingClientRect().width>0).every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1});
     });
     assert(fit,name+' import fits '+width);await page.setViewportSize(previous);
    }
    await page.locator('#gdImportPlay').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneImportDialog').open);
    assert.equal(scenes.live,importData);assert.equal(dev.state.seg[0].fx,232);assert.equal(dev.state.seg[0].c3,8);
    assert.equal(JSON.stringify(scenes.slots),bankBeforeImport);assert.equal(sceneWrites,writesBeforeImport);
    const legacy=JSON.stringify({gdScene:{id:123,slot:0,expected:0,data:importData},seg:{start:999,fx:0},on:false});
    await page.locator('#gdSceneImportLaunch').click();
    await page.locator('#gdImportText').fill(legacy);
    await page.waitForFunction(()=>!document.getElementById('gdImportSave').disabled);
    await page.locator('#gdImportSave').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneImportDialog').open);
    assert.equal(scenes.slots[0],occupied);assert.equal(scenes.slots[2],importData);assert.equal(sceneWrites,writesBeforeImport+1);
    assert.equal(dev.state.seg[0].fx,232);assert.equal(dev.state.seg[0].c3,2);
    assert.equal(JSON.stringify(dev.state.seg.map(g=>[g.start,g.stop,g.bri])),geometry);
    // Identical imports reuse a slot; malformed inputs cannot write anything.
    await page.locator('#gdSceneImportLaunch').click();
    await page.locator('#gdImportText').fill('{invalid');
    await page.waitForFunction(()=>document.getElementById('gdImportStatus').textContent.includes('JSON')&&document.getElementById('gdImportPreview').hidden);
    assert(await page.locator('#gdImportSave').isDisabled());
    await page.locator('#gdImportText').fill(importJSON);
    await page.waitForFunction(()=>!document.getElementById('gdImportSave').disabled);
    await page.locator('#gdImportSave').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneImportDialog').open);
    assert.equal(sceneWrites,writesBeforeImport+1);
    await page.locator('#gdSceneImportLaunch').click();
    await page.locator('#gdImportText').fill(importJSON);
    await page.waitForFunction(()=>!document.getElementById('gdImportEdit').disabled);
    await page.locator('#gdImportEdit').click();
    await page.waitForFunction(()=>document.getElementById('gdSceneDialog').open&&!document.getElementById('gdSceneForm').disabled);
    assert.equal(await page.inputValue('#gdSceneName'),'AI Import Test');
    assert.equal(await page.evaluate(()=>gdSceneEncode(gdSceneDraft)),importData);
    assert(!(await page.locator('#gdSceneLiveToggle').isChecked()));
    assert.equal(sceneWrites,writesBeforeImport+1);
    const downloadPromise=page.waitForEvent('download');
    await page.locator('#gdSceneExport').click();
    const download=await downloadPromise;
    assert.equal(download.suggestedFilename(),'AI-Import-Test.json');
    const exported=require('node:fs').readFileSync(await download.path(),'utf8');
    assert.equal(await page.evaluate(s=>gdSceneEncode(gdSceneImportText(s)),exported),importData);
    page.once('dialog',dlg=>dlg.accept());await page.locator('#gdSceneClose').click();
    // Legacy firmware still uses the saved-scene-only path.
    delete scenes.liveSlot;delete scenes.live;
    scenes.version=1;delete scenes.timelineMax;
    await page.locator('#gdSceneLaunch').click();
    await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
    assert(!(await page.locator('#gdTimeline').isVisible()),'new UI works with legacy firmware');
    await page.locator('#gdSceneClose').click();
    await page.locator('#gdHolidayLaunch').click();
    assert.equal(await page.locator('.gdHolidayCard').count(),9);
    assert.equal(await page.locator('#gdHolidayList [data-kind="timeline"]').count(),0);
    await page.locator('#gdHolidayClose').click();
    assert.deepEqual(errors,[]);
    await ctx.close();
    continue;
   }
   // Quick presets: palette pill when the effect draws a palette, otherwise the main color.
   const swatch=id=>page.$eval(`#gdQP [data-p="${id}"] .presetDot`,e=>({pal:e.classList.contains('presetPal'),bg:e.style.background}));
   let s=await swatch(1);
   assert(!s.pal&&s.bg.includes('rgb(255, 170, 90)'),name+': Solid shows its color');
   s=await swatch(2);
   assert(s.pal&&s.bg.includes('linear-gradient')&&s.bg.includes('rgb(0, 255, 0)'),name+': a palette effect shows its palette');
   s=await swatch(3);
   assert(!s.pal&&s.bg.includes('rgb(255, 0, 0)'),name+': Default palette with color slots shows the color');
   s=await swatch(4);
   assert(s.pal&&s.bg.includes('rgb(85, 0, 171)'),name+': Default palette on a palette-only effect shows the palette');
   s=await swatch(5);
   assert(s.pal&&s.bg.includes('rgb(0, 0, 255)')&&s.bg.includes('rgb(255, 255, 0)'),name+': color palettes use the preset colors');
   // The Presets list bar follows the same rule.
   assert.match(await page.$eval('#pcont .gdPsBar',e=>e.style.background),/gradient/);

   await page.evaluate(()=>openTab(1));
   await page.waitForTimeout(600);
   // Browse: a row per family, every effect exactly once.
   const secs=await page.$$eval('#gdGrid .gdSec',a=>a.map(s=>({id:s.dataset.sec,n:s.querySelectorAll('.gdTile').length,count:+s.querySelector('small').textContent})));
   assert(secs.length>=5,name+': several sections');
   assert(secs.every(x=>x.n===x.count&&x.n>0),name+': section counts match their rows');
   assert.equal(secs[0].id,'rainbow');
   const ids=await page.$$eval('#gdGrid .gdTile',a=>a.map(t=>t.dataset.fx));
   assert.equal(new Set(ids).size,ids.length,name+': no duplicates without favorites');
   assert(!ids.includes('221'),name+': retired alias not offered');
   assert(await page.locator('#fxlist .gdLegacyAlias[data-id="221"]').count(),name+': legacy ID retained for active presets');
   assert(secs.some(x=>x.id==='audio'&&x.n===2),name+': sound-reactive effects grouped by their flags');
   assert(secs.some(x=>x.id==='architectural'&&x.n===9),name+': nine native architectural effects');
   assert(await page.isVisible('#gdCats [data-c=architectural]'));
   assert(secs.some(x=>x.id==='layered'&&x.n===5),name+': four presets and one custom layered effect');
   assert(await page.isVisible('#gdCats [data-c=layered]'));
   // Rows scroll sideways.
   const row=await page.$eval('#gdGrid .gdSec .gdRow',r=>({o:getComputedStyle(r).overflowX,w:r.scrollWidth>r.clientWidth}));
   assert(row.o==='auto'&&row.w,name+': rows scroll sideways');
   // Arrows only with a mouse.
   assert.equal(await page.isVisible('.gdArrow'),name==='desktop',name+': arrows only where there is a mouse');
   if(name==='desktop'){
    const r=page.locator('#gdGrid .gdRow').first();
    await page.locator('.gdArrow[data-d="1"]').first().click();
    await page.waitForTimeout(700);
    assert((await r.evaluate(e=>e.scrollLeft))>100,'arrow scrolls the row');
   }
   // Badges.
   const label=id=>page.$eval(`#gdGrid [data-fx="${id}"] button`,b=>b.getAttribute('aria-label'));
   assert.equal(await label(66),'Fire 2012. Uses a palette');
   assert.equal(await label(1),'Blink. Uses a palette. Uses 2 colors');
   assert.equal(await label(68),'Bpm. Reacts to sound (frequency). Uses a palette. Uses 2 colors');
   assert.equal(await page.$$eval('#gdGrid [data-fx="64"] .gdBa',a=>a.length),1);
   assert.equal(await page.$$eval('#gdGrid [data-fx="0"] .gdBc i',a=>a.length),1,name+': Solid uses one color, no palette');
   assert.equal(await page.$$eval('#gdGrid [data-fx="0"] .gdBadges svg',a=>a.length),0);
   // Audio Reactive off: the section says so and can turn it on.
   assert(await page.isVisible('.gdSec[data-sec=audio] .gdArOff'));
   await page.locator('.gdSec[data-sec=audio] [data-ar]').click();
   await page.waitForTimeout(600);
   assert.equal(dev.state.AudioReactive.on,true,name+': Turn on enables Audio Reactive');
   assert(!(await page.isVisible('.gdArOff')),name+': the note goes once it is on');

   // Chips and See all.
   await page.locator('.gdSec[data-sec=nature] .gdMore').click();
   await page.waitForTimeout(400);
   assert.equal(await page.getAttribute('#gdCats [data-c=nature]','aria-pressed'),'true');
   assert(await page.$eval('#gdGrid',g=>g.classList.contains('gdFlat')),name+': See all shows one grid');
   const nature=await page.$$eval('#gdGrid .gdTile',a=>a.length);
   assert.equal(nature,secs.find(x=>x.id==='nature').n);
   // Search covers every effect, then returns to the chip.
   await page.fill('#gdSearch','blink');
   await page.waitForTimeout(300);
   assert.deepEqual(await page.$$eval('#gdGrid .gdTile',a=>a.map(t=>t.dataset.fx)),['1','26'],name+': search ignores the chip');
   assert.equal(await page.getAttribute('#gdCats [data-c=""]','aria-pressed'),'true');
   await page.fill('#gdSearch','zzz');
   await page.waitForTimeout(300);
   assert.match(await page.textContent('#gdGrid'),/No effects match “zzz”/);
   await page.fill('#gdSearch','');
   await page.waitForTimeout(300);
   assert.equal(await page.$$eval('#gdGrid .gdTile',a=>a.length),nature,name+': clearing the search returns to the chip');
   // Favorites and Recent get their own rows.
   await page.locator('#gdCats [data-c=""]').click();
   await page.waitForTimeout(300);
   await page.locator('#gdGrid [data-fx="66"] button+button').click();
   await page.waitForTimeout(300);
   await page.locator('#gdGrid [data-fx="9"] button').first().click();
   await page.waitForTimeout(600);
   assert.deepEqual(await page.$$eval('#gdGrid .gdSec',a=>a.slice(0,2).map(s=>s.dataset.sec)),['fav','recent']);
   assert.equal(dev.state.seg[0].fx,9);
   assert(await page.$eval('#gdGrid .gdSec[data-sec=recent] [data-fx="9"]',t=>t.classList.contains('playing')));
   // Layered effects expose control names and checkboxes via ordinary WLED state.
   await page.locator('#gdCats [data-c=layered]').click();
   await page.waitForTimeout(300);
   assert.equal(await page.locator('#gdGrid .gdTile').count(),5);
   await page.locator('#gdGrid [data-fx="228"] button').first().click();
   await page.waitForTimeout(500);
   assert.equal(dev.state.seg[0].fx,228);
   assert.equal(await page.locator('#sliderC3').getAttribute('aria-label'),'Overlay motion');
   assert.equal(await page.locator('#opt0 .gdLayerOptionName').textContent(),'Hide overlay');
   await page.locator('#opt0').click();
   await page.waitForTimeout(350);
   assert.equal(dev.state.seg[0].o1,true);
   await page.evaluate(()=>gId('gdAdjust').close()); // the docked sheet covers the lower half, as Done would clear it
   await page.locator('#gdCats [data-c=architectural]').click();
   await page.waitForTimeout(300);
   for(const id of [233,234,235,236])assert.equal(await page.locator('#gdGrid [data-fx="'+id+'"]').count(),1);
   await page.locator('#gdGrid [data-fx="234"] button').first().click();
   await page.waitForTimeout(500);
   assert.equal(dev.state.seg[0].fx,234);
   assert.equal(await page.locator('#sliderC3').getAttribute('aria-label'),'Overlay motion');
   // The editor saves independently of WLED state and applies only confirmed scenes.
   await page.locator('#gdSceneLaunch').click();
   await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
   await page.fill('#gdSceneName','Holiday Roofline');
   await page.locator('#gdSceneAdd').click();
   assert.equal(await page.locator('.gdSceneLayer').count(),4);
   await assertSceneFits(page,name);
   assert(await page.locator('#gdSceneTemplate option[value="236"]').count());
   assert(await page.locator('#gdScenePlay').isDisabled());
   // Suggestions change only the draft. Undo restores it, and Colors only
   // leaves all timing/pattern settings and the scene name intact.
   const before=await page.evaluate(()=>JSON.stringify(gdSceneDraft));
   const layerSettings=await page.evaluate(()=>JSON.stringify(gdSceneDraft.layers));
   await page.locator('#gdSceneHarmony').selectOption('complementary');
   await page.locator('#gdSceneRandom').click();
   assert.match(await page.locator('#gdSceneStatus').textContent(),/Complementary scene generated/);
   assert(await page.locator('.gdSceneLayer').count()>=2&&await page.locator('.gdSceneLayer').count()<=4);
   assert.equal(await page.inputValue('#gdSceneName'),'Holiday Roofline');
   assert.equal(scenes.slots[0],'00'.repeat(129));
   await page.locator('#gdSceneUndo').click();
   assert.equal(await page.evaluate(()=>JSON.stringify(gdSceneDraft)),before);
   await page.locator('#gdSceneRandomColors').click();
   assert.match(await page.locator('#gdSceneStatus').textContent(),/Complementary colors generated/);
   assert.equal(await page.evaluate(()=>JSON.stringify(gdSceneDraft.layers)),layerSettings);
   assert.notEqual(await page.evaluate(()=>JSON.stringify(gdSceneDraft)),before);
   assert.equal(scenes.slots[0],'00'.repeat(129));
   assert(await page.locator('#gdScenePlay').isDisabled());
   sceneLocked=true;
   await page.locator('#gdSceneSave').click();
   await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Unlock WLED'));
   assert(await page.locator('#gdScenePlay').isDisabled());
   sceneLocked=false;
   await page.locator('#gdSceneSave').click();
   await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Scene saved.'));
   assert.notEqual(scenes.slots[0],'00'.repeat(129));
   await page.locator('#gdScenePlay').click();
   await page.waitForTimeout(500);
   assert.equal(dev.state.seg[0].fx,232);
   assert.equal(dev.state.seg[0].c3,0);
   await page.locator('#gdSceneLaunch').click();
   await page.waitForFunction(()=>!document.getElementById('gdSceneForm').disabled);
   assert.equal(await page.inputValue('#gdSceneName'),'Holiday Roofline');
   assert.equal(await page.locator('.gdSceneLayer').count(),4);
   page.once('dialog',dlg=>dlg.accept());
   await page.locator('#gdSceneDelete').click();
   await page.waitForFunction(()=>document.getElementById('gdSceneStatus').textContent.includes('Slot cleared.'));
   assert.equal(scenes.slots[0],'00'.repeat(129));
   await page.locator('#gdSceneClose').click();
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log('Effects tab checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
