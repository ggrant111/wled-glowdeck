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
  if(dev.easy){ // the loaded preset is forgotten on the first change, as in WLED
    if(body.pd||body.ps)st.ps=body.pd||body.ps;
    else if(body.psave)st.ps=body.psave;
    else if(body.seg&&JSON.stringify(body.seg)!==JSON.stringify([].concat(body.seg).map(({id,sel})=>({id,sel}))))st.ps=-1;
    if(body.nl)Object.assign(st.nl,body.nl,{rem:body.nl.on?body.nl.dur*60:-1});
    if(body.udpn)Object.assign(st.udpn,body.udpn);
  }
  if(body.rSeg){st.seg=[{...st.seg[0],id:0,start:0,stop:dev.info.leds.count,len:dev.info.leds.count}]}
}
// Most tests cover the classic layout. tests/easy.cjs sets dev.easy for the default one.
const CLASSIC=`try{localStorage.setItem('gdLayout','classic')}catch(e){}`;
const layout=dev=>{const page=fs.readFileSync(ROOT+'/index.htm','utf8');return dev.easy?page:page.replace('<head>','<head><script>'+CLASSIC+'</script>')};
// Answer one request as the simulated controller. WLED allows any origin, so
// another controller's page can use it too.
function serve(route,dev){
    const u=new URL(route.request().url());
    const p=u.pathname;
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'*','Access-Control-Allow-Headers':'*'};
    const json=o=>route.fulfill({contentType:'application/json',headers,body:JSON.stringify(o)});
    if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers});
    if(p==='/'||p==='/index.htm')return route.fulfill({contentType:'text/html',body:layout(dev)});
    if(['/index.js','/index.css','/easy.js','/easy.css','/common.js'].includes(p))return route.fulfill({path:ROOT+p});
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
  if(!dev.easy)await page.addInitScript(CLASSIC);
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

// Overlaps are layers, not warnings; gaps still are. Then a template.
await p.click('.gsC >> nth=1 >> [data-a=edit]');await p.fill('#gsEs','6');await p.locator('#gsEs').blur();await p.click('#gsEdit [data-x]');
const w=(await p.locator('.gsW').allTextContents()).join('\n');
assert.doesNotMatch(w,/overlap/);assert.match(w,/3 LEDs unassigned \(15–17\)/);
assert.match(await p.textContent('#gsSum'),/in layers/);
assert(await p.locator('.gsRes').count()>0,'the layers view shows the Result row');
await p.click('.gsW [data-a=fill]');assert.doesNotMatch(await p.textContent('#gsWarn'),/unassigned/);
await p.click('#gsTools [data-a=tools]');await p.locator('#gsAct .gsMi',{hasText:'Layouts'}).click();await p.click('#gsTpl [data-t="6"]');await p.fill('#gsAuto [data-g=tp]','3');
await p.click('#gsAuto [data-go]');
assert.deepEqual((await rows()).map(r=>r.split(' · ').slice(0,1)[0]+' '+r.includes('Reverse')),['LED 0–14 false','LED 15–29 true','LED 30–44 false']);

await p.click('[data-a=discard]');

// Layers: a full-strip background with a stripe and a badge stacked on top.
dev.state.seg=[
  {...dev.state.seg[0],id:0,start:0,stop:45,n:'Background',on:true,bri:255,fx:9,pal:2,sx:10,bm:0,col:[[1,1,1],[0,0,0],[0,0,0]],sel:false},
  {...dev.state.seg[0],id:1,start:10,stop:35,n:'Stripe',on:true,bri:255,fx:66,pal:1,sx:20,bm:2,col:[[2,2,2],[0,0,0],[0,0,0]],sel:true},
  {...dev.state.seg[0],id:2,start:20,stop:25,n:'Badge',on:true,bri:255,fx:92,pal:0,sx:30,bm:0,col:[[3,3,3],[0,0,0],[0,0,0]],sel:false}];
