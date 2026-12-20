// Create, edit and check schedules against a simulated controller.
// Usage: node tests/schedules.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
if(process.argv[2])process.env.GD_WLED=process.argv[2];
const {makeDevice,serve}=require('./segments.cjs');

const NOW=Date.parse('2026-12-20T20:00:00Z'); // 1:00 PM in Salt Lake City (UTC-7)
const OFF=-7*60;
function device(extra={}){
  const dev=makeDevice(30);
  Object.assign(dev.info,{name:'Porch',vid:2612010},extra);
  Object.defineProperty(dev.info,'time',{enumerable:true,get(){
    const t=new Date(NOW+OFF*60000);
    return `${t.getUTCFullYear()}-${t.getUTCMonth()+1}-${t.getUTCDate()}, ${String(t.getUTCHours()%12||12).padStart(2,'0')}:${String(t.getUTCMinutes()).padStart(2,'0')}:00 ${t.getUTCHours()<12?'AM':'PM'}`;
  }});
  dev.presets={0:{},1:{n:'Evening glow',on:true},2:{n:'Morning',on:true}};
  dev.cfg={if:{ntp:{en:false,tz:0,lt:0,ln:0,ampm:true}},timers:{cntdwn:{goal:[2027,1,1,0,0,0],macro:0},ins:[]}};
  return dev;
}
async function open(browser,dev){
  const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Denver'});
  p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(NOW);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.prompts=[];
  p.on('dialog',d=>{if(d.type()!=='prompt')return d.accept();p.prompts.push(d.message());d.accept(dev.pin||'')});
  await p.route('**/*',r=>new URL(r.request().url()).host==='wled.local'?serve(r,dev):r.abort());
  await p.goto('http://wled.local/#Schedules');
  await p.waitForSelector('#Presets.sched .scStat');
  return {p,errors};
}
const ins=dev=>dev.cfg.timers.ins;
// Wait for a message, then clear it so the next wait needs a new one.
const toast=async(p,re)=>{
  await p.waitForFunction(r=>new RegExp(r).test(document.getElementById('toast').textContent),re.source);
  await p.evaluate(()=>{document.getElementById('toast').textContent=''});
};

