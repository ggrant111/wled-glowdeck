// The Palettes page at /cpal.htm: make, edit, name, preview, use and delete palettes.
// Usage: node tests/palettes.cjs [page, default web/wled/cpal.htm]. GD_WLED: checkout with iro.js. SCREENSHOTS=dir.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PAGE=fs.readFileSync(process.argv[2]||path.join(__dirname,'../web/wled/cpal.htm'),'utf8');
const IRO=fs.readFileSync(path.join(process.env.GD_WLED||path.join(__dirname,'../.build/WLED'),'wled00/data/iro.js'));
function device(){
 return {f:new Map(Object.entries({
  'palette0.json':'{"palette":[0,"ff0000",128,"00ff00",255,"0000ff"]}','palette2.json':'{"palette":[0,10,20,30,255,200,100,50]}','pal-names.json':'{"0":"Porch"}'})),
  count:3,log:[],used:100,locked:false,
  state:{on:true,mainseg:0,seg:[{id:0,start:0,stop:50,fx:9,pal:3,sel:false,frz:false},{id:1,start:50,stop:150,fx:9,pal:3,sel:true,frz:false}]}};
}
(async()=>{
 const browser=await (process.env.GD_BROWSER==='webkit'?webkit:chromium).launch({executablePath:process.env.CHROMIUM||undefined});
 const errors=[],servers=[];
 const open=async(dev,{viewport={width:390,height:844},hash='',light}={})=>{
  const server=http.createServer((q,r)=>{
   const u=new URL(q.url,'http://x'),n=u.pathname.slice(1),chunks=[];
   const send=(b,t='text/plain',s=200)=>{r.writeHead(s,{'Content-Type':t,Connection:'close'});r.end(b)},json=o=>send(JSON.stringify(o),'application/json');
   q.on('data',c=>chunks.push(c)).on('end',()=>{
    const body=Buffer.concat(chunks);
    if(n==='cpal.htm')return send(PAGE,'text/html');
    if(n==='iro.js')return send(IRO,'text/javascript');
    if(n==='json/info')return json({cpalcount:dev.count,cpalmax:129,fs:{u:dev.used,t:262}});
    if(n==='json/pal')return json(Array.from({length:72},(_,i)=>'Built '+i));
    if(n==='json/palx')return json({m:0,p:{0:[[0,1,2,3],[255,1,2,3]],1:['r','r'],12:[[0,255,80,0],[255,90,0,120]],13:[[0,0,60,255],[128,0,255,200],[255,255,255,255]],200:[[0,1,1,1],[255,2,2,2]]}});
    if(n==='json/state'){
     if(q.method!=='POST')return json(dev.state);
     const c=JSON.parse(body);dev.log.push(c);
     if('rmcpal' in c)dev.f.delete(`palette${c.rmcpal}.json`);
     for(const s of [].concat(c.seg||[])){const g=dev.state.seg.find(x=>x.id===s.id);if(s.i)g.frz=true;if('frz' in s)g.frz=s.frz;if('pal' in s)g.pal=s.pal}
     return json({success:true});
    }
    if(n==='upload'){
     if(dev.locked)return send('locked','text/plain',401);
     const t=body.toString(),m=/filename="\/?([^"]+)"/.exec(t);dev.f.set(m[1],t.slice(t.indexOf('\r\n\r\n')+4,t.lastIndexOf('\r\n--')));
     const p=/^palette(\d+)/.exec(m[1]);if(p)dev.count=Math.max(dev.count,+p[1]+1);
     return send('ok');
    }
    dev.f.has(n)?send(dev.f.get(n),'application/json'):send('','text/plain',404);
   });
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server);
  const p=await browser.newPage({viewport});p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  if(light)await p.addInitScript(()=>localStorage.setItem('wledUiCfg','{"theme":{"base":"light"}}'));
  await p.goto(`http://127.0.0.1:${server.address().port}/cpal.htm${hash}`);
  await p.waitForFunction(()=>document.querySelectorAll('#made .c').length&&document.querySelector('.IroWheel'));
  return p;
 };
 const shot=async(p,n)=>{if(process.env.SCREENSHOTS)await p.screenshot({path:path.join(process.env.SCREENSHOTS,'pal-'+n+'.png')})};
 const fits=async(p,where)=>assert.deepEqual(await p.evaluate(()=>{
  const out=document.documentElement.scrollWidth>innerWidth?['page is too wide']:[];
  for(const e of document.querySelectorAll('button,a,input')){
   const r=e.getBoundingClientRect();if(!r.width)continue;
   if(r.height<43.5||r.width<43.5)out.push((e.id||e.textContent)+' '+Math.round(r.width)+'x'+Math.round(r.height));
   if((r.right>innerWidth+1||r.left<-1)&&!e.closest('#tabs'))out.push((e.id||e.textContent)+' runs off');
  }
  return out;
 }),[],where);
 const wait=(p,t=150)=>p.waitForTimeout(t),S=p=>p.evaluate(()=>S),idle=p=>p.waitForFunction(()=>!busy),asks=(p,re)=>p.waitForFunction(re=>document.getElementById('dlg').open&&new RegExp(re).test(document.getElementById('dlg').innerText),re.source);
 try{
  const dev=device(),p=await open(dev);
  // ---- The list ----
  assert.deepEqual(await p.locator('#mine .c').allInnerTexts(),['Porch','My palette 3'],'empty slots stay hidden');
  assert.deepEqual(await p.locator('#made .c').allInnerTexts(),['Built 12','Built 13'],'only palettes with fixed colors');
  await fits(p,'list');await shot(p,'list');

  // ---- Edit one ----
  await p.click('#mine .c >> nth=0');await wait(p);
  assert.equal(await p.locator('#list').isVisible(),false);
  assert.equal(await p.locator('.k').count(),3);assert.ok(await p.isDisabled('#save'));assert.ok(await p.isDisabled('#un'));
  assert.equal(await p.locator('#rm').isVisible(),false,'the ends always have a color');
  await fits(p,'editor');await shot(p,'editor');
  const bar=await p.locator('#bar').boundingBox(),X=f=>bar.x+bar.width*f;
  await p.mouse.click(X(.25),bar.y+10);
  assert.equal((await S(p)).length,4);assert.ok(Math.abs((await S(p))[1][0]-64)<2);
  assert.match((await S(p))[1][1],/^#[78][0-9a-f][78][0-9a-f]00$/,'a new color starts as the blend there');
  await p.click('#sw [aria-label=White]');assert.equal((await S(p))[1][1],'#ffffff');
  // Drag it, but never past its neighbor.
  const k=await p.locator('.k >> nth=1').boundingBox();
  await p.mouse.move(k.x+22,k.y+28);await p.mouse.down();await p.mouse.move(X(.4),k.y+28,{steps:4});
  assert.ok(Math.abs((await S(p))[1][0]-102)<4);
  await p.mouse.move(X(.9),k.y+28,{steps:4});await p.mouse.up();
  assert.equal((await S(p))[1][0],127);
  await p.locator('.k >> nth=1').press('ArrowLeft');assert.equal((await S(p))[1][0],125);
  await p.fill('#hx','abc');await p.press('#hx','Tab');assert.equal((await S(p))[1][1],'#aabbcc');
  await p.click('#even');assert.deepEqual((await S(p)).map(x=>x[0]),[0,85,170,255]);
  await p.click('#flip');assert.equal((await S(p))[0][1],'#0000ff');
  await p.click('#mix');for(let i=0;i<9&&!await p.isDisabled('#un');i++)await p.click('#un');
  assert.deepEqual(await S(p),[[0,'#ff0000'],[128,'#00ff00'],[255,'#0000ff']],'Undo goes all the way back');
  // The wheel
  await p.click('.k >> nth=1',{position:{x:22,y:28}});
  await p.locator('#pk').evaluate(e=>e.scrollIntoView({block:'end'}));await wait(p);
  const w=await p.locator('.IroWheel').boundingBox();await p.mouse.click(w.x+w.width/2,w.y+w.height*.85);
  assert.notEqual((await S(p))[1][1],'#00ff00');await p.click('#un');assert.equal((await S(p))[1][1],'#00ff00');
  await p.click('#rm');assert.equal((await S(p)).length,2);

  // ---- Leave, save ----
  await p.goBack();await asks(p,/Leave without saving/);await p.click('#no');await wait(p);
  assert.equal((await S(p)).length,2);
  await p.fill('#nm','Front <b>door');await p.click('#save');await p.waitForFunction(()=>/Saved/.test(document.getElementById('toast').textContent));await idle(p);
  assert.equal(dev.f.get('palette0.json'),'{"palette":[0,"ff0000",255,"0000ff"]}');
  assert.deepEqual(JSON.parse(dev.f.get('pal-names.json')),{0:'Front <b>door'});
  assert.ok(await p.isDisabled('#save'));

  // ---- On the lights ----
  await p.click('#lv');await wait(p,400);
  const i=dev.log.filter(c=>c.seg?.i).at(-1).seg;
  assert.equal(i.id,1,'only the chosen zone');assert.deepEqual([i.i[0],i.i.at(-2)],[0,100],'counted from the zone’s own start');assert.equal(i.i[2],'ff0000');
  await p.click('#flip');await wait(p,300);assert.equal(dev.log.filter(c=>c.seg?.i).at(-1).seg.i[2],'0000ff','changes show at once');
  await p.click('#lv');await wait(p,300);assert.deepEqual(dev.state.seg.map(s=>s.frz),[false,false]);
  await p.click('#un');
  await p.click('#use');await idle(p);assert.deepEqual(dev.state.seg.map(s=>s.pal),[3,200]);

  // ---- New, from a ready-made one ----
  await p.click('#back');await p.click('#made .c >> nth=1');await wait(p);
  assert.equal(await p.innerText('#ti'),'New palette');assert.equal(await p.inputValue('#nm'),'Built 13');
  await shot(p,'new');
  await p.click('#save');await p.waitForFunction(()=>/Saved Built 13/.test(document.getElementById('toast').textContent));await idle(p);
  assert.ok(dev.f.has('palette1.json'),'fills the first empty slot');assert.equal(new URL(p.url()).hash,'#1');
  // ---- Delete ----
  await p.click('#del');await asks(p,/Presets that use this palette/);await shot(p,'delete');await p.click('#ok');await idle(p);await wait(p);
  assert.ok(!dev.f.has('palette1.json'));assert.deepEqual(JSON.parse(dev.f.get('pal-names.json')),{0:'Front <b>door'});
  assert.equal(await p.locator('#mine .c').count(),2);
  // ---- Problems ----
  await p.click('#new');await wait(p);
  dev.used=255;await p.click('#save');await asks(p,/storage is full/);await p.click('#ok');dev.used=100;await idle(p);
  dev.locked=true;await p.click('#save');await asks(p,/Settings are locked/);await p.click('#ok');await idle(p);
  assert.ok(!dev.f.has('palette1.json'));dev.locked=false;
  await p.close({runBeforeUnload:false});

  const q=await open(device(),{viewport:{width:1280,height:800},hash:'#0'});await q.waitForSelector('.k');await fits(q,'desktop');assert.ok(await q.locator('#list').isVisible());await shot(q,'desktop');await q.close();
  const s=await open(device(),{viewport:{width:320,height:568}});await fits(s,'small');await s.click('#new');await wait(s);await fits(s,'small editor');await shot(s,'small');await s.close();
  const l=await open(device(),{light:true,hash:'#0'});await l.waitForSelector('.k');await shot(l,'light');await l.close();
  const none=device();none.f.clear();none.count=0;const e=await open(none);assert.match(await e.innerText('#no0'),/None yet/);await e.close();
  assert.deepEqual(errors,[]);
  console.log('Palettes page checks passed');
 }finally{await browser.close();servers.forEach(x=>x.close())}
})().catch(e=>{console.error(e);process.exitCode=1});