dev.state.mainseg=1;
await p.evaluate(()=>requestJson());await p.waitForTimeout(400);
const names=()=>p.locator('.gsC .gsC1 b').allTextContents();
assert.deepEqual(await names(),['Badge','Stripe','Background'],'cards follow the stacking order, top first');
assert.deepEqual(await p.locator('.gsC .gsLy').allTextContents(),['Top layer','Layer 2 of 3','Bottom layer']);
assert.equal(await p.locator('.gsBm').count(),2,'blend choices for the layers drawn over others');
assert.equal(await p.inputValue('.gsC[data-k="L1"] .gsBm'),'2');
assert.equal(await p.locator('.gsW.warn').count(),0,'deliberate layering is not a warning');
// The Result row: the stripe blends (Add) with the background, the badge covers both.
const res=await p.evaluate(()=>gsResult().map(r=>[r.a,r.b,r.t&&gsName(r.t),r.mix&&gsName(r.mix)]));
assert.deepEqual(res,[[0,10,'Background',null],[10,20,'Stripe','Background'],[20,25,'Badge',null],[25,35,'Stripe','Background'],[35,45,'Background',null]]);
// Blend mode applies at once.
await p.selectOption('.gsC[data-k="L1"] .gsBm','10');await p.waitForTimeout(200);
assert.equal(dev.state.seg[1].bm,10);
// Reorder: send the badge to the bottom. It's hidden there, which is worth a warning.
await p.click('.gsC[data-k="L2"] [data-a=more]');await p.locator('#gsAct .gsMi',{hasText:'Send to back'}).click();
assert.deepEqual(await names(),['Stripe','Background','Badge']);
assert.match(await p.textContent('#gsWarn'),/Badge is completely covered/);
assert.match(await p.textContent('#gsChg'),/1 change not applied/);
assert.equal(dev.state.seg[2].n,'Badge','nothing is sent before Apply');
// Up one layer with the card button; then Apply moves each look to its new id.
await p.click('.gsC[data-k="L2"] [data-a=up]');
assert.deepEqual(await names(),['Stripe','Badge','Background']);
assert.doesNotMatch(await p.textContent('#gsWarn'),/covered/,'the stripe blends, so the badge shows through');
dev.log.length=0;await p.click('[data-a=apply]');await p.waitForTimeout(400);
assert.deepEqual(dev.state.seg.map(s=>[s.id,s.n,s.start,s.stop,s.fx,s.pal,s.sx,s.bm,s.col[0][0],s.sel]),
  [[0,'Background',0,45,9,2,10,0,1,false],[1,'Badge',20,25,92,0,30,0,3,false],[2,'Stripe',10,35,66,1,20,10,2,true]]);
assert.equal(dev.state.mainseg,2,'the main segment follows its look');
assert.match(await p.textContent('#gsChg'),/No changes/);
assert.deepEqual(await names(),['Stripe','Badge','Background']);
// Undo of a reorder before Apply restores the order.
await p.click('.gsC[data-k="L2"] [data-a=down]');
assert.deepEqual(await names(),['Badge','Stripe','Background']);
await p.click('[data-a=undo]');
assert.deepEqual(await names(),['Stripe','Badge','Background']);
assert.match(await p.textContent('#gsChg'),/No changes/);

// Card grip: drag the Background card onto the top card; the lanes follow.
await p.setViewportSize({width:390,height:1600});await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(200);
const grip=async(k)=>p.locator(`.gsC[data-k="${k}"] .gsGrip`).boundingBox();
const center=b=>[b.x+b.width/2,b.y+b.height/2];
let [gx,gy]=center(await grip('L0'));
const topCard=await p.locator('.gsC').first().boundingBox();
await p.mouse.move(gx,gy);await p.mouse.down();
await p.mouse.move(gx,gy-20,{steps:3});
assert.equal(await p.locator('.gsC.gsDrag').count(),1,'the dragged card is lifted');
await p.mouse.move(topCard.x+topCard.width/2,topCard.y+topCard.height/2,{steps:8});await p.mouse.up();
assert.deepEqual(await names(),['Background','Stripe','Badge']);
assert.equal(await p.locator('.gsBlk').first().getAttribute('data-k'),'L0','the top lane follows');
assert.equal(await p.locator('.gsC.gsDrag').count(),0);
assert.match(await p.textContent('#gsChg'),/1 change not applied/);
await p.click('[data-a=undo]');
assert.deepEqual(await names(),['Stripe','Badge','Background'],'one undo step for the whole drag');
// The grip also answers the arrow keys.
await p.locator('.gsC[data-k="L1"] .gsGrip').focus();
await p.keyboard.press('ArrowUp');
assert.deepEqual(await names(),['Badge','Stripe','Background']);
assert.equal(await p.evaluate(()=>document.activeElement.closest('.gsC')?.dataset.k),'L1','focus stays on the grip');
await p.keyboard.press('ArrowDown');
assert.deepEqual(await names(),['Stripe','Badge','Background']);
assert.match(await p.textContent('#gsChg'),/No changes/);
// A lane dragged up or down changes its layer; sideways still moves it.
await p.click('.gsC[data-k="L0"]');await p.waitForTimeout(400);
await p.locator('#gsView').scrollIntoViewIfNeeded();await p.waitForTimeout(500);
const bg=await p.locator('.gsBlk[data-k="L0"]').boundingBox(),st=await p.locator('.gsBlk[data-k="L2"]').boundingBox();
await p.mouse.move(bg.x+30,bg.y+bg.height/2);await p.mouse.down();
await p.mouse.move(bg.x+31,st.y+st.height/2,{steps:6});
assert.match(await p.evaluate(()=>document.querySelector('#gsTrack .gsBub')?.textContent),/Top layer|Layer 2 of 3/);
await p.mouse.move(bg.x+31,st.y-10,{steps:4});
await p.mouse.up();
assert.deepEqual(await names(),['Background','Stripe','Badge']);
assert.deepEqual(await p.evaluate(()=>[gsItem('L0').start,gsItem('L0').stop]),[0,45],'a vertical drag does not move it sideways');
await p.click('[data-a=undo]');
assert.deepEqual(await names(),['Stripe','Badge','Background']);
await p.setViewportSize({width:390,height:844});

