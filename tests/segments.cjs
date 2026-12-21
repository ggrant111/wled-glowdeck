// Exercise the GlowDeck segment builder against a simulated WLED controller.
// Usage: node tests/segments.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'../web/glowdeck');
const LIB=path.join(process.env.GD_WLED||(require.main===module&&process.argv[2])||path.join(__dirname,'../.build/WLED'),'wled00/data');
function makeDevice(count=45,maxseg=32){
  const fx=['Solid','Blink','Breathe','Wipe','Wipe Random','Random Colors','Sweep','Dynamic','Colorloop','Rainbow','Scan','Scan Dual','Fade','Theater','Theater Rainbow','Running','Saw','Twinkle','Dissolve','Dissolve Rnd','Sparkle','Sparkle Dark','Sparkle+','Strobe','Strobe Rainbow','Strobe Mega','Blink Rainbow','Android','Chase','Chase Random','Chase Rainbow','Chase Flash','Chase Flash Rnd','Rainbow Runner','Colorful','Traffic Light','Sweep Random','Chase 2','Aurora','Stream','Scanner','Lighthouse','Fireworks','Rain','Tetrix','Fire Flicker','Gradient','Loading','Rolling Balls','Fairy','Two Dots','Fairytwinkle','Running Dual','RSVD','Chase 3','Tri Wipe','Tri Fade','Lightning','ICU','Multi Comet','Scanner Dual','Stream 2','Oscillate','Pride 2015','Juggle','Palette','Fire 2012','Colorwaves','Bpm','Fill Noise','Noise 1','Noise 2','Noise 3','Noise 4','Colortwinkles','Lake','Meteor','Meteor Smooth','Railway','Ripple','Twinklefox','Twinklecat','Halloween Eyes','Solid Pattern','Solid Pattern Tri','Spots','Spots Fade','Glitter','Candle','Fireworks Starburst','Fireworks 1D','Bouncing Balls','Sinelon','Sinelon Dual','Sinelon Rainbow','Popcorn'];
  const seg=(id,start,stop,n,fxi)=>({id,start,stop,len:stop-start,grp:1,spc:0,of:0,on:true,frz:false,bri:255,cct:127,set:0,n,col:[[255,160,0],[0,0,0],[0,0,0]],fx:fxi,sx:128,ix:128,pal:0,c1:128,c2:128,c3:16,sel:id==0,rev:id==1,mi:false,o1:false,o2:false,o3:false,si:0,m12:0,bm:0});
  const third=Math.floor(count/3);
  const state={on:true,bri:128,transition:7,ps:-1,pl:-1,ledmap:0,AudioReactive:{on:false},nl:{on:false,dur:60,mode:1,tbri:0,rem:-1},udpn:{send:false,recv:true,sgrp:1,rgrp:1},lor:0,mainseg:0,bs:0,
    seg:[seg(0,0,third,'Left',9),seg(1,third,2*third,'Center',66),seg(2,2*third,count,'Right',92)]};
  const info={ver:'16.0.1',vid:1,cn:'Kōsen',release:'',leds:{count,pwr:0,fps:40,maxpwr:850,maxseg,bootps:0,seglc:[1],lc:1,rgbw:false,wv:0,cct:0},str:false,name:'Workshop',udpport:21324,simplifiedui:false,live:false,liveseg:-1,lm:'',lip:'',ws:-1,fxcount:fx.length,palcount:3,cpalcount:0,maps:[{id:0}],wifi:{bssid:'',rssi:-50,signal:90,channel:1,ap:false},fs:{u:40,t:983,pmt:0},ndc:0,arch:'esp32',core:'v4',clock:240,flash:4,lwip:0,freeheap:120000,uptime:100,time:'',opt:79,brand:'WLED',product:'FOSS',mac:'aabbccddeeff',ip:'192.168.1.50'};
  return {fx,state,info,log:[]};
}
function applySeg(dev,elem,it){
  const st=dev.state;let id=elem.id??it;
  const N=dev.info.leds.count;
  let seg=st.seg.find(s=>s.id===id);
  if(!seg){
    if(!(elem.stop>0))return;
    const used=new Set(st.seg.map(s=>s.id));
    if(id>=dev.info.leds.maxseg)return;
    // real firmware appends at the end of its segment vector
    id=Math.max(-1,...st.seg.map(s=>s.id))+1;
    seg={id,start:0,stop:N,grp:1,spc:0,of:0,on:true,frz:false,bri:255,cct:127,set:0,col:[[255,160,0],[0,0,0],[0,0,0]],fx:0,sx:128,ix:128,pal:0,c1:128,c2:128,c3:16,sel:false,rev:false,mi:false,o1:false,o2:false,o3:false,si:0,m12:0,bm:0};
    st.seg.push(seg);st.seg.sort((a,b)=>a.id-b.id);
  }
  if('stop' in elem && elem.stop===0){st.seg=st.seg.filter(s=>s!==seg);if(st.mainseg===seg.id)st.mainseg=st.seg[0]?.id??0;return}
  for(const k of Object.keys(elem)){if(k==='id'||k==='i'||k==='len')continue;
    if(k==='col')elem.col.forEach((color,index)=>{if(color.length)seg.col[index]=color});
    else seg[k]=elem[k]}
  if(elem.len&&!('stop' in elem))seg.stop=seg.start+elem.len;
  if('bri' in elem)seg.on=elem.bri>0;
  if(elem.i){seg.frz=true;seg.lastI=elem.i}
  if(elem.n===undefined&&('start' in elem||'stop' in elem)&&!('n' in elem)){}
  seg.stop=Math.min(seg.stop,N);seg.len=seg.stop-seg.start;
}
function post(dev,body){
  dev.log.push(body);
  const st=dev.state;
  if(body.psave&&dev.presets){
    const {psave,o,v,time,...rest}=body;
    dev.presets[psave]=o?rest:{n:body.n};
  }
  for(const k of ['on','bri','mainseg','transition','bs','ledmap'])if(k in body)st[k]=body[k];
  if(body.AudioReactive&&st.AudioReactive)Object.assign(st.AudioReactive,body.AudioReactive);
  if(body.seg){
    if(Array.isArray(body.seg))body.seg.forEach((e,i)=>applySeg(dev,e,i));
    else if(body.seg.id===undefined){for(const s of st.seg.filter(s=>s.sel))applySeg(dev,{...body.seg,id:s.id})}
    else applySeg(dev,body.seg);
  }
  if(body.rSeg){st.seg=[{...st.seg[0],id:0,start:0,stop:dev.info.leds.count,len:dev.info.leds.count}]}
}
// Answer one request as the simulated controller. WLED allows any origin, so
// another controller's page can use it too.
function serve(route,dev){
    const u=new URL(route.request().url());
    const p=u.pathname;
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'*','Access-Control-Allow-Headers':'*'};
    const json=o=>route.fulfill({contentType:'application/json',headers,body:JSON.stringify(o)});
    if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers});
    if(p==='/'||p==='/index.htm')return route.fulfill({contentType:'text/html',body:fs.readFileSync(ROOT+'/index.htm')});
    if(['/index.js','/index.css','/common.js'].includes(p))return route.fulfill({path:ROOT+p});
    if(['/iro.js','/rangetouch.js'].includes(p))return route.fulfill({path:LIB+p});
    if(p==='/json/si'||p==='/json/state'||p==='/json'){
      if(route.request().method()==='POST'){post(dev,route.request().postDataJSON());return json(p==='/json/state'?dev.state:{state:dev.state,info:dev.info})}
      return json(p==='/json'?{state:dev.state,info:dev.info,effects:dev.fx,palettes:['Default','Random Cycle','Rainbow']}:p==='/json/si'?{state:dev.state,info:dev.info}:dev.state);
    }
    if(p==='/json/info')return json(dev.info);
    if(p==='/json/effects'||p==='/json/eff')return json(dev.fx);
    if(p==='/json/fxdata')return json(dev.fxdata||dev.fx.map(()=>''));
    if(p==='/json/palettes')return json(['Default','Random Cycle','Rainbow']);
    if(p==='/json/palettes'||p==='/json/pal')return json(['Default','Random Cycle','Rainbow']);
    if(p==='/json/palx')return json({m:0,p:{0:[[0,255,0,0],[255,0,0,255]],1:['r'],2:[[0,255,0,0],[255,255,0,0]]}});
    if(p==='/json/cfg'){
      // Settings: merged like WLED's deserializeConfig(); a timer list replaces the old one.
      if(route.request().method()==='POST'){
        const b=route.request().postDataJSON();
        if(dev.pin&&b.pin!==dev.pin&&!dev.pinOk)return route.fulfill({status:401,headers,contentType:'application/json',body:'{"error":1}'});
        if(dev.pin&&b.pin===dev.pin)dev.pinOk=true;
        delete b.pin;(dev.cfgLog||(dev.cfgLog=[])).push(b);
        const merge=(a,o)=>{for(const k in o){if(o[k]&&typeof o[k]==='object'&&!Array.isArray(o[k]))merge(a[k]||(a[k]={}),o[k]);else a[k]=o[k]}};
        merge(dev.cfg||(dev.cfg={}),b);
        return json({success:true});
      }
      return json({...(dev.cfg||{}),hw:{led:{total:dev.info.leds.count,ins:dev.cfgIns||[{start:0,len:dev.info.leds.count,pin:[16]}]}}});
    }
    if(p==='/presets.json')return json(dev.presets||{0:{}});
    if(p==='/json/nodes')return json({nodes:dev.nodes||[]});
    if(p==='/edit')return json({neverAsk:true});
    if(p==='/skin.css')return route.fulfill({contentType:'text/css',body:''});
    if(p==='/holidays.json')return route.fulfill({status:404});
    return route.fulfill({status:404,headers,body:''});
}
async function attach(page,dev){
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='wled.local'?serve(route,dev):route.abort());
}

