// Switch the GlowDeck page between simulated controllers.
// Usage: node tests/controllers.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
if(process.argv[2])process.env.GD_WLED=process.argv[2];
const {makeDevice,serve}=require('./segments.cjs');

const HOME='wled.local',PORCH='192.168.1.60',SHED='192.168.1.61',DEAD='192.168.1.62';
function device(name,ip,count,fx){
  const dev=makeDevice(count);
  Object.assign(dev.info,{name,ip,mac:ip.replace(/\D/g,'').padStart(12,'0')});
  if(fx)dev.fx=fx;
  dev.hits=[];
  return dev;
}
const home=device('Living room','192.168.1.50',45);
home.nodes=[{name:'Porch',type:32|0x80,ip:PORCH,age:0,vid:2412010}];
home.presets={0:{},1:{n:'Home preset',on:true}};
const porch=device('Porch',PORCH,30,['Solid','Blink','Porch Glow']);
porch.presets={0:{},4:{n:'Porch preset',on:true}};
const shed=device('Shed',SHED,12);
const hosts={[HOME]:home,[PORCH]:porch,[SHED]:shed};

(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,headless:true});
let code=0;
try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const p=await ctx.newPage();
  p.setDefaultTimeout(10000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
  await p.route('**/*',async route=>{
    const u=new URL(route.request().url()),dev=hosts[u.host];
    if(!dev)return route.abort();
    if(dev.down)return route.abort();
    if(dev.hold&&u.pathname==='/json/si')await dev.hold;
    // A stand-in Sports page that records what the app sends it.
    if(u.pathname==='/sports')return route.fulfill({contentType:'text/html',body:'<script>window.got=[];addEventListener("message",e=>got.push(e.data))</script>Sports on '+dev.info.name});
    if(route.request().method()!=='OPTIONS')dev.hits.push(route.request().method()+' '+u.pathname);
    return serve(route,dev);
  });
  const name=()=>p.textContent('#namelabel');
  const fxNames=()=>p.$$eval('#fxlist .lstI[data-id] .lstIname',e=>e.map(x=>x.textContent.trim()));
  const openPicker=async()=>{await p.click('#controller');await p.waitForSelector('#kn .gdNd');};

  await p.goto(`http://${HOME}/`);
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Living room');
  await p.waitForSelector('#pcont .pres');
  assert.match(await p.textContent('#pcont'),/Home preset/);
  assert.equal(await p.isVisible('#gdBack'),false,'no Home button while on Home');

  // The picker lists Home and the controllers WLED discovered.
  await openPicker();
  await p.waitForSelector('#kn .gdNdGo[data-host="'+PORCH+'"]');
  const rows=await p.$$eval('#kn .gdNdGo b',e=>e.map(x=>x.textContent));
  assert.deepEqual(rows,['Living room','Porch']);
  assert.equal(await p.getAttribute('#kn .gdNdGo[data-host=""]','aria-current'),'true');

  // Switch: every request now goes to the Porch, with its own effects and presets.
  for(const d of Object.values(hosts))d.hits.length=0;
  await p.click(`#kn .gdNdGo[data-host="${PORCH}"]`);
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Porch');
  await p.waitForFunction(()=>/Porch preset/.test(document.getElementById('pcont').textContent));
  assert.ok((await fxNames()).some(n=>n.includes('Porch Glow')),'Porch effects listed');
  assert.ok(!(await p.textContent('#pcont')).includes('Home preset'));
  assert.equal(await p.textContent('#gdHostL'),PORCH);
  assert.equal(await p.isVisible('#gdBack'),true);
  assert.match(await p.textContent('#leds'),/30 LEDs/);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('gdCtrl')),PORCH);

  // A change goes to the Porch only.
  home.log.length=0;porch.log.length=0;
  await p.evaluate(()=>togglePower());
  await p.waitForFunction(()=>true);await p.waitForTimeout(300);
  assert.equal(porch.log.length,1,'power sent to the Porch');
  assert.equal(home.log.length,0,'Home untouched');
  assert.equal(porch.state.on,false);
  assert.ok(!home.hits.some(h=>!h.endsWith('/json/nodes')),'no lighting requests to Home: '+home.hits);

  // Cached presets and favorites are stored per controller.
  await p.evaluate(()=>gdStore('fav',[2]));
  assert.equal(await p.evaluate(()=>localStorage.getItem('gdfav@192.168.1.60')),'[2]');
  assert.equal(await p.evaluate(()=>localStorage.getItem('gdfav')),null);

  // Reloading the tab keeps the Porch.
  await p.reload();
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Porch');

  // Manual controllers: invalid input, unreachable host, then a working one.
  await openPicker();
  await p.fill('#gdAddIp','not a host!');await p.click('#gdAdd button');
  await p.waitForFunction(()=>/Enter an IP address/.test(document.getElementById('toast').textContent));
  await p.fill('#gdAddIp',DEAD);await p.click('#gdAdd button');
  await p.waitForFunction(()=>/Could not add/.test(document.getElementById('toast').textContent));
  await p.fill('#gdAddIp','http://'+SHED+'/');await p.click('#gdAdd button');
  await p.waitForSelector(`#kn .gdNdGo[data-host="${SHED}"]`);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('gdCtrls'))),[SHED]);
  await p.click(`#kn .gdNdGo[data-host="${SHED}"]`);
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Shed');
  assert.match(await p.textContent('#leds'),/12 LEDs/);

  // Back to Home from the header while a reply from the Shed is still on its way:
  // the late reply must not overwrite Home.
  let release;shed.hold=new Promise(r=>release=r);
  await p.evaluate(()=>{requestJson()});
  await p.click('#gdBack');
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Living room');
  shed.hold=null;release();await p.waitForTimeout(400);
  assert.equal(await name(),'Living room','late Shed reply ignored');
  assert.match(await p.textContent('#leds'),/45 LEDs/);
  await p.waitForFunction(()=>/Home preset/.test(document.getElementById('pcont').textContent));
  assert.equal(await p.isVisible('#gdBack'),false);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('gdCtrl')),null);
  assert.equal(await p.evaluate(()=>localStorage.getItem('gdfav')),null,'Home favorites untouched');

  // Remove the manual entry.
  await openPicker();
  await p.click(`#kn .gdNdX[data-rm="${SHED}"]`);
  await p.waitForFunction(h=>!document.querySelector(`#kn .gdNdGo[data-host="${h}"]`),SHED);

  // A stored controller that no longer answers falls back to Home.
  await p.evaluate(h=>sessionStorage.setItem('gdCtrl',h),DEAD);
  await p.reload();
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Living room');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('gdCtrl')),null);

  // The Sports tab follows the chosen controller.
  home.info.glowdeck={version:'2.10.16',nodes:[{ip:PORCH}],armed:true,active:'matchup'};
  const frame=()=>p.$eval('#gdPanel iframe',f=>f.src).catch(()=>null);
  const bar=()=>p.$eval('#gdSportsBar',b=>b.textContent).catch(()=>null);
  const go=async(h,label)=>{await p.evaluate(h=>gdSwitch(h),h);await p.waitForFunction(n=>document.getElementById('namelabel').textContent===n,label);};
  await p.evaluate(()=>openTab(4));
  await p.waitForSelector('#gdPanel iframe');
  assert.match(await frame(),/^http:\/\/wled\.local\/sports\?theme=/);
  assert.equal(await bar(),null,'no context bar on Home');

  // A plain WLED light that Home already sends its game to.
  await go(PORCH,'Porch');
  await p.waitForFunction(()=>/shows/.test(document.getElementById('gdSportsBar')?.textContent));
  assert.match(await bar(),/Porch shows Living room’s game/);
  const shot=n=>process.env.GD_SHOT&&p.screenshot({path:process.env.GD_SHOT+'/sports-'+n+'.png'});
  await shot('follows');
  assert.match(await frame(),/^http:\/\/wled\.local\/sports/,'still Home’s Sports');
  assert.ok(await p.isVisible('#gdSportsBar button[data-a="home"]'));

  // A plain WLED light Home does not know: offer to add it.
  await p.evaluate(h=>{gdSetManual([h]);},SHED);
  await go(SHED,'Shed');
  await p.waitForFunction(()=>/doesn’t run/.test(document.getElementById('gdSportsBar')?.textContent));
  const sf=p.frames().find(f=>f.url().startsWith('http://wled.local/sports'));
  await sf.waitForFunction(()=>document.readyState==='complete');
  await shot('add');
  await p.click('#gdSportsBar button[data-a="add"]');
  await sf.waitForFunction(()=>got.some(m=>m.gdAddLight));
  assert.deepEqual((await sf.evaluate(()=>got.find(m=>m.gdAddLight))).gdAddLight,{ip:SHED,name:'Shed'});
  const top=await p.$eval('#gdSportsBar',b=>b.getBoundingClientRect().bottom);
  assert.ok(Math.abs(await p.$eval('#gdPanel iframe',f=>f.getBoundingClientRect().top)-top)<1,'frame starts below the bar');

  // A GlowDeck controller opens its own Sports page; both running is flagged.
  porch.info.glowdeck={version:'2.10.10',armed:true};
  await go(PORCH,'Porch');
  await p.waitForFunction(()=>/Sports on/.test(document.getElementById('gdSportsBar')?.textContent));
  assert.match(await frame(),/^http:\/\/192\.168\.1\.60\/sports\?theme=/);
  assert.match(await bar(),/take turns/);
  await shot('conflict');
  assert.equal(await p.getAttribute('#gdSportsBar','class'),'bad');
  // The theme goes to the frame's own origin.
  const pf=p.frames().find(f=>f.url().startsWith('http://192.168.1.60/sports'));
  await pf.waitForFunction(()=>document.readyState==='complete');
  await p.evaluate(()=>cTheme(false));
  await pf.waitForFunction(()=>got.some(m=>m.gdTheme));
  porch.info.glowdeck.armed=false;
  await p.evaluate(()=>gdSports());
  await p.waitForFunction(()=>/Update/.test(document.getElementById('gdSportsBar')?.textContent));
  assert.match(await bar(),/GlowDeck 2\.10\.10.*2\.10\.16/);

  // An unreachable controller says so instead of showing a blank page.
  porch.down=true;
  await p.evaluate(()=>gdSports());
  await p.waitForFunction(()=>/Can’t reach/.test(document.getElementById('gdSportsBar')?.textContent),null,{timeout:8000});
  assert.equal(await frame(),null);
  await shot('unreachable');
  porch.down=false;
  await p.click('#gdSportsBar button[data-a="retry"]');
  await p.waitForFunction(()=>document.querySelector('#gdPanel iframe'));
  await p.click('#gdSportsBar button[data-a="home"]');
  await p.waitForFunction(()=>document.getElementById('namelabel').textContent==='Living room');
  await p.waitForFunction(()=>!document.getElementById('gdSportsBar'));
  assert.match(await frame(),/^http:\/\/wled\.local\/sports/);

  assert.deepEqual(errors,[]);
  console.log('controller switching: ok');
}catch(e){console.error(e);code=1}
await browser.close();process.exit(code);
})();