// Moving: drag the selected segment's middle; it keeps its length and snaps to edges.
await p.click('.gsC[data-k="L1"]');await p.waitForTimeout(400);
await p.locator('#gsView').scrollIntoViewIfNeeded();await p.waitForTimeout(500);
const lane=await p.locator('.gsBlk[data-k="L1"]').boundingBox(),trk=await p.locator('#gsTrack').boundingBox();
await p.mouse.move(lane.x+lane.width/2,lane.y+lane.height/2);await p.mouse.down();
await p.mouse.move(lane.x+lane.width/2+trk.width*8/45,lane.y+lane.height/2,{steps:6});
assert.match(await p.textContent('.gsBub'),/LED \d+–\d+/);
await p.mouse.up();
let badge=await p.evaluate(()=>{let t=gsItem('L1');return [t.start,t.stop]});
assert.equal(badge[1]-badge[0],5,'moving keeps the length');
assert(badge[0]>=27&&badge[0]<=30,'moved about 8 LEDs, snapping near the stripe end: '+badge);
// Arrow keys nudge the focused segment; Shift moves by 10.
await p.locator('.gsBlk[data-k="L1"]').focus();
await p.keyboard.press('ArrowLeft');
assert.equal(await p.evaluate(()=>gsItem('L1').start),badge[0]-1);
await p.keyboard.press('Shift+ArrowRight');
assert.equal(await p.evaluate(()=>gsItem('L1').start),badge[0]+9);
await p.keyboard.press('Shift+ArrowRight');
assert.equal(await p.evaluate(()=>gsItem('L1').stop),45,'stops at the strip end');
// A lane's edge resizes only that segment.
await p.click('[data-a=discard]');
await p.locator('.gsE[data-k="L0"][data-f="stop"]').focus();await p.keyboard.press('ArrowLeft');
assert.deepEqual(await p.evaluate(()=>[gsItem('L0').stop,gsItem('L2').start]),[44,10]);
await p.click('[data-a=undo]');
// Move to start / end / center and Make side by side.
await p.click('.gsC[data-k="L1"] [data-a=more]');await p.locator('#gsAct .gsMi',{hasText:'Move to end'}).click();
assert.deepEqual(await p.evaluate(()=>[gsItem('L1').start,gsItem('L1').stop]),[40,45]);
await p.click('.gsC[data-k="L1"] [data-a=more]');await p.locator('#gsAct .gsMi',{hasText:'Center on strip'}).click();
assert.deepEqual(await p.evaluate(()=>[gsItem('L1').start,gsItem('L1').stop]),[20,25]);
await p.click('.gsC[data-k="L1"] [data-a=more]');await p.locator('#gsAct .gsMi',{hasText:'Make side by side'}).click();
assert.deepEqual((await rows()).map(r=>r.split(' ·')[0]).sort(),['LED 0–19','LED 10–19','LED 20–24','LED 25–34','LED 25–44'].sort());
await p.click('[data-a=discard]');
// The Edit sheet has First LED, Last LED and LEDs.
await p.click('.gsC[data-k="L1"] [data-a=edit]');
assert.deepEqual([await p.inputValue('#gsEs'),await p.inputValue('#gsEe'),await p.inputValue('#gsEl')],['20','24','5']);
await p.fill('#gsEe','29');await p.locator('#gsEe').blur();
assert.equal(await p.inputValue('#gsEl'),'10');
await p.click('#gsEdit [data-x]');await p.click('[data-a=discard]');