(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,headless:true});
let code=0;
try{
  const dev=device();
  const {p,errors}=await open(browser,dev);
  assert.match(await p.textContent('.scStat'),/Controller time 1:00 PM/);
  assert.match(await p.textContent('.scStat'),/Automatic time is off/);
  assert.equal(await p.locator('.scT').count(),4,'templates offered while empty');

  // One tap turns on automatic time with this browser's time zone (America/Denver → US Mountain).
  await p.click('[data-fix=ntp]');
  await toast(p,/Automatic time is on/);
  assert.deepEqual(dev.cfgLog.at(-1),{if:{ntp:{en:true,tz:6}}});
  await p.waitForFunction(()=>!/Automatic time is off|uses/.test(document.querySelector('.scStat').textContent));

  // Off at bedtime: creates an Off preset without leaving the lights off, then stores the timer.
  dev.state.on=true;
  await p.click('[data-tpl=bed]');
  assert.equal(await p.inputValue('#scT'),'23:00');
  assert.equal(await p.inputValue('#scP'),'off');
  assert.match(await p.textContent('#scSum'),/Turns the lights off at 11:00 PM, every day\. Next: today 11:00 PM/);
  await p.click('#scEdit [data-e=save]');
  await toast(p,/Schedule added/);
  assert.deepEqual(dev.presets[250],{n:'Off (schedule)',on:false});
  assert.equal(dev.state.on,true,'lights turned back on after saving the Off preset');
  assert.deepEqual(ins(dev),[{en:1,hour:23,min:0,macro:250,dow:127,start:{mon:1,day:1},end:{mon:12,day:31}}]);
  assert.match(await p.textContent('.scC'),/11:00 PM.*Every day → Off \(schedule\).*Next today 11:00 PM/s);
  assert.match(await p.textContent('#scNextB'),/11:00 PM/);

  // Sunset 15 minutes early: needs the location first.
  await p.click('[data-e=add]');
  assert.equal(await p.getAttribute('#scEdit [data-k=sunset]','aria-pressed'),'true');
  await p.selectOption('#scP','1');
  await p.locator('#scO').fill('-15');
  assert.match(await p.textContent('#scOl'),/15 minutes before sunset/);
  assert.match(await p.textContent('#scSum'),/Turns on Evening glow 15 min before sunset, every day\. Set the controller’s location/);
  await p.click('#scEdit [data-e=save]');
  await toast(p,/Schedule added/);
  assert.deepEqual(ins(dev)[1],{en:1,hour:254,min:-15,macro:1,dow:127,start:{mon:1,day:1},end:{mon:12,day:31}});
  assert.match(await p.textContent('.scC >> nth=1'),/Needs the location/);
  await p.click('[data-fix=loc]');
  await p.fill('#scLat','40.76');await p.fill('#scLon','-111.89');
  await p.click('#scLoc [data-s="0"]');
  await toast(p,/Location saved/);
  assert.deepEqual(dev.cfgLog.at(-1),{if:{ntp:{lt:40.76,ln:-111.89}}});
  // Salt Lake City on Dec 20: sunrise about 7:48 AM, sunset about 5:03 PM (WLED's formula).
  const stat=await p.textContent('.scStat');
  const [,rh,rm]=stat.match(/Sunrise (\d+):(\d+) AM/),[,sh,sm]=stat.match(/Sunset (\d+):(\d+) PM/);
  assert.ok(Math.abs(rh*60+ +rm-(7*60+48))<=6,'sunrise '+stat);
  assert.ok(Math.abs((+sh+12)*60+ +sm-(17*60+3))<=6,'sunset '+stat);
  assert.match(await p.textContent('.scC >> nth=1'),/15 min before sunset.*Next today 4:\d\d PM/s);
  assert.match(await p.textContent('#scNextB'),/^4:\d\d PM$/,'sunset comes before bedtime');

  // Weekday wake-up with a different time, and a holiday-season date range.
  await p.click('[data-e=add]');
  await p.click('#scEdit [data-k=time]');
  await p.fill('#scT','06:45');
  await p.click('#scEdit [data-q="31"]');
  await p.selectOption('#scP','2');
  assert.match(await p.textContent('#scSum'),/Turns on Morning at 6:45 AM, weekdays\. Next: tomorrow 6:45 AM/); // Dec 21 2026 is a Monday
  await p.click('#scEdit [data-e=save]');await toast(p,/Schedule added/);
  assert.deepEqual(ins(dev)[2],{en:1,hour:6,min:45,macro:2,dow:31,start:{mon:1,day:1},end:{mon:12,day:31}});

  await p.click('.scC >> nth=1 >> [data-e=edit]');
  await p.click('#scRange summary');await p.click('#scEdit label:has(#scRe)');
  await p.selectOption('#scMs','12');await p.fill('#scDs','1');await p.selectOption('#scMe','1');await p.fill('#scDe','6');
  await p.locator('#scDe').blur();
  await p.click('#scEdit .scDays [data-d="6"]'); // no Sundays
  assert.match(await p.textContent('#scSum'),/before sunset, on Mon, Tue, Wed, Thu, Fri, Sat, Dec 1 – Jan 6\. Next: tomorrow/);
  await p.click('#scEdit [data-e=save]');await toast(p,/Schedule saved/);
  assert.deepEqual(ins(dev)[1],{en:1,hour:254,min:-15,macro:1,dow:63,start:{mon:12,day:1},end:{mon:1,day:6}});

  // Switches turn schedules off and on.
  await p.click('.scC >> nth=2 >> .scSw');
  await toast(p,/Schedule off/);
  assert.equal(ins(dev)[2].en,0);
  assert.match(await p.textContent('.scC >> nth=2'),/Off$/);

  // A change made elsewhere is never overwritten.
  ins(dev).push({en:1,hour:12,min:0,macro:2,dow:127,start:{mon:1,day:1},end:{mon:12,day:31}});
  await p.click('.scC >> nth=2 >> .scSw');
  await toast(p,/changed on the controller/);
  assert.equal(ins(dev).length,4);
  assert.equal(ins(dev)[2].en,0);
  await p.waitForFunction(()=>document.querySelectorAll('.scC').length===4);

  // The settings PIN is asked for once.
  dev.pin='1234';
  await p.click('.scC >> nth=3 >> [data-e=edit]');
  await p.click('#scEdit [data-e=del]');
  await toast(p,/Schedule deleted/);
  assert.equal(ins(dev).length,3);
  assert.deepEqual(p.prompts,['Enter the settings PIN for Porch']);

  // Validation: at least one day.
  await p.click('[data-e=add]');
  await p.click('#scEdit [data-q="127"]');
  for(const i of [0,1,2,3,4,5,6])await p.click(`#scEdit .scDays [data-d="${i}"]`);
  assert.match(await p.textContent('#scSum'),/Choose at least one day/);
  await p.click('#scEdit [data-e=save]');await toast(p,/Choose at least one day/);
  await p.click('#scEdit [data-x]');
  assert.deepEqual(errors,[]);
  await p.close();

  // Older WLED: read-only list with a link to its settings.
  const old=device({vid:2412010,ver:'0.15.0'});
  old.cfg.if.ntp.en=true;old.cfg.if.ntp.tz=6;
  old.cfg.timers.ins=[{en:1,hour:255,min:10,macro:1,dow:127},{en:1,hour:255,min:0,macro:2,dow:127},{en:1,hour:7,min:0,macro:2,dow:31}];
  const o=await open(browser,old);
  assert.match(await o.p.textContent('#scPane'),/Change schedules for WLED 0\.15\.0 in its settings/);
  assert.deepEqual(await o.p.$$eval('.scMain b',e=>e.map(x=>x.textContent)),['10 min after sunrise','Sunset','7:00 AM']);
  assert.equal(await o.p.locator('.scSw').count(),0);
  assert.equal(await o.p.locator('[data-e=add]').count(),0);
  assert.ok(await o.p.locator('.scMain').first().isDisabled());
  assert.deepEqual(o.errors,[]);
  await o.p.close();

  // ESP8266 holds 16 schedules.
  const small=device({arch:'esp8266'});
  small.cfg.if.ntp.en=true;small.cfg.if.ntp.tz=6;
  small.cfg.timers.ins=Array.from({length:16},(_,i)=>({en:1,hour:i,min:0,macro:1,dow:127,start:{mon:1,day:1},end:{mon:12,day:31}}));
  const e=await open(browser,small);
  assert.match(await e.p.textContent('.scBar'),/16 of 16/);
  assert.ok(await e.p.locator('[data-e=add]').isDisabled());
  await e.p.close();

  console.log('schedules: ok');
}catch(err){console.error(err);code=1}
await browser.close();process.exit(code);
})();
