const {chromium}=require('playwright');
const fs=require('fs'),assert=require('assert/strict');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../web/sports.htm'),'utf8');
const info={name:'Hockey room',glowdeck:{version:'2.10.0',team:'UTA',league:'nhl',teamId:0,share:false,order:0,cheer:0,theirs:false,isHome:true,ntfy:'',alerts:3086,alertError:'',alertAge:-1,delay:20,limit:100,presets:Array(12).fill(0),armed:false,testing:false,active:'',held:'',pending:0,feed:'No game',error:'',age:-1,state:'',away:'',home:'',as:-1,hs:-1,period:0,clock:'',inter:false,strength:'',log:[]}};
const g=info.glowdeck;
info.ip='192.168.1.50';
info.leds={count:120};
Object.assign(g,{mask:'255.255.255.0',gw:'192.168.1.1',nodes:[],receiversActive:0,colors:true,temporary:false,identifying:'',segs:0});
const config=()=>Object.fromEntries(['team','league','teamId','delay','limit','presets','nodes','colors','share','order','cheer','segs','ntfy','alerts'].map(k=>[k,g[k]]));
let stored=config();
const porch={ip:'192.168.1.23',name:'Porch',mac:'aabbccdd0023',leds:287};
const matrix={ip:'192.168.1.26',name:'Chromance',mac:'aabbccdd0180',leds:560};
const manual={ip:'192.168.1.24',leds:1440};
function receiver({ip,name,mac,leds},mapped=false){
  // A matrix can have holes in both the logical map and physical output range.
  const count=mapped?5278:leds;
  const ins=mapped?[{start:288,len:272},{start:0,len:256}]:[{start:0,len:leds}];
  return {
    info:{ip,name,mac,ver:'16.0.1',leds:{count,...(mapped&&{matrix:{w:91,h:58}})},
      maps:mapped?[{id:0},{id:1,n:'ledmap1.json'}]:[{id:0}]},
    cfg:{hw:{led:{total:count,ins}},if:{live:{en:true,mso:false,rlm:true,offset:0}}},
    state:{ledmap:mapped?1:0}
  };
}
const peers=new Map([[porch.ip,receiver(porch)],[matrix.ip,receiver(matrix,true)]]);
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,headless:true});
try{
const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Denver',locale:'en-US'});
p.setDefaultTimeout(10000);
const errors=[],writes=[],external=[],reads=[];
const refreshUI=()=>p.evaluate(()=>poll());
const waitValue=(selector,value)=>p.waitForFunction(([s,v])=>document.querySelector(s)?.value===v,[selector,value]);
const waitText=(selector,part)=>p.waitForFunction(([s,v])=>document.querySelector(s)?.textContent.includes(v),[selector,part]);
// Rows open in place. Open them and the team picker, whatever was open before.
const reveal=()=>p.evaluate(()=>{for(const id of ['lights','delaybox','settings','tests'])document.getElementById(id).open=true;document.getElementById('pick').hidden=false});
const ready=()=>p.locator('#start:enabled').waitFor();
const finishTest=async()=>{
  Object.assign(g,{testing:false,identifying:'',active:'',receiversActive:0});
  await refreshUI();
  await ready();
};
let fail=false,scans=0;
p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',async r=>{
 const req=r.request(),u=new URL(req.url());
 if(u.origin!=='http://wled.test'){
   // All traffic is intercepted. Only allow read-only WLED probes to fixtures.
   const device=peers.get(u.hostname),key=u.pathname.match(/^\/json\/(info|cfg|state)$/)?.[1];
   if((device||u.hostname===manual.ip)&&key&&req.method()==='GET'&&u.origin==='http://'+u.hostname){
     reads.push(u.href);
     if(!device)return r.abort();
     return r.fulfill({json:device[key],headers:{'Access-Control-Allow-Origin':'*'}});
   }
   external.push(req.url());return r.abort();
 }
 if(u.pathname==='/sports')return r.fulfill({body:html,contentType:'text/html'});
 if(u.pathname==='/frame')return r.fulfill({body:'<iframe src="/sports" style="width:390px;height:800px"></iframe>',contentType:'text/html'});
 if(fail)return r.abort();
 if(u.pathname==='/json/nodes'){
   scans++;
   const nodes=[...peers.values()].map(({info:{ip,name}})=>({ip,name,age:5}));
   return r.fulfill({json:{nodes:[{name:'Self',ip:info.ip},...nodes]}});
 }
 if(u.pathname==='/json/info'&&req.method()==='GET')return r.fulfill({json:info});
 // Segment 2 is configured but empty, so the Sports settings don't offer it.
 if(u.pathname==='/json/state'&&req.method()==='GET')return r.fulfill({json:{seg:[{id:0,n:'Left',start:0,stop:30},{id:1,start:30,stop:60},{id:2,start:0,stop:0},{id:3,n:'Ring',start:60,stop:120}]}});
 if(u.pathname==='/json/state'&&req.method()==='POST'){
   const cmd=req.postDataJSON().glowdeck;
   writes.push(cmd);
   const {cmd:kind,event,...cfg}=cmd;
   if(kind==='alert'){g.alertAge=0;return r.fulfill({json:{success:true}})}
   if(kind==='identify'){
     Object.assign(g,{testing:true,identifying:cfg.nodes[0].ip,receiversActive:1});
     return r.fulfill({json:{success:true}});
   }
   // The controller clears the ESPN id when an NHL team is chosen.
   Object.assign(g,kind==='revert'?stored:kind==='share'||kind==='order'||kind==='cheer'?cfg:{teamId:0,...cfg});
   delete g.tint;
   if(kind==='save')stored=config();
   g.temporary=JSON.stringify(stored)!==JSON.stringify(config());
   if(kind==='refresh'&&g.team==='UTA'&&!g.armed){
    Object.assign(g,{state:'FUT',feed:'NHL connected',age:3,home:'UTA',away:'CAR',startUTC:'2026-12-18T02:00:00Z',http:200,updating:false});
   }else if(kind==='start'){
    Object.assign(g,{state:'LIVE',feed:'NHL connected',age:5,home:'UTA',away:'CGY',as:1,hs:3,armed:true,active:'power',held:'power',clock:'07:54',period:2,strength:'power',log:[['power','Started',23],['goal','Restored',96],['period','Finished',1203]]});
   }else if(kind==='stop')Object.assign(g,{testing:false,identifying:'',active:'',held:'',armed:false});
   else if(kind==='test')Object.assign(g,{testing:true,active:event});
   if(kind!=='refresh')g.receiversActive=g.active?g.nodes.length:0;
   return r.fulfill({json:{success:true}});
 }
 errors.push(req.url());return r.abort();
});
const shot=async(name)=>{
 await p.evaluate(()=>window.scrollTo(0,0));
 if(process.env.SCREENSHOTS)await p.screenshot({path:path.join(process.env.SCREENSHOTS,'native-ui-'+name+'.png'),fullPage:true});
 const sizes=await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
 console.log(name,sizes);
 assert.equal(sizes[0],sizes[1]);
};
await p.goto('http://wled.test/sports');
await p.locator('#start:enabled').waitFor();
assert.deepEqual(writes.splice(0),[{cmd:'refresh',team:'UTA',league:'nhl'}]);
assert.equal(await p.locator('#away').textContent(),'CAR');
assert.equal(await p.locator('#home').textContent(),'UTA');
assert.equal(await p.locator('#date').textContent(),'Thu, Dec 17');
assert.match(await p.locator('#clock').textContent(),/^7:00\sPM$/);
assert.equal(await p.locator('#sync').isVisible(),false);
assert.equal(await p.locator('#colors').isChecked(),true);
assert.match(await p.locator('#mode').textContent(),/Saved/);
await shot('idle');
await p.reload();
await p.locator('#start:enabled').waitFor();
assert.equal(writes.length,0); // No extra preview when current.
Object.assign(g,{age:-1,state:'',startUTC:'',away:'',home:'',updating:true,feed:'Updating NHL',http:0});
await p.reload();
await p.locator('#start:enabled').waitFor();
assert.equal(writes.length,0); // Existing request.
assert.match(await p.locator('#empty').textContent(),/Checking/);
Object.assign(g,{updating:false,feed:'NHL HTTP error',http:503});
await waitText('#feed','HTTP 503');
assert.equal(await p.locator('#sync').isVisible(),false);
assert.equal(await p.locator('#home').isVisible(),false);
Object.assign(g,{feed:'Waiting for NTP clock sync',http:0});
await p.evaluate(()=>poll());
assert.equal(await p.locator('#sync').isVisible(),true);
Object.assign(g,{age:10,feed:'No game in the next 7 days',http:200});
await p.evaluate(()=>poll());
assert.equal(await p.locator('#sync').isVisible(),false);
assert.match(await p.locator('#empty').textContent(),/No upcoming game/);
Object.assign(g,{http:503,feed:'NHL HTTP error'});
await p.evaluate(()=>poll());
assert.match(await p.locator('#empty').textContent(),/Schedule unavailable/);
assert.equal(writes.length,0);
assert.equal(scans,0);
assert.deepEqual(reads,[]);
Object.assign(g,{state:'FUT',feed:'NHL connected',http:200,age:5,home:'UTA',away:'CAR',startUTC:'2026-12-18T02:00:00Z'});
await refreshUI();
await reveal();
await p.locator('#peers summary').click();
const found=p.locator('#found'),ips=p.locator('#targets input:not([type])'),sizes=p.locator('#targets input[type=number]');
const remove=p.locator('#targets .remove'),identify=p.locator('#targets .identify');
const hints=p.locator('#targets .hint'),use=p.locator('#targets .use'),detect=p.locator('#targets .check');
await p.locator('#found option[value="192.168.1.23"]').waitFor({state:'attached'});
assert.equal(await p.locator('#found option[value="192.168.1.50"]').count(),0);
await found.selectOption(porch.ip);
await waitValue('#targets input[type=number]',String(porch.leds));
assert.equal(await p.locator('#targets b').textContent(),'Porch');
assert.equal(await p.locator('#found option[value="192.168.1.23"]').isDisabled(),true);
assert.doesNotMatch(html,/UDP|streaming|Respect LED Maps/);
assert.equal(reads.some(url=>url.includes(matrix.ip)),false); // Discovery alone is local.
assert.match(await p.locator('#mode').textContent(),/Unsaved/);
// An explicit refresh may suggest a detected length but must never silently
// replace the user's custom length.
await sizes.first().fill('75');
await detect.first().click();
await use.first().waitFor();
assert.equal(await sizes.first().inputValue(),'75');
await use.first().click();
await waitValue('#targets input[type=number]',String(porch.leds));
await found.selectOption(matrix.ip);
await waitValue('#targets > :last-child input[type=number]',String(matrix.leds));
assert.match(await hints.last().textContent(),/91\s*[×x]\s*58/);
assert.match(await hints.last().textContent(),/LED map 1 active/);
assert.match(await hints.last().textContent(),/Native effects/i);
assert.ok(reads.includes('http://'+matrix.ip+'/json/cfg'));
assert.ok(reads.includes('http://'+matrix.ip+'/json/state'));
assert.match(await p.locator('#lineup').textContent(),/Chromance/);
await shot('matrix');
assert.equal(await p.locator('#lineup button').count(),2);
await reveal();
await shot('receivers');
await reveal();
await p.locator('#delay').fill('33');
await identify.last().click();
await p.locator('#stop:enabled').waitFor();
assert.deepEqual(writes.splice(0),[{cmd:'identify',limit:100,nodes:[matrix]}]);
assert.deepEqual(g.nodes,[]);
assert.equal(g.delay,20);
assert.equal(await identify.first().isDisabled(),true);
assert.match(await p.locator('#hold').textContent(),/192\.168\.1\.26/);
assert.doesNotMatch(await p.locator('#sharing').textContent(),/Native effects/);
await finishTest();
assert.equal(await p.locator('#delay').inputValue(),'33');
assert.equal(await sizes.last().inputValue(),'560');
assert.match(await p.locator('#mode').textContent(),/Unsaved/);
await remove.last().click();
assert.doesNotMatch(await p.locator('#lineup').textContent(),/Chromance/);
// A configured non-matrix LED map still merits guidance. If its physical
// outputs cannot be queried, leave the optional value blank.
const custom=peers.get(matrix.ip);
delete custom.info.leds.matrix;
custom.cfg={};
await found.selectOption(matrix.ip);
await waitText('#targets > :last-child .hint','LED map 1 active');
assert.equal(await sizes.last().inputValue(),'');
assert.match(await hints.last().textContent(),/count optional/);
await remove.last().click();
peers.set(matrix.ip,receiver(matrix,true));
await found.selectOption('manual');
assert.equal(await sizes.last().inputValue(),'');
for(const ip of [porch.ip,info.ip,g.gw,'192.168.1.255','192.168.2.20','256.1.1.1']){
  await ips.last().fill(ip);
  await p.locator('#save').click();
  assert.equal(writes.length,0);
}
await ips.last().fill(manual.ip);
await ips.last().blur();
await waitText('#targets > :last-child .hint','manually');
assert.equal(await sizes.last().inputValue(),''); // No implicit fallback to the primary length.
await sizes.last().fill('65535');
await p.locator('#save').click();
assert.equal(writes.length,0);
await sizes.last().fill('1440');
await found.selectOption('manual');
await found.selectOption('manual');
assert.equal(await found.isDisabled(),true);
assert.equal(await p.locator('#count').textContent(),'4/4');
await remove.last().click();
await remove.last().click();
const beforeScan=scans;
await p.locator('#scan').click();
await p.locator('#scan:enabled').waitFor();
assert.equal(scans,beforeScan+1);
await p.evaluate(()=>poll());
assert.equal(await sizes.last().inputValue(),'1440');
const nodes=[porch,manual];
// Game effect segments: all by default. Choosing some sends one bit per segment ID.
assert.equal(await p.locator('#segs').isVisible(),true);
assert.equal(await p.locator('#segall').isChecked(),true);
assert.equal(await p.locator('#seglist').isVisible(),false);
await p.locator('#segall').uncheck();
assert.deepEqual(await p.locator('#seglist label').allTextContents(),['Left · LEDs 0–29','Zone 2 · LEDs 30–59','Ring · LEDs 60–119']);
assert.deepEqual(await p.locator('#seglist input').evaluateAll(b=>b.map(x=>x.checked)),[true,true,true]);
for(const i of [0,1,2])await p.locator('#seglist input').nth(i).uncheck();
await p.locator('#save').click();
await waitText('#error','Choose at least one zone');
assert.equal(writes.length,0);
for(const i of [0,2])await p.locator('#seglist input').nth(i).check();
await p.locator('#delay').fill('9');
await p.locator('#colors').uncheck();
await p.locator('#overrides summary').click();
await p.locator('#r_power').fill('17');
await p.locator('#limit').fill('260');
await p.locator('#save').click();
assert.equal(writes.length,0);
await p.locator('#limit').fill('69');
await p.locator('#save').click();
await p.locator('#save:enabled').waitFor();
assert.equal(writes[0].presets[4],17);
assert.equal(writes[0].delay,9);
assert.equal(writes[0].limit,69);
assert.equal(writes[0].colors,false);
assert.equal(writes[0].segs,0b1001);
assert.deepEqual(writes[0].nodes,nodes);
assert.match(await p.locator('#mode').textContent(),/Saved/);
await reveal();
assert.equal(await p.locator('#lineup').isVisible(),true);
assert.match(await p.locator('#lineup').textContent(),/Porch/);
assert.match(await p.locator('#lineup').textContent(),/287/);
assert.match(await p.locator('#lineup').textContent(),/192\.168\.1\.24/);
await p.locator('#start').click();
await p.locator('#stop:enabled').waitFor();
assert.deepEqual(writes.map(x=>x.cmd),['save','start']);
assert.deepEqual(writes[1].nodes,nodes);
assert.equal(writes[1].colors,false);
assert.equal(writes[1].share,false);
assert.equal(writes[1].segs,0b1001);
assert.equal(await found.isDisabled(),true);
assert.equal(await sizes.first().isDisabled(),true);
assert.match(await p.locator('#sharing').textContent(),/Native effects .*2 of 2/);
g.nodeIP=porch.ip;g.nodeError='Receiver unavailable';
await p.evaluate(()=>poll());
assert.match(await p.locator('#error').textContent(),/192\.168\.1\.23 .*Receiver unavailable/);
g.nodeIP='';g.nodeError='';
await refreshUI();
assert.equal(await p.locator('#hold').textContent(),'Power play · Preset 17');
assert.equal(await p.locator('#team').isDisabled(),true);
await shot('live');
Object.assign(g,{active:'matchup',held:'matchup',strength:'even',receiversActive:0,colors:true,log:[['power','Restored',7],['power','Started',155]]});
await refreshUI();
assert.match(await p.locator('#hold').textContent(),/Team colors · CGY \/ UTA/);
await shot('colors');
// Receivers' team colors can be switched while monitoring.
assert.equal(await p.locator('#share').isEnabled(),true);
await p.locator('#share').check();
await p.waitForFunction(()=>!document.getElementById('share').disabled);
assert.deepEqual(writes.pop(),{cmd:'share',share:true});
assert.equal(g.share,true);
assert.equal(await p.locator('#share').isChecked(),true);
// Strip order applies at once while monitoring; previews, the LED row and the status follow it.
assert.equal(await p.evaluate(()=>document.getElementById('order').hidden),false);
await p.evaluate(()=>document.getElementById('settings').open=true);
assert.equal(await p.locator('#order input[value="0"]').isChecked(),true);
assert.deepEqual(await p.locator('#order label').nth(2).locator('.mini i').allTextContents(),['UTA','CGY']);
assert.deepEqual(await p.locator('#order label').nth(0).locator('.mini i').allTextContents(),['CGY','UTA']);
await p.locator('#order label').nth(2).click();
await p.waitForFunction(()=>!document.querySelector('#order input').disabled);
assert.deepEqual(writes.pop(),{cmd:'order',order:2});
assert.equal(g.order,2);
assert.equal(await p.locator('#order input[value="2"]').isChecked(),true);
assert.match(await p.locator('#hold').textContent(),/Team colors · UTA \/ CGY/);
assert.match(await p.locator('#notice').textContent(),/Save after the game/);
const strip=await p.evaluate(()=>{const s=getComputedStyle(document.getElementById('strip'));return [s.getPropertyValue('--sa'),s.getPropertyValue('--sh')]});
assert.notEqual(strip[0],strip[1]);
await shot('order');
// Celebrate: follow the home team, the away team or both. Applies at once while monitoring.
const pick=n=>p.locator('#cheer label').nth(n),small=n=>pick(n).locator('small').textContent();
assert.equal(await p.locator('#cheer').isVisible(),true);
assert.deepEqual([await small(0),await small(1),await small(2),await small(3)],['UTA','UTA','CGY','CGY + UTA']);
assert.match(await p.locator('#cheerhelp').textContent(),/^UTA’s scores and wins/);
for(const [n,said] of [[2,/^CGY’s scores/],[3,/either team/]]){
  await pick(n).click();
  await p.waitForFunction(()=>!document.querySelector('#cheer input').disabled);
  assert.deepEqual(writes.pop(),{cmd:'cheer',cheer:n});
  assert.equal(await pick(n).locator('input').isChecked(),true);
  assert.match(await p.locator('#cheerhelp').textContent(),said);
}
await shot('cheer');
Object.assign(g,{active:'goal',theirs:true});await refreshUI();
assert.match(await p.locator('#hold').textContent(),/^CGY · Team goal/);
Object.assign(g,{theirs:false});await refreshUI();
assert.match(await p.locator('#hold').textContent(),/^UTA · Team goal/);
Object.assign(g,{active:'matchup'});
delete g.cheer;await refreshUI();
assert.equal(await p.locator('#cheer').isVisible(),false,'older firmware has no choice');
g.cheer=0;await refreshUI();
// Firmware without strip order hides the choice.
delete g.order;
await refreshUI();
assert.equal(await p.evaluate(()=>document.getElementById('order').hidden),true);
g.order=0;
await refreshUI();
await p.evaluate(()=>document.getElementById('settings').open=false);
Object.assign(g,{active:'power',held:'power',strength:'power',receiversActive:1,colors:false,log:[['power','Started',23]]});
await refreshUI();
await p.setViewportSize({width:1024,height:768});
await shot('desktop');
await p.setViewportSize({width:320,height:765});
await p.evaluate(()=>document.querySelectorAll('details').forEach(e=>e.open=true));
await shot('narrow');
await p.reload();
await p.locator('#stop:enabled').waitFor();
assert.equal(writes.length,2);
assert.equal(await p.locator('#r_power').inputValue(),'17');
assert.equal(await ips.last().inputValue(),'192.168.1.24');
assert.equal(await p.locator('#colors').isChecked(),false);
assert.equal(await p.locator('#colors').isDisabled(),true);
await p.locator('#refresh').click();
await p.locator('#refresh:enabled').waitFor();
assert.deepEqual(writes.pop(),{cmd:'refresh'});
fail=true;
await p.locator('#refresh').click();
await p.waitForFunction(()=>!document.getElementById('offline').hidden);
assert.notEqual(await p.locator('#offmsg').textContent(),'');
assert.equal(await p.locator('#link').textContent(),'');
assert.equal(await p.locator('#stop').isDisabled(),false);
fail=false;
await p.locator('#refresh').click();
await p.waitForFunction(()=>document.getElementById('link').textContent==='Connected');
assert.equal(await p.locator('#offline').isHidden(),true);
await p.locator('#stop').click();
await p.locator('#start:enabled').waitFor();
await reveal();
await p.locator('#event').selectOption('goal');
await p.locator('#test').click();
await p.locator('#stop:enabled').waitFor();
assert.equal(await p.locator('#hold').textContent(),'Team goal · Built-in');
assert.deepEqual(writes.at(-1).nodes,nodes);
await finishTest();
assert.deepEqual(writes.map(x=>x.cmd),['save','start','stop','test']);
assert.equal(writes.at(-1).event,'goal');
assert.equal(await p.locator('#team').isEnabled(),true);
await reveal();
await p.locator('#delay').fill('42');
await p.locator('#peers summary').click();
await sizes.last().fill('41');
await p.locator('#team').selectOption('VGK');
await p.locator('#team:enabled').waitFor();
assert.deepEqual(writes.at(-1),{cmd:'refresh',team:'VGK',league:'nhl'});
assert.equal(await p.locator('#delay').inputValue(),'42');
await p.locator('#refresh').click();
await p.locator('#team:enabled').waitFor();
assert.deepEqual(writes.at(-1),{cmd:'refresh',team:'VGK',league:'nhl'});
assert.equal(await p.locator('#delay').inputValue(),'42');
assert.equal(await p.locator('#team').inputValue(),'VGK');
assert.equal(await sizes.last().inputValue(),'41');
await remove.last().click();
await remove.last().click();
await p.locator('#colors').check();
await p.locator('#start').click();
await p.locator('#stop:enabled').waitFor();
assert.deepEqual(writes.at(-1).nodes,[]);
assert.equal(writes.at(-1).colors,true);
assert.equal(g.team,'VGK');
assert.match(await p.locator('#mode').textContent(),/Temporary/);
Object.assign(g,{active:'matchup',held:'',strength:'even',away:'VGK',receiversActive:0});
await refreshUI();
assert.match(await p.locator('#hold').textContent(),/Team colors/i);
assert.doesNotMatch(await p.locator('#sharing').textContent(),/Sending/);
await p.locator('#stop').click();
await ready();
await p.reload();
await ready();
assert.match(await p.locator('#mode').textContent(),/Temporary/);
await reveal();
await p.locator('#revert').click();
await ready();
assert.deepEqual(writes.at(-1),{cmd:'revert'});
assert.match(await p.locator('#mode').textContent(),/Saved/);
assert.equal(await p.locator('#team').inputValue(),'UTA');
assert.equal(await p.locator('#delay').inputValue(),'9');
assert.equal(await p.locator('#colors').isChecked(),false);
assert.equal(await ips.first().inputValue(),porch.ip);
assert.equal(await sizes.last().inputValue(),String(manual.leds));