// Start over: one segment, as a draft that Undo and Discard can take back.
await p.click('#gsTools [data-a=tools]');await p.locator('#gsAct .gsMi',{hasText:'Start over'}).click();
await p.locator('#gsAct .gsMi',{hasText:'One segment for the whole strip'}).click();
assert.deepEqual(await rows(),[ 'LED 0–44 · 45 LEDs · → Forward']);
assert.equal(await p.textContent('.gsC .gsC1 b'),'Badge','keeps the main (last selected) segment');
await p.click('[data-a=undo]');assert.equal(await p.locator('.gsC').count(),3);
// One per output.
dev.cfgIns=[{start:0,len:20,pin:[16]},{start:20,len:25,pin:[17]}];
await p.click('#gsTools [data-a=tools]');await p.locator('#gsAct .gsMi',{hasText:'Start over'}).click();
await p.locator('#gsAct .gsMi',{hasText:'One segment per LED output'}).click();await p.waitForTimeout(300);
assert.deepEqual((await rows()).map(r=>r.split(' ·')[0]),['LED 0–19','LED 20–44']);
await p.click('[data-a=apply]');await p.waitForTimeout(400);
assert.deepEqual(dev.state.seg.map(s=>[s.id,s.n,s.start,s.stop]),[[0,'Output 1',0,20],[1,'Output 2',20,45]]);
// Reset looks applies at once after a confirmation.
dev.state.seg[1].bm=5;dev.state.seg[1].on=false;
await p.evaluate(()=>requestJson());await p.waitForTimeout(300);
await p.click('#gsTools [data-a=tools]');await p.locator('#gsAct .gsMi',{hasText:'Start over'}).click();
await p.locator('#gsAct .gsMi',{hasText:'Keep the layout'}).click();
await p.locator('#gsAct .gsMi',{hasText:'Reset 2 segments'}).click();await p.waitForTimeout(300);
assert.deepEqual(dev.state.seg.map(s=>[s.on,s.bm,s.bri,s.fx]),[[true,0,255,dev.state.seg[0].fx],[true,0,255,dev.state.seg[0].fx]]);

// Preview: the layers composed with their own colors, blend modes and opacity.
const solid=(id,start,stop,n,col,o)=>({...dev.state.seg[0],id,start,stop,len:stop-start,n,fx:0,pal:0,sx:128,on:true,bri:255,bm:0,grp:1,spc:0,rev:false,mi:false,sel:id===0,col:[col,[0,0,0],[0,0,0]],...o});
dev.state.seg=[solid(0,0,45,'Red',[255,0,0]),solid(1,10,30,'Blue',[0,0,255],{bm:2}),solid(2,20,25,'Green',[0,255,0],{bri:128}),solid(3,40,45,'Hidden',[255,255,255],{on:false})];
dev.state.mainseg=0;dev.state.on=true;
await p.evaluate(()=>requestJson());await p.waitForTimeout(400);
const px=await p.evaluate(()=>gsCompose(0).map(c=>c.map(Math.round)));
assert.deepEqual(px[5],[255,0,0],'bottom layer alone');
assert.deepEqual(px[15],[255,0,255],'Add mixes red and blue');
assert.deepEqual(px[22],[127,128,127],'half opacity green over magenta');
assert.deepEqual(px[42],[255,0,0],'a segment that is off shows what is below');
// Changing the blend mode changes the preview at once.
await p.selectOption('.gsC[data-k="L1"] .gsBm','9');await p.waitForTimeout(300);
assert.deepEqual(await p.evaluate(()=>gsCompose(0)[15].map(Math.round)),[0,0,0],'Darken of red and blue');
// Unapplied changes show in the preview: moving the green layer.
await p.locator('.gsBlk[data-k="L2"]').focus();await p.keyboard.press('Shift+ArrowRight');
assert.deepEqual(await p.evaluate(()=>[gsCompose(0)[22].map(Math.round),gsCompose(0)[32].map(Math.round)]),[[0,0,0],[127,128,0]]);
assert.match(await p.textContent('#gsPvN'),/not applied/);
assert(await p.evaluate(()=>{let c=gId('gsPv'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=3;i<x.length;i+=4)if(x[i])return true;return false}),'the preview canvas is drawn');

// Save as preset: with changes waiting, apply them first, then the save sheet opens.
await p.click('#gsSaveP');
await p.locator('#gsAct .gsMi',{hasText:'Apply changes, then save'}).click();
await p.locator('#gdSave[open]').waitFor();
assert.equal(dev.state.seg.find(s=>s.n==='Green').start,30,'applied before saving');
await p.fill('#gdSaveN','Layered test');
dev.log.length=0;
await p.click('#gdSave .gdSaveGo');await p.waitForTimeout(300);
const save=dev.log.find(b=>b.psave);
assert(save&&save.n==='Layered test'&&save.sb===true,'saves with the segment layout');
// Without changes it opens straight away.
await p.click('#gsSaveP');await p.locator('#gdSave[open]').waitFor();
await p.click('#gdSave [data-x]');

