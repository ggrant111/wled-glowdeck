// All effects: category chips, search and favorites. With GD_LAYOUT_ONLY=1: holiday animations and color themes.
// Usage: node tests/effects.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium,webkit,devices}=require('playwright');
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
 dev.fx.push('Sonic Boom');
 dev.fx[221]='Legacy alias: Noise 2 to Noise 1';
 dev.info.fxcount=dev.fx.length;
 dev.fxdata=dev.fx.map(()=>'');
 roofline.forEach((n,i)=>dev.fxdata[233+i]='Main motion,Pattern width,Color cycle,Brightness pulse,Overlay motion,Hide overlay,Hide detail,Reverse overlay;Main,Background,Accent;!;1');
 layered.forEach((n,i)=>dev.fxdata[228+i]='Main motion,Pattern width,Color cycle,Brightness pulse,Overlay motion,Hide overlay,Hide detail,Reverse overlay;Main,Background,Accent;!;1');
 dev.fxdata[232]=',,,,Scene slot;;;1;c3=0';
 dev.fxdata[237]='!,Waves,Wave width,Flash,,Burst in center,Launch from both ends,Zones take turns;Waves,Background,Rocket;!;1';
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
    await page.evaluate(()=>{ez.tab='fx';ezGo('look');ezDraw()});
    // The holiday library is immediately available; native presets do not
    // use scene slots or modify segment layout/brightness.
    await page.evaluate(()=>gdHolidayOpen());
    await page.waitForFunction(()=>document.querySelectorAll('.gdHolidayCard').length===9);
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
    assert.equal(await page.locator('.gdHolidayCard').count(),1);
    const geometry=JSON.stringify(dev.state.seg.map(g=>[g.start,g.stop,g.bri]));
    await page.locator('#gdHolidayList [data-kind="native"]').click();
    await page.waitForTimeout(400);
    assert.equal(dev.state.seg[0].fx,233);assert.equal(dev.state.seg[0].pal,0);
    assert.deepEqual(dev.state.seg[0].col[0],[22,186,85]);
    assert.equal(JSON.stringify(dev.state.seg.map(g=>[g.start,g.stop,g.bri])),geometry);
    assert(scenes.slots.every(s=>s==='00'.repeat(129)));
    const occupied=await page.evaluate(()=>gdSceneEncode(gdHolidayScene(GD_HOLIDAY_CATALOG[2]).scene));
    // Live-capable firmware: one-tap holiday playback, real state changes,
    // without touching saved slots.
    scenes.liveSlot=8;scenes.live='00'.repeat(129);scenes.slots[0]=occupied;
    const savedBank=JSON.stringify(scenes.slots),writesBefore=sceneWrites;
    await page.evaluate(()=>gdHolidayOpen());
    await page.waitForFunction(()=>document.querySelector('#gdHolidayList [data-kind="timeline"]')?.textContent==='Play on lights');
    await page.locator('#gdHolidayFilter').selectOption('0');
    await page.locator('#gdHolidayList [data-kind="timeline"]').click();
    await page.waitForFunction(()=>!document.getElementById('gdHolidayDialog').open);
    assert.equal(dev.state.seg[0].fx,232);assert.equal(dev.state.seg[0].c3,8);
    assert.equal(JSON.stringify(scenes.slots),savedBank);
    assert.equal(sceneWrites,writesBefore);assert(liveWrites>0);
    const firstLive=scenes.live;
    await page.evaluate(()=>gdThemeOpen());
    await page.locator('#gdThemeList [data-theme="1"]').click();
    await page.waitForFunction(()=>!document.getElementById('gdThemeDialog').open);
    assert.notEqual(scenes.live,firstLive);assert.equal(dev.state.seg[0].fx,232);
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
    }
    // Firmware without live scenes offers the built-in effects only.
    delete scenes.liveSlot;delete scenes.live;
    await page.evaluate(()=>gdSceneFetch());
    await page.evaluate(()=>gdHolidayOpen());
    assert.equal(await page.locator('.gdHolidayCard').count(),9);
    assert.equal(await page.locator('#gdHolidayList [data-kind="timeline"]').count(),0);
    await page.locator('#gdHolidayClose').click();
    assert.deepEqual(errors,[]);
    await ctx.close();
    continue;
   }
   // Presets draw their palette when the effect uses one, otherwise their main color.
   assert.match(await page.$eval('#p1o .gdPsBar',e=>e.style.background),/255, 170, 90/);
   assert.match(await page.$eval('#p2o .gdPsBar',e=>e.style.background),/gradient.*0, 255, 0/);

   await page.evaluate(()=>{ez.tab='fx';ezGo('look');ezDraw()});
   await page.waitForTimeout(600);
   // Every effect exactly once, with a chip per family.
   const ids=await page.$$eval('#gdGrid .gdTile',a=>a.map(t=>t.dataset.fx));
   assert.equal(new Set(ids).size,ids.length,name+': no duplicates');
   assert(!ids.includes('221'),name+': retired alias not offered');
   assert(await page.locator('#fxlist .gdLegacyAlias[data-id="221"]').count(),name+': legacy ID retained for active presets');
   const pick=async c=>{await page.locator('#gdCats [data-c="'+c+'"]').click();await page.waitForTimeout(200);return page.$$eval('#gdGrid .gdTile',a=>a.length)};
   assert.equal(await pick('architectural'),9,name+': nine native architectural effects');
   assert.equal(await pick('layered'),4,name+': the scene player is not offered as an effect');
   assert.equal(await pick('audio'),2,name+': sound-reactive effects grouped by their flags');
   const chips=await page.$$eval('#gdCats button',a=>a.map(b=>b.dataset.c));
   let sum=0;for(const c of chips)if(c&&c!=='fav'&&c!=='recent')sum+=await pick(c);
   assert.equal(sum,ids.length,name+': every effect is in one family');
   // What each effect uses, for screen readers.
   await pick('');
   const label=id=>page.$eval(`#gdGrid [data-fx="${id}"] button`,b=>b.getAttribute('aria-label'));
   assert.equal(await label(66),'Fire 2012. Uses a palette');
   assert.equal(await label(1),'Blink. Uses a palette. Uses 2 colors');
   assert.equal(await label(68),'Bpm. Reacts to sound (frequency). Uses a palette. Uses 2 colors');
   await pick('audio');
   // Audio Reactive off: the section says so and can turn it on.
   assert(await page.isVisible('#gdGrid .gdArOff'));
   await page.locator('#gdGrid [data-ar]').click();
   await page.waitForTimeout(600);
   assert.equal(dev.state.AudioReactive.on,true,name+': Turn on enables Audio Reactive');
   assert(!(await page.isVisible('.gdArOff')),name+': the note goes once it is on');

   // Sonic Boom has a moving preview and its own controls.
   await pick('sparkle');
   const cv=page.locator('#gdGrid [data-fx="237"] canvas'),shot=()=>cv.evaluate(c=>c.toDataURL());await cv.scrollIntoViewIfNeeded();
   const one=await shot();await page.waitForTimeout(900);assert.notEqual(await shot(),one,name+': the boom moves');
   await page.locator('#gdGrid [data-fx="237"] button').first().click();await page.waitForTimeout(500);
   assert.deepEqual(await page.$$eval('#sliders .slider:not(.hide)',a=>a.map(s=>s.dataset.label)),['Speed','Waves','Wave width','Flash']);
   const nature=await pick('nature');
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
   // Favorites and Recent have their own chips.
   await pick('');
   await page.locator('#gdGrid [data-fx="66"] button+button').click();
   await page.locator('#gdGrid [data-fx="9"] button').first().click();
   await page.waitForTimeout(600);
   assert.equal(dev.state.seg[0].fx,9);
   assert(await page.$eval('#gdGrid [data-fx="9"]',t=>t.classList.contains('playing')));
   await pick('fav');assert.deepEqual(await page.$$eval('#gdGrid .gdTile',a=>a.map(t=>t.dataset.fx)),['66']);
   await pick('recent');assert.deepEqual(await page.$$eval('#gdGrid .gdTile',a=>a.map(t=>t.dataset.fx)),['9','237']);
   // Layered effects expose control names and checkboxes via ordinary WLED state.
   await page.locator('#gdCats [data-c=layered]').click();
   await page.waitForTimeout(300);
   assert.equal(await page.locator('#gdGrid .gdTile').count(),4);
   await page.locator('#gdGrid [data-fx="228"] button').first().click();
   await page.waitForTimeout(500);
   assert.equal(dev.state.seg[0].fx,228);
   assert.equal(await page.locator('#sliderC3').getAttribute('aria-label'),'Overlay motion');
   assert.equal(await page.locator('#opt0 .gdLayerOptionName').textContent(),'Hide overlay');
   await page.locator('#opt0').click();
   await page.waitForTimeout(350);
   assert.equal(dev.state.seg[0].o1,true);
   await page.locator('#gdCats [data-c=architectural]').click();
   await page.waitForTimeout(300);
   for(const id of [233,234,235,236])assert.equal(await page.locator('#gdGrid [data-fx="'+id+'"]').count(),1);
   await page.locator('#gdGrid [data-fx="234"] button').first().click();
   await page.waitForTimeout(500);
   assert.equal(dev.state.seg[0].fx,234);
   assert.equal(await page.locator('#sliderC3').getAttribute('aria-label'),'Overlay motion');
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log('Effect list and scene checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