// A previously verified receiver going offline should block testing its row.
const beforeMove=writes.length;
peers.set(porch.ip,{info:{}});
await reveal();
await p.locator('#test').click();
await waitText('#error','Check the addresses under Lights to include');
await p.locator('#scan:enabled').waitFor();
await waitText('#targets .hint','Cannot verify');
assert.equal(writes.length,beforeMove);
assert.equal(await use.first().isVisible(),false);

// DHCP reassigns the saved IP to a different device. Suppress the command
// until the user accepts the address of the original controller.
const moved={...porch,ip:'192.168.1.25'};
peers.set(porch.ip,receiver({...porch,mac:'777788889999'})); // Same name, wrong hardware.
peers.set(moved.ip,receiver(moved));
await p.locator('#start').click();
await use.first().waitFor();
assert.equal(writes.length,beforeMove);
assert.match(await hints.first().textContent(),/192\.168\.1\.25/);
assert.equal(await ips.first().inputValue(),porch.ip);
await use.first().click();
await waitValue('#targets input:not([type])',moved.ip);
assert.match(await p.locator('#mode').textContent(),/Unsaved/);
await p.locator('#lineup button').first().click();
await p.locator('#stop:enabled').waitFor();
assert.equal(await p.locator('#lineup button').count(),0);
assert.deepEqual(writes.at(-1),{cmd:'identify',limit:69,nodes:[moved]});
await finishTest();
assert.deepEqual(stored.nodes,nodes);
assert.equal(await ips.first().inputValue(),moved.ip);
await p.locator('#save').click();
await p.locator('#save:enabled').waitFor();
assert.deepEqual(stored.nodes,[moved,manual]);