// Effects from Segments: the picker changes only the chosen segments and stays on this tab.
dev.state.seg=[solid(0,0,15,'Left',[255,0,0],{sel:true}),solid(1,15,30,'Middle',[0,255,0],{sel:false}),solid(2,30,45,'Right',[0,0,255],{sel:false})];
dev.state.mainseg=0;
await p.evaluate(()=>requestJson());await p.waitForTimeout(400);
await p.click('.gsC[data-k="L1"] .gsFxB');
await p.locator('#gsFx[open]').waitFor();
assert.match(await p.textContent('#gsFx .sheeth span'),/Effect · Middle/);
assert.equal(await p.textContent('#gsFxNm'),'Solid');
assert.equal(await p.locator('#gsFxList [aria-selected=true]').getAttribute('data-fx'),'0');
await p.fill('#gsFxQ','rainb');
const found=await p.locator('#gsFxList .gsFxI > span:not(.gdBadges)').allTextContents();
assert(found.length>=2&&found.every(n=>/rainb/i.test(n)),'search: '+found);
assert((await p.locator('#gsFxList .gsFxI').count())>=2);
dev.log.length=0;
await p.locator('#gsFxList .gsFxI',{hasText:/^Rainbow$/}).first().click();await p.waitForTimeout(300);
assert.deepEqual(dev.state.seg.map(s=>s.fx),[0,9,0],'only the middle segment changes');
assert.deepEqual(dev.state.seg.map(s=>s.sel),[true,false,false],'WLED selection is untouched');
assert.equal(dev.log.at(-1).seg[0].id,1);
assert.equal(await p.textContent('#gsFxNm'),'Rainbow');
assert(await p.locator('#Segments').isVisible(),'still on Segments');
// Speed and the palette apply to that segment too.
await p.locator('#gsFx_sx').fill('200');await p.locator('#gsFx_sx').dispatchEvent('change');await p.waitForTimeout(200);
assert.equal(dev.state.seg[1].sx,200);
await p.selectOption('#gsFxAdj select','2');await p.waitForTimeout(200);
assert.equal(dev.state.seg[1].pal,2);
assert.deepEqual([dev.state.seg[0].sx,dev.state.seg[0].pal],[128,0]);
await p.click('#gsFx [data-x]');
assert.match(await p.textContent('.gsC[data-k="L1"] .gsFxB'),/Rainbow/);
// From Edit, the Effect button opens the same picker.
await p.click('.gsC[data-k="L2"] [data-a=edit]');await p.click('#gsEdit [data-e=fx]');
await p.locator('#gsFx[open]').waitFor();
assert.match(await p.textContent('#gsFx .sheeth span'),/Right/);
await p.click('#gsFx [data-x]');await p.click('#gsEdit [data-x]');
// Bulk: one effect for every selected segment.
await p.click('#gsTools [data-a=bulk]');await p.click('[data-a="s:odd"]');await p.click('[data-a="b:fx"]');
await p.locator('#gsFx[open]').waitFor();
assert.match(await p.textContent('#gsFx .sheeth span'),/2 segments/);
await p.click('#gsFxCats [data-c=""]');
await p.locator('#gsFxList .gsFxI',{hasText:/^Breathe$/}).click();await p.waitForTimeout(300);
assert.deepEqual(dev.state.seg.map(s=>s.fx),[2,9,2],'Left and Right get Breathe');
await p.click('#gsFx [data-x]');await p.click('#gsTools [data-a=bulk]');
// A segment that isn't applied yet can't take an effect.
await p.click('#gsTools [data-a=add]').catch(()=>{});
const fresh=await p.evaluate(()=>{let t=gs.draft.find(t=>t.id==null);return t&&t.k});
if(fresh){await p.evaluate(k=>gsFxOpen([k]),fresh);assert.equal(await p.locator('#gsFx[open]').count(),0);await p.click('[data-a=discard]')}

// A matrix keeps the classic 2D editor.
dev.info.leds.matrix={w:5,h:9};await p.evaluate(()=>requestJson());await p.waitForTimeout(300);
assert.equal(await p.locator('#gsb').isVisible(),false);
assert.equal(await p.locator('#segcont').isVisible(),true);
assert.deepEqual(errors,[]);
console.log('Segment builder checks passed');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
