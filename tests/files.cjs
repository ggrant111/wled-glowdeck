// The Files page at /edit: browse, edit, upload and delete on phones and desktops.
// Usage: node tests/files.cjs [page, default web/wled/edit.htm]. SCREENSHOTS=dir saves pictures.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PAGE=fs.readFileSync(process.argv[2]||path.join(__dirname,'../web/wled/edit.htm'),'utf8');
const names=['presets.json','cfg.json','bkp.cfg.json','palette0.json','ledmap1.json','notes.txt','logo.png','gdc-0.wav','gd-a.gdu','gd-active','gd-sc0-0.bin','gd-sc0-1.bin'];
function device(){
 const f=new Map(names.map(n=>[n,Buffer.from('x'.repeat(300))]));
 f.set('presets.json',Buffer.from('{"0":{},"1":{"n":"Warm","seg":[{"id":0,"col":[[255,170,90],[0,0,0]]}]}}'));
 f.set('cfg.json',Buffer.from('{"id":{"name":"House"}}'));
 f.set('ledmap1.json',Buffer.from('{"width":3,"map":[0,1,2,10,11,12]}'));
 f.set('notes.txt',Buffer.from('hello'));
 f.set('logo.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'));
 return {f,used:180,total:262,locked:false,infos:0};
}
(async()=>{
 const browser=await (process.env.GD_BROWSER==='webkit'?webkit:chromium).launch({executablePath:process.env.CHROMIUM||undefined});
 const errors=[],servers=[];
 const open=async(dev,{viewport={width:390,height:844},url='',light}={})=>{
  const p=await browser.newPage({viewport});
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  if(light)await p.addInitScript(()=>localStorage.setItem('wledUiCfg','{"theme":{"base":"light"}}'));
  // A real server, so the bytes an upload sends are checked as the controller would get them.
  const server=http.createServer((q,r)=>{
   const u=new URL(q.url,'http://x'),fn=u.searchParams.get('func'),n=(u.searchParams.get('path')||'').replace(/^\//,''),chunks=[];
   const send=(body,type='text/plain',status=200)=>{r.writeHead(status,{'Content-Type':type,Connection:'close'});r.end(body)},json=o=>send(JSON.stringify(o),'application/json');
   q.on('data',c=>chunks.push(c)).on('end',()=>{
    if(u.pathname==='/json/info'){dev.infos++;return json({fs:{u:dev.used,t:dev.total}})}
    if(u.pathname==='/upload'){
     if(dev.locked)return send('locked','text/plain',401);
     const b=Buffer.concat(chunks),t=b.toString('latin1'),m=/filename="([^"]+)"/.exec(t),a=t.indexOf('\r\n\r\n')+4;
     dev.f.set(m[1].replace(/^\//,''),b.subarray(a,b.lastIndexOf('\r\n--')));return send('File Uploaded!');
    }
    if(u.pathname!=='/edit')return send('','text/plain',404);
    if(!fn)return send(PAGE,'text/html');
    if(fn==='list')return json([...dev.f].map(([name,b])=>({name,type:'file',size:b.length})));
    if(!dev.f.has(n))return send('Not found','text/plain',404);
    if(fn==='delete'){dev.f.delete(n);return send('File deleted')}
    send(dev.f.get(n),/png$/.test(n)?'image/png':'text/plain');
   });
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server);
  await p.goto(`http://127.0.0.1:${server.address().port}/edit`+url);
  await p.waitForSelector('.f',{state:'attached'});
  await p.waitForFunction(()=>/KB used/.test(document.getElementById('fs').textContent));
  return p;
 };
 const shot=async(p,n)=>{if(process.env.SCREENSHOTS)await p.screenshot({path:path.join(process.env.SCREENSHOTS,'files-'+n+'.png')})};
 const fits=async(p,where)=>assert.deepEqual(await p.evaluate(()=>{
  const out=document.documentElement.scrollWidth>innerWidth?['page is too wide']:[];
  for(const e of document.querySelectorAll('button,a,input,summary')){
   const r=e.getBoundingClientRect();if(!r.width||e.closest('#st'))continue;
   if(r.height<43.5||r.width<43.5)out.push((e.id||e.textContent)+' '+Math.round(r.width)+'x'+Math.round(r.height));
   if(r.right>innerWidth+1)out.push((e.id||e.textContent)+' runs off');
  }
  return out;
 }),[],where);
 const file=(p,n)=>p.locator(`.f[data-n="${n}"]`),answer=async(p,b)=>{await p.click('#dlg '+b);await p.waitForTimeout(120)},wait=p=>p.waitForTimeout(250);
 const asks=(p,re)=>p.waitForFunction(re=>document.getElementById('dlg').open&&new RegExp(re).test(document.getElementById('dlg').innerText),re.source);
 const up=async(p,name,body)=>{await p.waitForFunction(()=>!busy);await p.setInputFiles('#pick',[].concat(name).map(n=>({name:n,mimeType:'text/plain',buffer:Buffer.from(body)})))};
 try{
  const dev=device(),p=await open(dev);
  // ---- The list ----
  assert.match(await p.innerText('#fs'),/180 KB of 262 KB used/);
  assert.match(await file(p,'presets.json').innerText(),/presets\.json\s+Your presets and playlists/);
  assert.equal(await file(p,'gd-a.gdu').isVisible(),false,'system files are tucked away');
  await fits(p,'list');await shot(p,'list');
  await p.click('summary');
  assert.match(await file(p,'gd-sc0-0.bin').innerText(),/Scene Builder animation, slot 1/);
  await p.fill('#find','map');
  assert.deepEqual(await p.locator('.f').evaluateAll(a=>a.map(b=>b.dataset.n)),['ledmap1.json']);
  await p.fill('#find','');

  // ---- Edit ----
  await file(p,'presets.json').click();await wait(p);
  assert.equal(await p.locator('#list').isVisible(),false,'a phone shows one thing at a time');
  assert.match(await p.inputValue('#ta'),/\[255, 170, 90\]/,'colors stay on one line');
  assert.ok(await p.isDisabled('#save'));
  await fits(p,'editor');await shot(p,'editor');
  const good=await p.inputValue('#ta');
  await p.fill('#ta',good.replace('"Warm",','"Warm"'));
  assert.match(await p.innerText('#st'),/mistake in this file on line 5\./);
  await p.click('#st button');assert.match(await p.evaluate(()=>getSelection().toString()||document.getElementById('ta').value.slice(document.getElementById('ta').selectionStart,document.getElementById('ta').selectionEnd)),/"seg"/);
  for(const [t,at] of [['a{}',0],['{"a":1,}',7],['[1 2]',3],['{"a"',4],['[1]x',3],['{"a":[1,{"b":null}],"c":"\\""}',-1]])assert.equal(await p.evaluate(t=>wrong(t),t),at,t);
  assert.ok(await p.isDisabled('#save'),'broken JSON can’t be saved');
  await shot(p,'mistake');
  await p.fill('#ta',good.replace('Warm','Cozy'));
  await p.click('#back');
  await asks(p,/Leave without saving/);
  await answer(p,'#no');await wait(p);
  assert.match(await p.inputValue('#ta'),/Cozy/);
  await p.click('#save');await p.waitForFunction(()=>/Saved on/.test(document.getElementById('st').textContent));
  assert.equal(dev.f.get('presets.json').toString(),'{"0":{},"1":{"n":"Cozy","seg":[{"id":0,"col":[[255,170,90],[0,0,0]]}]}}','stored without the spacing');
  await p.goBack();await wait(p);
  assert.ok(await p.locator('#list').isVisible(),'the phone’s back button returns to the list');
  await file(p,'ledmap1.json').click();await wait(p);
  assert.match(await p.inputValue('#ta'),/ 0,  1,  2,\n +10, 11, 12\n/,'LED maps keep their rows');
  await p.click('#back');

  // ---- Files that aren't text ----
  await file(p,'logo.png').click();await wait(p);
  assert.ok(await p.locator('#med img').isVisible());assert.equal(await p.locator('#save').isVisible(),false);
  await p.click('#back');await p.evaluate(()=>{document.querySelector('details').open=true});
  await file(p,'gd-a.gdu').click();await wait(p);
  assert.match(await p.innerText('#med'),/nothing to edit/);
  await p.click('#del');await asks(p,/stops opening until you install/);
  await shot(p,'delete');
  await answer(p,'#no');assert.ok(dev.f.has('gd-a.gdu'));
  await p.click('#back');

  // ---- New, delete ----
  await p.click('#new');await p.fill('#di','bad/name.txt');await answer(p,'#ok');
  await p.waitForFunction(()=>/won’t work/.test(document.getElementById('dlg').innerText));await answer(p,'#ok');
  await p.click('#new');await p.fill('#di','todo.txt');await p.press('#di','Enter');await wait(p);
  await p.fill('#ta','one');await p.click('#save');await wait(p);
  assert.equal(dev.f.get('todo.txt').toString(),'one');
  await p.click('#del');await answer(p,'#ok');await wait(p);
  assert.ok(!dev.f.has('todo.txt'));assert.ok(await p.locator('#list').isVisible());

  // ---- Upload ----
  await up(p,'notes.txt','again');await asks(p,/Replace notes\.txt/);await answer(p,'#ok');await wait(p);
  assert.equal(dev.f.get('notes.txt').toString(),'again');
  await up(p,'wled_presets_House.json','{"0":{}}');await asks(p,/presets backup/);await answer(p,'#ok');await wait(p);
  assert.equal(dev.f.get('presets.json').toString(),'{"0":{}}');assert.ok(!dev.f.has('wled_presets_House.json'));
  await up(p,'gd_c3_4m.gdu','x');await asks(p,/Open Updates/);await answer(p,'#no');
  await up(p,'broken.json','{');await asks(p,/valid JSON/);await answer(p,'#ok');assert.ok(!dev.f.has('broken.json'));
  await up(p,['a.txt','b.txt'],'x');await wait(p);assert.ok(dev.f.has('a.txt')&&dev.f.has('b.txt'));
  // No room: the old copy must survive.
  dev.used=261;await p.evaluate(()=>load());
  assert.equal(await p.getAttribute('#fs','class'),'full');
  await up(p,'big.txt','x'.repeat(9000));await asks(p,/only 1\.0 KB is free/);await answer(p,'#ok');
  assert.ok(!dev.f.has('big.txt'));dev.used=180;await p.evaluate(()=>load());

  // ---- Settings restart the controller; a PIN lock is explained ----
  await file(p,'cfg.json').click();await wait(p);
  await p.fill('#ta','{"id":{"name":"Home"}}');await p.click('#save');
  await asks(p,/Restart the controller/);
  const seen=dev.infos;await answer(p,'#ok');
  await p.waitForFunction(()=>/Saved on/.test(document.getElementById('st').textContent));
  assert.ok(dev.infos>seen,'waits for the controller');
  assert.equal(dev.f.get('cfg.json').toString(),'{"id":{"name":"Home"}}');
  dev.locked=true;await p.fill('#ta','{}');await p.click('#save');await answer(p,'#ok');
  await p.waitForFunction(()=>/Settings are locked/.test(document.getElementById('dlg').innerText));
  await answer(p,'#ok');assert.equal(await p.inputValue('#ta'),'{}','nothing typed is lost');
  await p.close();

  // ---- Desktop, small phone, light theme, link to a file ----
  const q=await open(device(),{viewport:{width:1280,height:800},url:'?file=/presets.json'});await wait(q);
  assert.ok(await q.locator('#list').isVisible()&&await q.locator('#ta').isVisible(),'side by side');
  assert.equal(await file(q,'presets.json').getAttribute('aria-current'),'true');
  await q.press('#ta','a');await q.keyboard.press('Control+s');await fits(q,'desktop');await shot(q,'desktop');await q.close();
  const s=await open(device(),{viewport:{width:320,height:568}});await fits(s,'small');
  await file(s,'notes.txt').click();await wait(s);await fits(s,'small editor');await shot(s,'small');await s.close();
  const l=await open(device(),{light:true});await shot(l,'light');await l.close();
  assert.deepEqual(errors,[]);
  console.log('Files page checks passed');
 }finally{await browser.close();servers.forEach(x=>x.close())}
})().catch(e=>{console.error(e);process.exitCode=1});
