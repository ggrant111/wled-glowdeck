// Drives the GlowDeck main page (web/app/index.htm) against a simulated WLED controller.
// Usage: node tests/app.cjs [screenshot-dir]
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../web/app/index.htm'),'utf8');
const shots=process.argv[2];
const EFF=['Solid','Blink','Breathe','Wipe','RSVD','Rainbow','Fire 2012','Plasma','Matrix','Juggle','Ripple','Akemi'];
const FXD=['','!,Duty cycle;!,!;!;01','!;!,!;!;01','!,!;!,!;!','','!,Size;;!;01','Cooling,Spark rate,,,Boost;;!;1;sx=64,ix=160,m12=1','Phase,!;!;!;1','!,Spawn speed,Trail,,,Custom color;Spawn,Trail;;2','Trail;;!;01','!,Wave #,Blur,,,,Overlay;,!;!;12','Color speed,Dance;Head palette,Arms & Legs,Eyes & Mouth;Skin palette;1f'];
const PALN=['Default','* Random Cycle','* Color 1','* Colors 1&2','* Color Gradient','* Colors Only','Party','Cloud','Lava','Ocean','Forest','Rainbow','Sunset'];
const palx={m:0,p:{0:[[0,85,0,171],[255,255,0,0]],1:['r','r','r','r'],2:['c1'],3:['c1','c1','c2','c2'],4:['c3','c2','c1'],5:['c1','c2','c3'],6:[[0,85,0,171],[128,255,0,0],[255,170,0,85]],7:[[0,0,0,255],[255,255,255,255]],8:[[0,0,0,0],[128,255,0,0],[255,255,255,0]],9:[[0,0,30,80],[255,0,190,255]],10:[[0,0,60,0],[255,140,255,90]],11:[[0,255,0,0],[85,0,255,0],[170,0,0,255],[255,255,0,0]],12:[[0,120,0,0],[120,255,90,0],[255,0,0,40]],255:[[0,255,0,128],[255,0,255,255]]}};
const seg=(id,start,stop,o={})=>Object.assign({id,start,stop,len:stop-start,grp:1,spc:0,of:0,on:true,frz:false,bri:255,cct:127,set:0,lc:1,n:'',col:[[255,140,40],[0,0,0],[0,0,0]],fx:0,sx:128,ix:128,pal:0,c1:128,c2:128,c3:16,sel:false,rev:false,mi:false,o1:false,o2:false,o3:false,si:0,m12:0,bm:0},o);
const state={on:true,bri:180,transition:7,ps:-1,pl:-1,nl:{on:false,dur:60,mode:1,tbri:0,rem:-1},udpn:{send:false,recv:true,sgrp:1,rgrp:1},lor:0,mainseg:0,
 seg:[seg(0,0,60,{sel:true,n:'Shelf',col:[[255,90,30],[0,30,80],[0,0,0]]}),seg(1,60,120,{col:[[40,120,255],[0,0,0],[0,0,0]],fx:5})]};