// Phone alerts: a random topic, event choices, a test message and Save.
await p.locator('#phone summary').click();
assert.equal(await p.locator('#testalert').isDisabled(),true);
await p.locator('#newtopic').click();
const topic=await p.locator('#ntfy').inputValue();
assert.match(topic,/^https:\/\/ntfy\.sh\/glowdeck-[a-z2-9]{16}$/);
assert.match(await p.locator('#topic').textContent(),/subscribe to glowdeck-/);
assert.equal(await p.locator('#a_goal').isChecked(),true);
await p.locator('#a_against').uncheck();
await p.locator('#testalert').click();
await p.waitForFunction(()=>/delivered/.test(document.getElementById('alertstate').textContent));
assert.deepEqual(writes.at(-1),{cmd:'alert',ntfy:topic});
await p.locator('#ntfy').fill('http://ntfy.sh/x');
const beforeBad=writes.length;
await p.locator('#save').click();
assert.equal(writes.length,beforeBad);
await p.locator('#ntfy').fill(topic);
await p.locator('#save').click();
await p.locator('#save:enabled').waitFor();
assert.equal(writes.at(-1).ntfy,topic);
assert.equal(writes.at(-1).alerts,3086&~8);
assert.equal(stored.alerts,3078);
await p.locator('#phone').scrollIntoViewIfNeeded();
await shot('alerts');

