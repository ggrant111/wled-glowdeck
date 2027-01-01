// The simple layout: Lights, Looks, Change it, All effects, Zones, Schedule, Sports and Settings.
// Usage: node tests/easy.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
// SCREENSHOTS=dir saves a picture of each screen.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
if(process.argv[2])process.env.GD_WLED=process.argv[2];
const {makeDevice,attach}=require('./segments.cjs');
const ZONES=['Left','Center','Right'];
const preset=(n,fx,a,b,extra={})=>({n,on:true,bri:180,seg:ZONES.map((z,i)=>({id:i,n:z,start:i*50,stop:i*50+50,on:true,bri:255,grp:1,spc:0,of:0,rev:false,mi:false,frz:false,cct:127,set:0,si:0,m12:0,bm:0,fx,sx:128,ix:128,c1:128,c2:128,c3:16,o1:false,o2:false,o3:false,pal:0,col:[a,b,[0,0,0]],...extra}))});
function device(leds=150){
 const dev=makeDevice(leds);
 dev.info.name='Living Room';dev.info.ver='17.0.0';dev.info.vid=2605010;dev.info.time='2026-12-24, 18:00:00';
 dev.fxdata=dev.fx.map((n,i)=>!i?'':n==='Rainbow'?'!,Size;;!':n==='Bpm'?'!;!;!;01v':n==='Fire Flicker'?'!,!;;':'!,!;!,!;!');
 dev.state.seg.forEach(s=>{s.rev=false;s.sel=true});
 dev.presets={0:{},1:preset('Aurora',38,[60,220,210],[106,60,255]),2:preset('Movie Night',2,[145,75,255],[20,10,40]),3:{n:'Evening mix',on:true,playlist:{ps:[1,2],dur:[100,100]}}};
 const day={mon:1,day:1},end={mon:12,day:31};
 dev.cfg={if:{ntp:{en:true,tz:0,ampm:true,lt:40.7,ln:-111.9}},timers:{ins:[{en:1,hour:23,min:0,macro:1,dow:127,start:day,end}]}};
 return dev;
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 const errors=[];
 const open=async(dev,{viewport={width:390,height:844},hash=''}={})=>{
  const p=await browser.newPage({viewport});
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',x=>x.accept());
  await attach(p,dev);
  await p.route('**/sports*',r=>r.fulfill({contentType:'text/html',body:'<body>Sports page<script>window.got=[];addEventListener("message",e=>got.push(e.data))</script>'}));
  await p.goto('http://wled.local/'+hash);
  await p.waitForSelector('#ezPre button');
  await p.waitForFunction(()=>!gdBusy&&(!Object.keys(pJson).length||gId('ezPre').children.length>1&&fxdata.length>1));
  await p.waitForTimeout(400);
  return p;
 };
 const text=(p,s)=>p.locator(s).innerText();
 const settle=p=>p.waitForTimeout(350);
 const shot=async(p,n)=>{if(process.env.SCREENSHOTS)await p.screenshot({path:path.join(process.env.SCREENSHOTS,'easy-'+n+'.png')})};
 // Every visible control can be tapped, and nothing pushes the page sideways.
 const fits=async(p,where)=>{
  const bad=await p.evaluate(()=>{
   const out=[];
   if(document.documentElement.scrollWidth>innerWidth)out.push('page is '+document.documentElement.scrollWidth+' wide');
   for(const e of document.querySelectorAll('#ez button,#ez a,#ez input,#ez select')){
    const r=e.getBoundingClientRect();
    if(!r.width||!r.height||!e.checkVisibility({visibilityProperty:true})||e.closest('.scSw,#sliders,#fxopt,#hexw,#tune,.scStat'))continue;
    if(r.width<43.5||r.height<43.5)out.push((e.id||e.textContent.trim()||e.ariaLabel)+' '+Math.round(r.width)+'x'+Math.round(r.height));
    if(r.right>innerWidth+1&&!e.closest('#gdCats,#ezStrip,#ezWhere'))out.push((e.id||e.textContent.trim())+' runs off the screen');
   }
   return out;
  });
  assert.deepEqual(bad,[],where);
 };
 try{
  const dev=device(),p=await open(dev);
  const last=()=>dev.log.at(-1);
  // ---- Lights ----
  assert.equal(await p.locator('#ezWall').isVisible(),true);
  // Your looks first, then ready-made ones that this controller can play, without repeating a name.
  assert.deepEqual(await p.locator('#ezPre button').allInnerTexts(),['Mix\nEvening mix','Aurora','Movie Night','Fireplace','Twinkle','Rainbow']);
  assert.match(await text(p,'#ezNow'),/A mix of looks\s+On your lights now/);
  await fits(p,'Lights');
  await p.click('#ezPre button:has-text("Aurora")');await settle(p);
  assert.equal(last().pd,1);
  assert.match(await text(p,'#ezNow'),/Aurora\s+On your lights now/);
  assert.equal(await p.getAttribute('#ezPre [data-p="1"]','aria-pressed'),'true');
  await shot(p,'lights');
  await p.click('#ezPwr');await settle(p);
  assert.equal(dev.state.on,false);
  assert.match(await text(p,'#ezNow'),/Lights are off/);
  await p.click('#ezPwr');await settle(p);
  await p.locator('#sliderBri').evaluate(e=>{e.value=200;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))});await settle(p);
  assert.equal(dev.state.bri,200);
  assert.match(await text(p,'#ezHome .ezD'),/78%/);
  assert.match(await text(p,'#ezNow'),/On your lights now/,'brightness alone is not an edit');

  // ---- Looks: one tap plays one on every zone ----
  await p.click('[data-z=looks]');await settle(p);
  await fits(p,'Looks');
  await p.fill('#ezQ','COZY');await settle(p);
  assert.deepEqual(await p.locator('#ezAll button').allInnerTexts(),['Fireplace'],'search by feeling, among what this controller can play');
  await p.fill('#ezQ','zzz');await settle(p);
  assert.match(await text(p,'#ezAll'),/No look by that name/);
  await p.click('#ezMoods [data-mood=Party]');await settle(p);
  assert.equal(await p.inputValue('#ezQ'),'','choosing a mood clears the search');
  assert.ok((await p.locator('#ezAll button').allInnerTexts()).includes('Rainbow'));
  await shot(p,'looks');
  await p.click('#ezAll [data-l="Color chase"]');await settle(p);
  const play=last();
  assert.equal(play.on,true);assert.deepEqual(play.seg.map(s=>[s.id,s.fx,s.fxdef,s.sel]),[0,1,2].map(i=>[i,28,true,true]));
  assert.deepEqual(dev.state.seg.map(s=>s.col[0].slice(0,3)),[0,1,2].map(()=>[31,139,255]));
  assert.match(await text(p,'#ezNow'),/Color chase\s+On your lights now/);
  assert.equal(await p.getAttribute('#ezAll [data-l="Color chase"]','aria-pressed'),'true');

  // ---- Change it: every zone, then one ----
  await p.click('#ezNow button');await settle(p);
  await fits(p,'Change it');
  assert.equal(await text(p,'#ezT'),'Color chase');
  assert.equal(await p.locator('#ezUndo').isDisabled(),true);
  assert.equal(await p.getAttribute('#ezSets [data-s="0"]','aria-pressed'),'true','starts on its original colors');
  assert.equal(await text(p,'#ezTune [data-k=ix] b'),'Block size');
  const slide=(k,v)=>p.locator(`#ezTune [data-k=${k}] input`).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))},v);
  await slide('sx',240);await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sx),[240,240,240]);
  assert.match(await text(p,'#ezTune [data-k=sx]'),/Fast/);
  await p.click('#ezSets [data-s="2"]');await p.waitForTimeout(700);
  assert.deepEqual(dev.state.seg[0].col.map(c=>c.slice(0,3)),[[255,122,47],[179,18,106],[255,194,74]]);
  assert.equal(await p.getAttribute('#ezSets [data-s="2"]','aria-pressed'),'true');
  await p.click('#ezWhere button:has-text("Center")');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sel),[false,true,false]);
  await p.click('#ezSets [data-s="5"]');await settle(p);
  assert.equal(await text(p,'#ezT'),'Pick your own colors');
  await fits(p,'Own colors');
  await p.click('#csl1');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sel),[false,true,false],'choosing a color slot keeps the zone');
  await p.click('#ezSw [aria-label=Blue]');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.col[1].slice(0,3)),[[179,18,106],[48,122,255],[179,18,106]],'only the chosen zone changes');
  await shot(p,'own');
  await p.click('#ezBack');await settle(p);
  assert.equal(await p.getAttribute('#ezSets [data-s="5"]','aria-pressed'),'true');
  await p.click('#ezWhere button:has-text("All")');await settle(p);
  await p.click('#csl1',{force:true}).catch(()=>{});
  for(let i=0;i<9&&!await p.locator('#ezUndo').isDisabled();i++){await p.click('#ezUndo');await settle(p)}
  assert.deepEqual(dev.state.seg.map(s=>[s.sx,s.col[0][0],s.col[1][0]]),[0,1,2].map(()=>[110,31,255]),'undo goes back to the look as it was');
  // Save it. It becomes the first thing to compare with, and shows on Lights.
  await slide('sx',20);await settle(p);
  await p.click('#ezKeep button');
  assert.equal(await p.inputValue('#gdSaveN'),'My Color chase');
  await p.fill('#gdSaveN','Dance');await p.click('#gdSave .gdSaveGo');await p.waitForTimeout(1300);
  assert.equal(dev.presets[4].n,'Dance');
  await p.click('#ezBack');await p.click('#ezBack');await settle(p);
  assert.match(await text(p,'#ezNow'),/Dance\s+On your lights now/);
  assert.equal(await p.getAttribute('#ezPre [data-p="4"]','aria-pressed'),'true');
  // One color, and a look that can't be recolored.
  await p.click('[data-z=looks]');await settle(p);
  await p.click('#ezMoods [data-mood=All]');await p.click('#ezAll [data-l="One color"]');await settle(p);
  assert.equal(await text(p,'#ezT'),'One color');
  assert.equal(await p.locator('#csl').isVisible(),false);
  await p.click('#ezSw [aria-label=Green]');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>[s.fx,...s.col[0].slice(0,3)]),[0,1,2].map(()=>[0,71,232,107]));
  await shot(p,'one');
  await p.click('#ezBack');await settle(p);
  assert.equal(await p.locator('#ezLooks').isVisible(),true,'Back returns to Looks');
  await p.click('#ezBack');await settle(p);
  await p.click('#ezPre [data-p="1"]');await settle(p);
  delete dev.presets[4];await p.evaluate(()=>loadPresets());await p.waitForTimeout(500);
  // A controller that stops answering gets a way to help.
  await p.evaluate(()=>gdConn('r'));await settle(p);
  await p.click('#ezLost');
  assert.match(await text(p,'#ezHelp'),/Is it plugged in\?/);
  await p.click('#ezHelp [data-x]');await p.evaluate(()=>gdConn('g'));await settle(p);
  assert.equal(await p.locator('#ezLost').isVisible(),false);

  // ---- All effects: every zone, then one ----
  await p.evaluate(()=>{ezGo('look')});await settle(p);
  assert.match(await text(p,'#ezFor'),/Changing all zones/);
  await fits(p,'Effect');
  assert.equal(await p.locator('#ezUndo').isDisabled(),true);
  await p.click('#gdGrid [data-fx="28"] button');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.fx),[28,28,28]);
  await p.locator('#ezDock #sliderSpeed').evaluate(e=>{e.value=200;e.dispatchEvent(new Event('change',{bubbles:true}))});await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sx),[200,200,200]);
  await shot(p,'effect');
  await p.click('#ezStrip button:nth-child(2)');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sel),[false,true,false]);
  assert.match(await text(p,'#ezFor'),/Changing Center/);
  await p.fill('#gdSearch','bpm');
  assert.equal(await p.locator('#gdGrid .gdTile').count(),1);
  await p.click('#gdGrid .gdTile button');await settle(p);
  const bpm=dev.fx.indexOf('Bpm');
  assert.deepEqual(dev.state.seg.map(s=>s.fx),[28,bpm,28],'only the chosen zone changes');
  await p.fill('#gdSearch','');
  await p.click('#gdCats [data-c=audio]');
  assert.deepEqual(await p.locator('#gdGrid .gdName').allTextContents(),['Bpm']);
  // Colors
  await p.click('#ezTabs [data-t=color]');
  await fits(p,'Colors');
  await p.click('#ezSw [aria-label=Blue]');await settle(p);
  assert.deepEqual(dev.state.seg[1].col[0].slice(0,3),[48,122,255]);
  assert.deepEqual(dev.state.seg[0].col[0].slice(0,3),[60,220,210]);
  await p.locator('#ezHue').evaluate(e=>{e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))});await settle(p);
  assert.ok(dev.state.seg[1].col[0][0]>200&&dev.state.seg[1].col[0][2]<80,'Any color sets the hue');
  await p.click('[data-z=fine]');
  await p.locator('#picker .IroWheel').waitFor();
  assert.ok((await p.locator('#picker .IroWheel').boundingBox()).width>200,'the color wheel is here');
  await p.fill('#hexc','00FF00');await p.click('#hexcnf');await settle(p);
  assert.deepEqual(dev.state.seg[1].col[0].slice(0,3),[0,255,0]);
  await shot(p,'colors');
  await p.waitForTimeout(1000); // changes closer together than this undo as one
  await p.click('#ezSw [aria-label=Pink]');await p.waitForTimeout(1000);
  assert.deepEqual(dev.state.seg[1].col[0].slice(0,3),[255,74,172]);
  // Undo steps back through every change to the preset
  await p.click('#ezUndo');await settle(p);
  assert.deepEqual(dev.state.seg[1].col[0].slice(0,3),[0,255,0]);
  assert.match(await p.evaluate(()=>{ezNow();return gId('ezNow').textContent}),/Changed, not saved yet/);
  for(let i=0;i<8&&!await p.locator('#ezUndo').isDisabled();i++){await p.click('#ezUndo');await settle(p)}
  assert.deepEqual(dev.state.seg.map(s=>s.fx),[38,38,38]);
  assert.match(await p.evaluate(()=>{ezNow();return gId('ezNow').textContent}),/On your lights now/,'undoing everything is no longer an edit');
  await p.click('[data-z=all]');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sel),[true,true,true]);
  // An effect with its own colors says so instead of offering colors that do nothing.
  await p.click('#ezTabs [data-t=fx]');
  await p.click('#gdCats [data-c=""]');
  await p.click('#gdGrid [data-fx="45"] button');await settle(p);
  await p.click('#ezTabs [data-t=color]');await settle(p);
  assert.match(await text(p,'#ezOwn'),/Fire Flicker makes its own colors/);
  assert.equal(await p.locator('#ezSw').isVisible(),false);

  // ---- Save: a new preset, or replace the loaded one ----
  await p.click('#ezSave');
  assert.deepEqual((await p.locator('#gdSave .gdSegFoot button:visible').allInnerTexts()),['Save as a new look','Replace Aurora']);
  await shot(p,'save');
  await p.fill('#gdSaveN','Cozy');await p.click('#gdSave .gdSaveGo');await p.waitForTimeout(1300);
  assert.equal(dev.presets[4].n,'Cozy');
  await p.evaluate(()=>{ezGo('home')});await settle(p);
  assert.match(await text(p,'#ezNow'),/Cozy\s+On your/);
  await p.click('#ezPre [data-p="2"]');await settle(p);
  await p.evaluate(()=>{ezPick(ezLive().map(g=>g.id));ez.tab='fx';ezGo('look')});await settle(p);
  await p.click('#gdGrid [data-fx="9"] button');await settle(p);
  await p.click('#ezSave');await p.click('#gdSave .ezRep');await p.waitForTimeout(1300);
  assert.equal(dev.presets[2].n,'Movie Night');
  assert.equal(dev.log.filter(x=>x.psave).at(-1).psave,2);
  await p.goBack();await settle(p);
  assert.equal(await p.locator('#ezHome').isVisible(),true,'the phone’s back button leaves All effects');

  // ---- Settings and Zones ----
  await p.click('#ezNav [data-go=settings]');await settle(p);
  await fits(p,'Settings');
  await shot(p,'settings');
  await p.click('#ezRows [data-z=fix]');await settle(p);
  await fits(p,'Fix a problem');
  for(const k of ['lost','order','count','dim','moved']){await p.click(`#ezRows [data-z=${k}]`);assert.ok(await p.locator('#ezHelp li').count()>1,k);await p.click('#ezHelp [data-x]')}
  await p.click('#ezBack');await p.click('#ezRows [data-z=adv]');await settle(p);
  await fits(p,'Advanced');
  assert.deepEqual(await p.locator('#ezRows a').evaluateAll(a=>a.map(x=>new URL(x.href).pathname)),['/cpal.htm','/settings/leds','/settings/wifi','/settings','/edit']);
  await p.click('#ezRows [data-z=fx]');await settle(p);assert.equal(await p.locator('#gdGrid').isVisible(),true);
  await p.click('#ezBack');await settle(p);assert.equal(await text(p,'#ezT'),'Advanced');
  await p.click('#ezBack');await settle(p);
  await p.click('#ezRows [data-z=zones]');await settle(p);
  await fits(p,'Zones');
  const before=JSON.stringify(dev.state.seg),sent=dev.log.length;
  await p.click('.ezStep [data-d="1"]');
  await p.click('#ezDir [data-i="1"]');
  await p.fill('#ezZn','Mantel');await p.press('#ezZn','Tab');await settle(p);
  assert.match(await text(p,'#ezZr'),/LED 1 to 51 of 150/);
  assert.equal(dev.log.length,sent,'nothing is sent before Apply');
  assert.equal(JSON.stringify(dev.state.seg),before);
  await shot(p,'zones');
  await p.click('[data-z=discard]');await settle(p);
  assert.equal(await p.inputValue('#ezZn'),'Left');
  assert.equal(await p.locator('[data-z=apply]').isDisabled(),true);
  await p.click('#ezSplit [data-n="4"]');await settle(p);
  assert.equal(await p.locator('#ezStrip button').count(),4);
  // Leaving with changes asks first.
  await p.click('#ezBack');
  assert.deepEqual(await p.locator('#gsAct .gsMi').allInnerTexts(),['Apply zones','Discard changes','Keep editing']);
  await p.click('#gsAct .gsMi >> nth=2');await settle(p);
  assert.equal(await p.locator('#ezZones').isVisible(),true);
  await p.click('[data-z=apply]');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>[s.start,s.stop]),[[0,38],[38,76],[76,113],[113,150]]);
  assert.equal(await p.locator('[data-z=apply]').isDisabled(),true);
  await p.click('[data-z=segments]');await settle(p);
  assert.equal(await p.locator('#gsTrack').isVisible(),true,'the full editor is one tap deeper');
  await p.click('#ezBack');await p.click('#ezBack');await settle(p);
  assert.equal(await p.locator('#ezSettings').isVisible(),true);

  // ---- Controllers and sync ----
  await p.click('#ezRows [data-z=ctl]');await p.waitForTimeout(600);
  assert.equal(await p.locator('#nodes').isVisible(),true);
  await p.click('#ezSync');await settle(p);
  assert.equal(dev.state.udpn.send,true);
  assert.equal(await p.getAttribute('#ezSync','aria-checked'),'true');
  await p.click('#nodes .close');await p.waitForTimeout(500);

  // ---- Schedule ----
  await p.click('#ezNav [data-go=schedule]');await p.waitForTimeout(700);
  assert.match(await text(p,'#scPane'),/11:00 PM\s+Aurora, every day/);
  await fits(p,'Schedule');
  await p.click('#ezNl [data-m="60"]');await settle(p);
  assert.deepEqual([dev.state.nl.on,dev.state.nl.dur,dev.state.nl.tbri],[true,60,0]);
  assert.match(await text(p,'#ezNlT'),/Turns off in 60 minutes/);
  await shot(p,'schedule');
  await p.click('#ezNl [data-m="0"]');await settle(p);
  assert.equal(dev.state.nl.on,false);
  await p.locator('#scPane input[type=checkbox]').first().click({force:true});await p.waitForTimeout(700);
  assert.ok(!dev.cfg.timers.ins[0].en);
  await p.click('#scPane [data-e=add]');
  assert.equal(await p.locator('#scEdit').isVisible(),true);
  await p.click('#scEdit [data-x]');

  // ---- Sports, presets, links from elsewhere ----
  await p.click('#ezNav [data-go=sports]');
  assert.equal(await p.frameLocator('#gdPanel iframe').locator('body').innerText(),'Sports page');
  assert.equal(await p.locator('#ezNav').isVisible(),true);
  await p.click('#ezNav [data-go=home]');await settle(p);
  // Sports stays loaded but hidden and paused, so coming back doesn't redraw it.
  const sport=()=>p.frames().find(f=>f.url().includes('/sports'));
  const loaded=sport();
  await loaded.waitForFunction(()=>got.at(-1)?.gdPause===true); // leaving Sports pauses its status checks
  assert.equal(await p.locator('#gdPanel iframe').isVisible(),false);
  await loaded.evaluate(()=>{window.kept=1});
  await p.click('#ezNav [data-go=sports]');
  assert.equal(await p.locator('#gdPanel iframe').isVisible(),true);
  assert.equal(await sport().evaluate(()=>window.kept),1,'the same page comes back');
  await sport().waitForFunction(()=>got.at(-1)?.gdPause===false);
  await p.click('#ezNav [data-go=home]');await settle(p);
  await p.click('[data-z=presets]');await settle(p);
  assert.equal(await p.locator('#pcont .pres').count(),4);
  assert.ok(await p.locator('#Presets').evaluate(e=>{const r=e.getBoundingClientRect();return Math.abs(r.left-(innerWidth-r.right))<2}),'My looks is centered');
  // A new preset or playlist is not the startup preset unless you say so, even when there is none (bootps 0).
  assert.equal(dev.info.leds.bootps,0);
  await p.evaluate(()=>makePUtil());assert.equal(await p.isChecked('#p0bps'),false);
  await p.evaluate(()=>makePlUtil());assert.equal(await p.isChecked('#p0bps'),false);
  await p.evaluate(()=>resetPUtil());
  await p.evaluate(()=>{location.hash='#Segments'});await settle(p);
  assert.equal(await p.locator('#gsb').isVisible(),true);
  await p.evaluate(()=>{location.hash='#Colors'});await settle(p);
  assert.equal(await p.locator('#ezCol').isVisible(),true);

  await p.evaluate(()=>{location.hash='#Settings'});await settle(p);
  await p.click('[data-z=look2]');await settle(p);
  assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('light')),true);
  await shot(p,'light');await p.click('[data-z=look2]');
  await p.click('[data-z=sound]');await p.click('#gsAct .gsMi >> nth=0');await settle(p);
  assert.equal(dev.state.AudioReactive.on,true,'sound reactive effects');
  assert.deepEqual(dev.cfgLog.at(-1),{um:{AudioReactive:{enabled:true}}},'kept after a restart');
  assert.match(await text(p,'#ezRows'),/Lights react to sound: on/);
  delete dev.state.AudioReactive;await p.evaluate(()=>requestJson());await settle(p);
  await p.click('[data-z=sound]');
  assert.match(await text(p,'#gsAct'),/no microphone support/,'a board without a microphone says so');
  await p.keyboard.press('Escape');

  // ---- Everything the old layout could do ----
  await p.click('#ezNav [data-go=home]');await p.evaluate(()=>{ezPick(ezLive().map(g=>g.id));ez.tab='fx';ezGo('look')});await settle(p);
  await p.click('#gdGrid [data-fx="28"] button');await settle(p);
  await p.click('#ezFrz');await settle(p);
  assert.ok(dev.state.seg.every(s=>s.frz));
  assert.equal(await text(p,'#ezFrz'),'Resume animation');
  await p.click('#ezFrz');await settle(p);
  assert.ok(dev.state.seg.every(s=>!s.frz));
  // Several zones at once, and one zone's power.
  await p.click('#ezFor [data-z=pick]');await settle(p);
  await shot(p,'choose');
  await p.locator('#gdSegList input').first().click();await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.sel),[false,true,true,true]);
  await p.click('#gdSegList .gdSegPw >> nth=1');await settle(p);
  assert.deepEqual(dev.state.seg.map(s=>s.on),[true,false,true,true]);
  await p.click('#gdSegs .sheeth .btn');await settle(p);
  assert.match(await text(p,'#ezFor'),/Changing Zone 2, Zone 3, Zone 4/);
  await p.click('#ezTabs [data-t=color]');
  const col=JSON.stringify(dev.state.seg[1].col);
  await p.click('#ezSw [data-c=rnd]');await settle(p);
  assert.notEqual(JSON.stringify(dev.state.seg[1].col),col,'random color');
  await p.click('#ezBack');
  // Any timer length, with WLED's gradual fade.
  await p.click('#ezNav [data-go=schedule]');await p.click('#ezNl [data-m=x]');
  await p.fill('#ezTmM','45');await p.click('#ezTm [type=checkbox]');await shot(p,'timer');await p.click('#ezTm .gsPri');await settle(p);
  assert.deepEqual([dev.state.nl.on,dev.state.nl.dur,dev.state.nl.mode],[true,45,1]);
  assert.match(await text(p,'#ezNlT'),/Dims slowly and turns off/);
  assert.equal(await p.getAttribute('#ezNl [data-m=x]','aria-pressed'),'true');
  await p.click('#ezNl [data-m="0"]');
  // Live data from another source, overridden here.
  await p.click('#ezNav [data-go=home]');
  assert.equal(await p.locator('#roverstar').isVisible(),false);
  dev.info.live=true;dev.info.lm='E1.31';dev.info.liveseg=-1;dev.state.lor=1;await p.evaluate(()=>requestJson());await settle(p);
  await p.click('#roverstar');await settle(p);
  assert.equal(last().lor,0);
  await p.close();

  // ---- Custom palettes show their names ----
  {
   const c=device();c.info.cpalcount=2;c.palNames={0:'Front <b>door'};
   const q=await open(c);
   assert.deepEqual(await q.locator('#pallist .lstIname').evaluateAll(a=>a.slice(-2).map(e=>e.textContent.trim())),['Front <b>door','My palette 2']);
   await q.close();
  }
  // ---- One zone, white channel, no presets ----
  {
   const one=device(60);one.presets={0:{}};one.info.leds.lc=3;one.info.leds.seglc=[3];one.info.leds.rgbw=true;
   one.state.seg=[{...one.state.seg[0],start:0,stop:60,len:60,n:'',fx:0,col:[[255,160,0,10],[0,0,0,0],[0,0,0,0]]}];
   const q=await open(one);
   assert.equal(await q.locator('#ezPre button').count(),4,'a new owner starts with the ready-made looks this controller can play');
   await q.click('#ezNow button');await settle(q);
   assert.equal(await text(q,'#ezT'),'One color','changing a plain color goes straight to the colors');
   assert.equal(await q.locator('#ezWhere').isVisible(),false,'no zones to choose with one zone');
   await q.evaluate(()=>{ez.tab='fx';ezGo('look')});await settle(q);
   assert.equal(await q.locator('#ezFor').isVisible(),false,'no zone hint with one zone');
   assert.match(await text(q,'#ezDock'),/nothing to adjust/);
   await q.click('#ezTabs [data-t=color]');
   await q.click('[data-z=fine]');await settle(q);
   assert.equal(await q.locator('#sliderW').isVisible(),true,'white channel');
   await q.close();
  }
  // ---- A matrix keeps its own editor ----
  {
   const m=device(64);m.info.leds.matrix={w:8,h:8};
   m.state.seg=[{...m.state.seg[0],start:0,stop:8,startY:0,stopY:8,len:8,n:'Panel'}];
   const q=await open(m);
   await q.click('#ezNav [data-go=settings]');
   await q.locator('#ezRows',{hasText:'8 × 8 light panel'}).waitFor();
   await q.click('#ezRows [data-z=zones]');await settle(q);
   assert.equal(await q.locator('#segcont').isVisible(),true);
   await q.click('#ezBack');await settle(q);
   assert.equal(await q.locator('#ezSettings').isVisible(),true);
   await q.close();
  }
  // ---- Small phone and desktop ----
  for(const [name,viewport] of [['small',{width:320,height:568}],['desktop',{width:1280,height:800}]]){
   const q=await open(device(),{viewport});
   await fits(q,name+' Lights');await shot(q,name);
   for(const at of ['looks','tune','own','look','zones','schedule','settings','fix','adv']){
    await q.evaluate(a=>ezGo(a),at);await settle(q);await fits(q,name+' '+at);
    if(at==='look'){await q.click('#ezTabs [data-t=color]');await fits(q,name+' colors')}
   }
   await q.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Default layout tests passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