const info={ver:'17.0.0-devV5',vid:2601010,name:'Living Room',leds:{count:150,pwr:820,fps:42,maxpwr:5000,maxseg:16,lc:1,seglc:[1,1]},str:false,udpport:21324,live:false,lm:'',lip:'',ws:-1,fxcount:EFF.length,palcount:PALN.length,cpalcount:1,ndc:2,arch:'esp32',core:'v5',freeheap:142000,uptime:93784,ip:'192.168.1.50',mac:'a0b1c2d3e4f5',wifi:{signal:78,rssi:-61},fs:{u:96,t:960}};
let presets={0:{},1:{n:'Movie night',ql:'🎬'},2:{n:'Bright white'},4:{n:'Party mix',playlist:{ps:[1,2]}}};
const posts=[];
function apply(b){
 for(const k of ['on','bri','ps','lor'])if(k in b)state[k]=b[k];
 if(b.nl)Object.assign(state.nl,b.nl);
 if(b.udpn)Object.assign(state.udpn,b.udpn);
 if(b.seg){
  const list=Array.isArray(b.seg)?b.seg:[b.seg];
  for(const s of list){
   if(s.id==null){for(const x of state.seg.filter(x=>x.sel))Object.assign(x,s,{id:x.id});continue}
   let x=state.seg.find(x=>x.id===s.id);
   if(s.stop===0){state.seg=state.seg.filter(y=>y.id!==s.id);continue}
   if(!x){x=seg(s.id,s.start??0,s.stop??150);state.seg.push(x)}
   Object.assign(x,s);x.len=x.stop-x.start;
  }
 }
 if(b.psave){presets[b.psave]={n:b.n,...(b.ql&&{ql:b.ql})};state.ps=b.psave}
 if(b.pdel)delete presets[b.pdel];
}
(async()=>{
 const browser=await chromium.launch();
 const errors=[];
 async function page(vp){
  const p=await browser.newPage({viewport:vp,deviceScaleFactor:shots?2:1});
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text())});
  p.on('dialog',d=>d.accept());
  await p.route('**/*',async r=>{
   const q=r.request(),u=new URL(q.url());
   if(u.origin!=='http://wled.test')return r.abort();
   const j=b=>r.fulfill({json:b});
   switch(u.pathname){
    case '/':return r.fulfill({body:html,contentType:'text/html'});
    case '/json':return j({state,info,effects:EFF,palettes:PALN});
    case '/json/si':return j({state,info});
    case '/json/fxdata':return j(FXD);
    case '/json/palx':return j(palx);
    case '/json/live':return j({leds:Array.from({length:150},(_,i)=>(['FF5A1E','2878FF','00C060'][i/50|0])),n:1});
    case '/json/nodes':return j({nodes:[{name:'Porch',ip:'192.168.1.23',type:32,age:2,vid:1}]});
    case '/presets.json':return j(presets);
    case '/json/state':{const b=JSON.parse(q.postData());posts.push(b);apply(b);return j(b.v?{state,info}:{success:true})}
   }
   return r.fulfill({status:404,body:'nope'});
  });
  await p.goto('http://wled.test/');
  await p.locator('#boot.gone').waitFor({state:'attached'});
  return p;
 }
 const last=()=>posts[posts.length-1];
 const waitPost=async(p,fn)=>{await p.waitForFunction(()=>true);for(let i=0;i<40;i++){const hit=posts.find(fn);if(hit)return hit;await p.waitForTimeout(50)}throw Error('No matching request')};

 const p=await page({width:390,height:844});
 assert.equal(await p.textContent('#devname'),'Living Room');
 assert.equal(await p.textContent('#briOut'),'71%');
 await p.waitForFunction(()=>document.querySelectorAll('#quick .chip').length===1);
 if(shots)await p.screenshot({path:shots+'/phone-color.png'});

 // power and brightness
 await p.click('#power');
 assert.equal((await waitPost(p,b=>b.on===false)).on,false);
 assert.equal(await p.textContent('#briOut'),'Off');
 await p.locator('#bri').fill('255');
 await waitPost(p,b=>b.bri===255&&b.on===true);
 assert.equal(await p.textContent('#briOut'),'100%');

 // color wheel → selected segments only (seg object without id)
 const box=await p.locator('#wheel').boundingBox();
 await p.mouse.click(box.x+box.width-12,box.y+box.height/2);
 const c=await waitPost(p,b=>b.seg&&!Array.isArray(b.seg)&&b.seg.col);
 assert.ok(c.seg.col[0][0]>200&&c.seg.col[0][2]<80,'right edge of wheel is red: '+c.seg.col[0]);
 await p.fill('#hex','#00ff88');await p.click('#hexSet');
 await waitPost(p,b=>b.seg&&b.seg.col&&b.seg.col[0][1]===255&&b.seg.col[0][2]===136);

 // effects: reserved entries hidden, metadata drives sliders and color slots
 await p.click('#tabs [data-p=fx]');
 assert.equal(await p.locator('#fxList .item:not([hidden])').count(),EFF.length-1);
 await p.fill('#fxSearch','mat');
 assert.equal(await p.locator('#fxList .item:not([hidden])').count(),2,'Matrix and the current effect');
 await p.click('#fxList .item[data-id="8"]');
 await waitPost(p,b=>b.seg&&b.seg.fx===8&&b.seg.fxdef);
 await p.waitForFunction(()=>document.getElementById('fxName').textContent==='Matrix');
 assert.deepEqual(await p.$$eval('#fxSliders label',l=>l.map(e=>e.textContent)),['Speed','Spawn speed','Trail']);
 assert.deepEqual(await p.$$eval('#fxopts label span',l=>l.map(e=>e.textContent)),['Custom color']);
 await p.locator('#fx_ix').fill('40');
 await waitPost(p,b=>b.seg&&b.seg.ix===40);
 await p.check('#fx_o1');
 await waitPost(p,b=>b.seg&&b.seg.o1===true);
 assert.deepEqual(await p.$$eval('#slots .slot',l=>l.map(e=>e.textContent)),['Spawn','Trail']);
 await p.fill('#fxSearch','');
 await p.click('.filters [data-f="2"]');
 assert.deepEqual(await p.$$eval('#fxList .item:not([hidden]) .nm',l=>l.map(e=>e.textContent)).then(a=>a.sort()),['Matrix','Ripple']);
 await p.click('.filters [data-f=""]');
 if(shots)await p.screenshot({path:shots+'/phone-effects.png'});

 // palettes: Matrix has no palette → note shown; switch effect then choose palette
 await p.click('#tabs [data-p=pal]');
 assert.equal(await p.isVisible('#palnote'),true);
 await p.click('#tabs [data-p=fx]');
 await p.click('#fxList .item[data-id="7"]');
 await p.click('#tabs [data-p=pal]');
 assert.equal(await p.isVisible('#palnote'),false);
 assert.equal(await p.locator('#pals .pal').count(),PALN.length+1);
 await p.click('#pals .pal[data-id="8"]');
 await waitPost(p,b=>b.seg&&b.seg.pal===8);
 if(shots)await p.screenshot({path:shots+'/phone-palettes.png'});

 // segments: select only, power, add, edit, delete
 await p.click('#tabs [data-p=seg]');
 assert.equal(await p.locator('#segList .seg').count(),2);
 await p.locator('#segList .seg').nth(1).locator('.who').click();
 await waitPost(p,b=>Array.isArray(b.seg)&&b.seg.length===2&&b.seg[1].sel===true&&b.seg[0].sel===false);
 assert.equal(await p.textContent('#segScope'),'Segment 1');
 await p.click('#segAdd');
 const add=await waitPost(p,b=>Array.isArray(b.seg)&&b.seg[0].id===2);
 assert.deepEqual([add.seg[0].start,add.seg[0].stop],[120,150]);
 await p.waitForFunction(()=>document.querySelectorAll('#segList .seg').length===3);
 const ed=p.locator('#segList .seg').nth(2);
 await ed.locator('input[type=text]').fill('Desk');
 await ed.locator('input[type=number]').first().fill('125');
 await ed.getByRole('button',{name:'Apply'}).click();
 await waitPost(p,b=>Array.isArray(b.seg)&&b.seg[0].n==='Desk'&&b.seg[0].start===125&&b.seg[0].stop===150);
 if(shots)await p.screenshot({path:shots+'/phone-segments.png'});
 await p.locator('#segList .seg').nth(2).getByRole('button',{name:'Delete'}).click();
 await waitPost(p,b=>Array.isArray(b.seg)&&b.seg[0].id===2&&b.seg[0].stop===0);

 // presets: apply, save new, delete
 await p.click('#tabs [data-p=pre]');
 assert.deepEqual(await p.$$eval('#preList .nm',l=>l.map(e=>e.textContent)),['Bright white','Movie night','Party mix']);
 await p.click('#preList .item[data-id="2"]');
 await waitPost(p,b=>b.ps===2);
 await p.waitForFunction(()=>document.querySelector('#preList [data-id="2"]').getAttribute('aria-pressed')==='true');
 await p.click('#preNew');
 assert.equal(await p.inputValue('#saveId'),'3');
 await p.fill('#saveName','Game day');
 await p.click('#saveGo');
 await waitPost(p,b=>b.psave===3&&b.n==='Game day'&&b.ib&&b.sb);
 await p.waitForFunction(()=>[...document.querySelectorAll('#preList .nm')].some(e=>e.textContent==='Game day'));
 if(shots)await p.screenshot({path:shots+'/phone-presets.png'});
 await p.locator('#preList .item[data-id="3"] .more').click();
 await p.click('#saveDel');
 await waitPost(p,b=>b.pdel===3);

 // menu: timer, sync, info, nodes
 await p.click('#menuBtn');
 await p.locator('#nodes .node').waitFor();
 await p.check('#nlOn');
 await waitPost(p,b=>b.nl&&b.nl.on===true&&b.nl.dur===60);
 await p.check('#syncSend');
 await waitPost(p,b=>b.udpn&&b.udpn.send===true);
 if(shots)await p.screenshot({path:shots+'/phone-menu.png'});
 await p.click('#infoBtn');
 assert.ok((await p.textContent('#infoList')).includes('1d 2h 3m'));
 await p.keyboard.press('Escape');

 // live preview uses /json/live when websockets are off
 await p.evaluate(()=>{live.on=true;syncLiveUI();pollLive()});
 await p.waitForFunction(()=>live.px&&live.px.length===150);
 await p.close();

 // wide layout shows every panel at once
 const w=await page({width:1440,height:900});
 for(const id of ['p-color','p-fx','p-pal','p-seg','p-pre'])assert.ok(await w.isVisible('#'+id),id+' visible on desktop');
 assert.equal(await w.isVisible('#tabs'),false);
 if(shots){await w.waitForTimeout(300);await w.screenshot({path:shots+'/desktop.png'})}
 await w.close();
 await browser.close();
 assert.deepEqual(errors,[]);
 console.log('Main page OK:',posts.length,'requests');
})().catch(e=>{console.error(e);process.exit(1)});