// ESPN leagues: the picker waits for a team, then sends its id and colors.
await p.locator('#league').selectOption('nba');
assert.equal(await p.locator('#team').inputValue(),'');
assert.match(await p.locator('#empty').textContent(),/Choose a team/);
assert.equal(await p.locator('#r_kill').isVisible(),false);
assert.match(await p.locator('#overrides').textContent(),/Crunch time/);
const beforeEspn=writes.length;
await reveal();
assert.equal(writes.length,beforeEspn);
await p.locator('#team').selectOption({label:'Denver Nuggets'});
await p.locator('#team:enabled').waitFor();
assert.deepEqual(writes.at(-1),{cmd:'refresh',team:'UTA',league:'nba',teamId:7,tint:[0x0e2240,0xfec524]});
Object.assign(g,{state:'LIVE',feed:'ESPN connected',age:4,away:'LAL',home:'DEN',as:101,hs:104,ac:0x552583,hc:0x0e2240,clock:'1:12',period:4,inter:false,ot:false,strength:'power'});
await refreshUI();
assert.equal(await p.locator('#period').textContent(),'Quarter 4');
assert.equal(await p.locator('#strength').textContent(),'Crunch time');
assert.equal(await p.locator('#strip').evaluate(e=>e.style.getPropertyValue('--sa')),'#552583');
await shot('nba');
await p.locator('#league').selectOption('ncaaf');
await p.locator('#team').selectOption({label:'Colorado Buffaloes'});
await p.locator('#team:enabled').waitFor();
assert.equal(writes.at(-1).league,'ncaaf');
Object.assign(g,{state:'LIVE',feed:'ESPN connected',away:'COLO',home:'UTAH',as:14,hs:10,ac:0,hc:0,period:2,inter:true,strength:'even'});
await refreshUI();
assert.equal(await p.locator('#period').textContent(),'Halftime');
assert.equal(await p.locator('#strength').textContent(),'');
assert.equal(await p.locator('#event option[value="shootout"]').textContent(),'Field goal');
assert.equal(await p.locator('#a_goal').evaluate(e=>e.parentNode.textContent),'Touchdown');
await p.locator('#league').selectOption('nhl');
await waitValue('#team','UTA');
assert.equal(writes.at(-1).league,'nhl');
// Built-in look preview: the firmware's colors, named for the team whose moment it is.
{
  const saved={away:g.away,home:g.home,isHome:g.isHome};
  const looks=Array.from({length:12},()=>[2,0x71B5E8,0x111111,0xFFFFFF]);
  looks[5]=[12,0xCC0000,0xFFB000,0];
  Object.assign(g,{looks,away:'CAR',home:'UTA',isHome:true});
  await refreshUI();
  await p.evaluate(v=>{const e=document.getElementById('event');e.value=v;e.dispatchEvent(new Event('change'))},'kill');
  await waitText('#looktext','CAR · pulse with amber in alternating halves');
  assert.equal(await p.locator('#leds').evaluate(e=>e.className+' '+e.style.getPropertyValue('--a')),'pulse #cc0000');
  await p.evaluate(v=>{const e=document.getElementById('event');e.value=v;e.dispatchEvent(new Event('change'))},'goal');
  await waitText('#looktext','UTA · flash, then breathe');
  delete g.looks;
  await refreshUI();
  assert.equal(await p.locator('#look').isHidden(),true);
  Object.assign(g,saved);
}
// Inside the main app: the app can ask Sports to add the selected plain WLED light.
Object.assign(g,{armed:false,testing:false,active:'',held:'',recovering:false,identifying:'',nodes:[]});
await p.goto('http://wled.test/frame');
const sf=p.frameLocator('iframe');
await sf.locator('#lightstatus').filter({hasText:'Stopped'}).waitFor();
const ask=light=>p.evaluate(l=>document.querySelector('iframe').contentWindow.postMessage({gdAddLight:l},location.origin),light);
await ask({ip:matrix.ip,name:matrix.name});
await sf.locator('#targets .item').first().waitFor();
assert.equal(await sf.locator('#targets .item input').first().inputValue(),matrix.ip);
assert.equal(await sf.locator('#peers').evaluate(e=>e.open),true);
await sf.locator('#notice').filter({hasText:'Chromance added. Save to keep it.'}).waitFor();
await ask({ip:matrix.ip,name:matrix.name});
await sf.locator('#notice').filter({hasText:'already one of your lights'}).waitFor();
assert.equal(await sf.locator('#targets .item').count(),1);
// A running game blocks it.
await sf.locator('#targets .remove').click();
g.armed=true;
await p.frames()[1].evaluate(()=>poll());
await sf.locator('#lightstatus').filter({hasText:'Monitoring'}).waitFor();
await ask({ip:porch.ip,name:porch.name});
await sf.locator('#notice').filter({hasText:'Stop the game first'}).waitFor();
assert.equal(await sf.locator('#targets .item').count(),0);
// Test stays available while monitoring, but not while a game effect plays.
assert(!await sf.locator('#test').isDisabled() && !await sf.locator('#event').isDisabled());
assert(await sf.locator('#save').isDisabled());
g.active='goal';
await p.frames()[1].evaluate(()=>poll());
await p.waitForFunction(()=>document.querySelector('iframe').contentDocument.querySelector('#test').disabled);
g.active='';
g.armed=false;

assert.deepEqual(errors,[]);
assert.deepEqual(external,[]);
console.log('Mocked controller checks passed');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