module.exports={makeDevice,attach,serve};
const overlays=dev=>dev.state.seg.filter(s=>String(s.n).startsWith('~gd'));
if(require.main===module)(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,headless:true});
try{
const p=await browser.newPage({viewport:{width:390,height:844}});
const dev=makeDevice(45);await attach(p,dev);
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto('http://wled.local/#Segments');
await p.waitForSelector('.gsC');
const rows=()=>p.locator('.gsC .gsC2').allTextContents();
assert.match(await p.textContent('#gsSum'),/45 LEDs • 3 segments • All assigned/);
assert.match(await p.textContent('#gsWarn'),/All 45 LEDs assigned/);

// Dragging a shared boundary resizes both neighbours and stays local until Apply.
// Wait for the tab's slide-in to finish so the handle is where the mouse goes.
let h=null;for(let i=0;i<40;i++){const b=await p.locator('.gsH[data-p="15"]').boundingBox();if(h&&b.x===h.x)break;h=b;await p.waitForTimeout(100)}
const tr=await p.locator('#gsTrack').boundingBox();
await p.mouse.move(h.x+h.width/2,h.y+20);await p.mouse.down();
await p.mouse.move(tr.x+tr.width*20/45,h.y+20,{steps:5});await p.mouse.up();
assert.deepEqual((await rows()).map(r=>r.split(' ·')[0]),['LED 0–19','LED 20–29','LED 30–44']);
assert.equal(dev.state.seg[0].stop,15);
await p.click('[data-a=undo]');assert.match(await p.textContent('#gsChg'),/No changes/);
await p.click('[data-a=redo]');assert.match(await p.textContent('#gsChg'),/2 changes/);

// Drawer: name, visual direction and the LED locator overlay.
await p.click('.gsC[data-k="L1"] [data-a=edit]');
assert.equal(await p.inputValue('#gsEs'),'20');
await p.fill('#gsEn','Garage Left');await p.locator('#gsEn').blur();
assert.match(await p.textContent('#gsEdirN'),/applies now/);
await p.click('#gsEdit [data-e=dir2]');await p.waitForTimeout(200);
// Direction reaches the controller at once and a light runs through the segment in that direction.
assert.deepEqual([dev.state.seg[1].rev,dev.state.seg[1].mi,dev.state.seg[1].stop],[true,true,30]);
const run=dev.state.seg.find(s=>s.n==='~gd1');
assert.deepEqual([run.start,run.stop,run.fx,run.rev,run.mi],[20,30,41,true,true]);
await p.locator('#toast',{hasText:'Garage Left: Center out'}).waitFor();
assert.match(await p.textContent('#gsChg'),/2 changes/,'name and resize still wait for Apply');
await p.evaluate(()=>gsUndo(true));await p.waitForTimeout(200);
assert.deepEqual([dev.state.seg[1].rev,dev.state.seg[1].mi],[true,false],'undo sends the old direction');
await p.evaluate(()=>gsUndo(false));await p.waitForTimeout(200);
assert.deepEqual([dev.state.seg[1].rev,dev.state.seg[1].mi],[true,true],'redo sends it again');
await p.click('#gsLoc summary');await p.click('#gsEdit [data-e="st10"]');
await p.waitForFunction(()=>true);await p.waitForTimeout(200);
const o=overlays(dev);
assert.deepEqual(o.map(s=>[s.n,s.start,s.stop,s.bm]),[['~gd0',0,45,6],['~gd1',30,31,0]]);
await p.click('#gsEdit [data-e="st-1"]');await p.waitForTimeout(200);
await p.click('#gsEdit [data-e=lend]');
assert.equal(await p.locator('.gsC').count(),3,'overlays never appear as segments');
await p.click('#gsEdit [data-x]');await p.waitForTimeout(300);
assert.equal(overlays(dev).length,0,'locator overlays removed');

dev.log.length=0;await p.click('[data-a=apply]');await p.waitForTimeout(300);
assert.deepEqual(dev.state.seg.map(s=>[s.id,s.n,s.start,s.stop,s.rev,s.mi]),
  [[0,'Left',0,20,false,false],[1,'Garage Left',20,30,true,true],[2,'Right',30,45,false,false]]);
assert.match(await p.textContent('#gsChg'),/No changes/);

// Auto setup reuses existing IDs so their effects survive, and new ones copy the main look.
await p.click('#gsTools [data-a=tools]');await p.locator('#gsAct .gsMi',{hasText:'Auto setup'}).click();await p.fill('#gsAuto [data-g=count]','5');
await p.click('#gsAuto label:has([data-g=alt])');
assert.match(await p.textContent('#gsAsum'),/5 segments will be created.*0 LEDs remaining/s);
await p.click('#gsAuto [data-go]');await p.click('[data-a=apply]');await p.waitForTimeout(300);
assert.deepEqual(dev.state.seg.map(s=>[s.start,s.stop,s.rev,s.fx]),[[0,9,false,9],[9,18,true,66],[18,27,false,92],[27,36,true,9],[36,45,false,9]]);

// Bulk direction applies to every chosen segment; a segment not yet applied is preview only.
await p.click('#gsTools [data-a=bulk]');await p.click('[data-a="s:all"]');
await p.click('[data-a="b:dir"]');await p.locator('#gsAct .gsMi',{hasText:'Reverse'}).click();await p.waitForTimeout(200);
assert.deepEqual(dev.state.seg.map(s=>s.rev),[true,true,true,true,true]);
assert.match(await p.textContent('#gsChg'),/No changes/);
await p.click('#gsTools [data-a=bulk]');
await p.evaluate(()=>gsUndo(true));await p.waitForTimeout(200);
assert.deepEqual(dev.state.seg.map(s=>s.rev),[false,true,false,true,false]);

// Identify lights the range with green and red ends, then restores.
await p.click('.gsC[data-k="L2"] [data-a=ident]');await p.waitForTimeout(200);
const hi=dev.state.seg.find(s=>s.n==='~gd1');
assert.deepEqual([hi.start,hi.stop,hi.lastI],[18,27,[0,'00FF00',1,8,'C8C8C8',8,'FF0000']]);
await p.click('.gsC[data-k="L2"] [data-a=ident]');await p.waitForTimeout(300);
assert.equal(overlays(dev).length,0);

// Bulk selection, alternating direction and power.
await p.click('#gsTools [data-a=bulk]');await p.click('[data-a="s:odd"]');
assert.match(await p.textContent('#gsBulk'),/3 segments selected/);
await p.click('[data-a="b:more"]');await p.locator('#gsAct .gsMi',{hasText:'Turn off'}).click();await p.waitForTimeout(200);
assert.deepEqual(dev.state.seg.map(s=>s.on),[false,true,false,true,false]);
await p.click('#gsTools [data-a=bulk]');

// Warnings for overlaps and gaps, then a template.
await p.click('.gsC >> nth=1 >> [data-a=edit]');await p.fill('#gsEs','6');await p.locator('#gsEs').blur();await p.click('#gsEdit [data-x]');
const w=(await p.locator('.gsW').allTextContents()).join('\n');
assert.match(w,/overlap by 3 LEDs/);assert.match(w,/3 LEDs unassigned \(15–17\)/);
await p.click('.gsW [data-a=fill]');assert.match(await p.textContent('#gsWarn'),/overlap/);
await p.click('#gsTools [data-a=tools]');await p.locator('#gsAct .gsMi',{hasText:'Layouts'}).click();await p.click('#gsTpl [data-t="6"]');await p.fill('#gsAuto [data-g=tp]','3');
await p.click('#gsAuto [data-go]');
assert.deepEqual((await rows()).map(r=>r.split(' · ').slice(0,1)[0]+' '+r.includes('Reverse')),['LED 0–14 false','LED 15–29 true','LED 30–44 false']);

// A matrix keeps the classic 2D editor.
dev.info.leds.matrix={w:5,h:9};await p.evaluate(()=>requestJson());await p.waitForTimeout(300);
assert.equal(await p.locator('#gsb').isVisible(),false);
assert.equal(await p.locator('#segcont').isVisible(),true);
assert.deepEqual(errors,[]);
console.log('Segment builder checks passed');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
