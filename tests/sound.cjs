// Sound settings on the Sports page: wiring, per-event sounds, previews and clip uploads.
const {chromium}=require('playwright');
const fs=require('fs'),assert=require('assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../web/sports.htm'),'utf8');
const shots=process.env.GD_SHOTS;

const sound={on:true,vol:50,max:70,brownout:false,bclk:-1,ws:-1,dout:-1,amp:-1,picks:[0,3,1,0,0,0,4,3,9,5,6,7],ready:false,playing:false,port:-1,library:[],error:''};
const info={name:'Den',ip:'192.168.1.50',arch:'ESP32-S3',fs:{u:600,t:9000},leds:{count:120},glowdeck:{version:'2.11.0',team:'DAL',league:'nhl',teamId:0,share:false,order:0,isHome:true,
  ntfy:'',alerts:3086,alertError:'',alertAge:-1,delay:20,limit:100,presets:Array(12).fill(0),armed:false,testing:false,active:'',held:'',pending:0,
  feed:'No game',error:'',age:5,state:'',away:'',home:'',as:-1,hs:-1,period:0,clock:'',inter:false,strength:'',log:[],
  mask:'255.255.255.0',gw:'192.168.1.1',nodes:[],receiversActive:0,colors:true,temporary:false,identifying:'',segs:0,sound}};
const keys=['pregame','start','goal','against','power','kill','intermission','period','overtime','shootout','win','loss'];

// A stereo 44.1 kHz WAV: 0.5 s of silence, 2 s of a 440 Hz tone, 0.5 s of silence.
function testWav(){
  const rate=44100,n=rate*3,b=Buffer.alloc(44+n*4);
  b.write('RIFF',0);b.writeUInt32LE(36+n*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);
  for(let i=0;i<n;i++){
    const v=i>=rate/2&&i<rate*2.5?Math.round(Math.sin(i*2*Math.PI*440/rate)*12000):0;
    b.writeInt16LE(v,44+i*4);b.writeInt16LE(v,46+i*4);
  }
  return b;
}
// The controller's view of an uploaded WAV: the name from LIST/INFO/INAM and the length.
function describe(id,wav){
  let name='',i=12,rate=0,ms=0;
  while(i+8<=wav.length){
    const tag=wav.toString('ascii',i,i+4),size=wav.readUInt32LE(i+4);
    if(tag==='fmt ')rate=wav.readUInt32LE(i+12);
    if(tag==='LIST'&&wav.toString('ascii',i+8,i+12)==='INFO'&&wav.toString('ascii',i+12,i+16)==='INAM')
      name=wav.subarray(i+20,i+20+wav.readUInt32LE(i+16)).toString('utf8').replace(/\0.*$/s,'');
    if(tag==='data'){ms=Math.floor(size/2*1000/rate);break}
    i+=8+size+(size&1);
  }
  return {id,name:name||'Sound '+(id+1),ms};
}
function parseUpload(req){
  const body=req.postDataBuffer(),type=req.headers()['content-type'];
  const boundary='--'+type.split('boundary=')[1];
  const start=body.indexOf('\r\n\r\n')+4,end=body.indexOf('\r\n'+boundary,start);
  const head=body.subarray(0,start).toString();
  return {name:head.match(/filename="([^"]+)"/)[1],wav:body.subarray(start,end)};
}

(async()=>{
const browser=await chromium.launch({headless:true});
try{
const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1});
p.setDefaultTimeout(10000);
const errors=[],writes=[],uploads=[],deletes=[],files=new Map();
let pinLocked=false;
p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin!=='http://wled.test')return r.abort();
  if(u.pathname==='/sports')return r.fulfill({body:html,contentType:'text/html'});
  if(u.pathname==='/json/info')return r.fulfill({json:info});
  if(u.pathname==='/json/state'&&req.method()==='GET')return r.fulfill({json:{seg:[{id:0,start:0,stop:120}]}});
  if(u.pathname==='/json/state'){
    const cmd=req.postDataJSON().glowdeck;
    writes.push(cmd);
    if(cmd.cmd==='sound'){
      if(pinLocked)sound.error='Unlock WLED settings before saving';
      else{Object.assign(sound,cmd.sound,{error:'',ready:cmd.sound.bclk>=0,port:cmd.sound.bclk>=0?1:-1})}
    }
    if(cmd.cmd==='clips')sound.library=[...files].map(([f,w])=>describe(+f.match(/\d+/)[0],w)).sort((a,b)=>a.id-b.id);
    return r.fulfill({json:{success:true}});
  }
  if(u.pathname==='/upload'){
    if(pinLocked)return r.fulfill({status:401,body:'Unlock'});
    const up=parseUpload(req);
    uploads.push(up);files.set(up.name,up.wav);
    return r.fulfill({body:'File Uploaded!'});
  }
  if(u.pathname==='/edit'){deletes.push(u.search);files.delete(u.searchParams.get('path').slice(1));return r.fulfill({body:'File deleted'})}
  return r.abort();
});
await p.goto('http://wled.test/sports');
await p.locator('#sound').waitFor();
assert(!(await p.locator('#sound').isHidden()),'Sound card shows when the firmware reports sound');
await p.click('#sound>summary');
assert.equal(await p.textContent('#sndstate'),'Not wired');
// Labels follow the event names; the defaults come from the controller.
assert.equal(await p.inputValue('#s_goal'),'1');
assert.equal(await p.inputValue('#s_win'),'6');
// Off, ten built-in sounds and Add a sound.
assert.equal(await p.locator('#s_goal option').count(),12);
assert.equal(await p.locator('#s_goal optgroup').count(),1);
assert.equal(await p.textContent('#sndvolout'),'50');
// Suggested wiring for this chip, with the microphone pins beside it.
await p.click('#sndpins>summary');
assert.match(await p.textContent('#sndhint'),/ESP32-S3: BCLK 12, LRCLK 11, DIN 13\. An I2S microphone for Audio Reactive can use SCK 4, WS 5, SD 6/);
// Incomplete and shared pins are refused before anything is sent.
await p.fill('#sndbclk','12');
await p.click('#sndsave');
assert.match(await p.textContent('#sndnote'),/Enter BCLK, LRCLK and DIN/);
await p.fill('#sndws','12');await p.fill('#snddout','13');
await p.click('#sndsave');
assert.equal(await p.evaluate(()=>document.getElementById('sndbclk').validationMessage),'Each signal needs its own GPIO.');
assert(!writes.some(w=>w.cmd==='sound'));
await p.click('#sndsuggest');
// The volume slider stops at the maximum; lowering the maximum pulls the volume down.
assert.equal(await p.getAttribute('#sndvol','max'),'70');
await p.fill('#sndmax','40');
assert.equal(await p.inputValue('#sndvol'),'40');
assert.equal(await p.textContent('#sndmaxout'),'40');
await p.fill('#sndmax','70');
await p.fill('#sndvol','70');
await p.selectOption('#s_period','10');
await p.click('#sndsave');
await p.waitForFunction(()=>document.getElementById('sndnote').textContent==='Sound saved.');
const saved=writes.find(w=>w.cmd==='sound');
assert.deepEqual(saved.sound,{on:true,vol:70,max:70,picks:[0,3,1,0,0,0,4,10,9,5,6,7],bclk:12,ws:11,dout:13,amp:-1});
assert.equal(await p.textContent('#sndstate'),'Ready');
// Preview plays the row's current choice at the slider's volume, saved or not.
await p.selectOption('#s_win','8');
await p.click('#s_win ~ .play');
await p.waitForFunction(()=>!document.getElementById('sndsave').disabled);
assert.deepEqual(writes.at(-1),{cmd:'play',event:'win',pick:8,vol:70});
assert(await p.locator('#s_pregame ~ .play').isDisabled(),'Off has nothing to play');
// Polling keeps unsaved choices.
await p.evaluate(()=>poll());
assert.equal(await p.inputValue('#s_win'),'8');

// Adding a sound from an event's menu: pick a file, name it, upload. The upload is a
// trimmed mono 16-bit WAV named in its INFO chunk, and the event now uses it.
const chooser=p.waitForEvent('filechooser');
await p.selectOption('#s_goal','new');
await (await chooser).setFiles({name:'big_goal-horn.wav',mimeType:'audio/wav',buffer:testWav()});
assert.equal(await p.inputValue('#sndname'),'big goal horn');
assert.equal(await p.inputValue('#s_goal'),'1','the menu stays on the old sound until the upload is done');
await p.fill('#sndname','Stadium horn');
await p.click('#sndup');
await p.waitForFunction(()=>/Stadium horn added/.test(document.getElementById('sndnote').textContent));
assert.equal(uploads.length,1);
const {name,wav}=uploads[0];
assert.equal(name,'gdc-0.wav');
assert.equal(wav.toString('ascii',0,4),'RIFF');
assert.equal(wav.readUInt16LE(20),1);   // PCM
assert.equal(wav.readUInt16LE(22),1);   // mono
assert.equal(wav.readUInt32LE(24),22050);
assert.equal(wav.readUInt16LE(34),16);
const head=wav.indexOf('data')+8;
assert.equal(wav.readUInt32LE(4),wav.length-8,'RIFF size covers the INFO chunk');
assert.deepEqual(describe(0,wav).name,'Stadium horn');
const secs=wav.readUInt32LE(head-4)/2/22050;
assert(secs>1.95&&secs<2.05,'silence trimmed: '+secs);
assert.equal(wav.length,head+wav.readUInt32LE(head-4));
let peak=0;
for(let i=head;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));
assert(peak>28000&&peak<=29200,'normalized to -1 dBFS: '+peak);
assert(Math.abs(wav.readInt16LE(head))<500&&Math.abs(wav.readInt16LE(wav.length-2))<500,'faded ends');
assert.equal(await p.inputValue('#s_goal'),'100');
assert.equal(await p.locator('#s_goal option:checked').textContent(),'Stadium horn');
// The same sound can play for another event: every menu lists it by name.
await p.selectOption('#s_win',{label:'Stadium horn'});
assert.equal(await p.inputValue('#s_win'),'100');
await p.waitForFunction(()=>/Team goal, Victory/.test(document.querySelector('#sndclips .clip small').textContent));
assert.match(await p.textContent('#sndclips .clip small'),/^2\.0 s · /);
assert.equal(await p.textContent('#sndspace'),'1/16 · 8400 KB free');
await p.click('#sndclips .play');
await p.waitForFunction(()=>!document.getElementById('sndsave').disabled);
assert.deepEqual(writes.at(-1),{cmd:'play',event:'goal',pick:100,vol:70});
await p.click('#sndsave');
await p.waitForFunction(()=>document.getElementById('sndnote').textContent==='Sound saved.');
assert.deepEqual(writes.at(-1).sound.picks,[0,3,100,0,0,0,4,10,9,5,100,7]);
if(shots)await p.locator('#sound').screenshot({path:path.join(shots,'sound-phone.png')});
// The layout fits a phone.
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

// Add a sound from the library: it takes the next free id and no event changes.
// Little free space picks a lower sample rate.
info.fs={u:8900,t:9000};
await p.evaluate(()=>poll());
const again=p.waitForEvent('filechooser');
await p.click('#sndnew');
await (await again).setFiles({name:'Crowd chant.mp3',mimeType:'audio/wav',buffer:testWav()});
await p.click('#sndup');
await p.waitForFunction(()=>/Crowd chant added/.test(document.getElementById('sndnote').textContent));
assert.equal(uploads[1].name,'gdc-1.wav');
assert.equal(uploads[1].wav.readUInt32LE(24),16000);
assert.equal(await p.locator('#s_loss optgroup').nth(1).locator('option').count(),2);
assert.equal(await p.inputValue('#s_loss'),'7');
// Cancel leaves everything as it was.
const cancel=p.waitForEvent('filechooser');
await p.click('#sndnew');
await (await cancel).setFiles({name:'x.wav',mimeType:'audio/wav',buffer:testWav()});
await p.click('#sndcancel');
assert(await p.locator('#sndadd').isHidden());
assert.equal(uploads.length,2);
// Out of space: a clear error.
info.fs={u:8990,t:9000};
await p.evaluate(()=>poll());
const full=p.waitForEvent('filechooser');
await p.click('#sndnew');
await (await full).setFiles({name:'horn.wav',mimeType:'audio/wav',buffer:testWav()});
await p.click('#sndup');
await p.waitForFunction(()=>/Not enough storage/.test(document.getElementById('sndnote').textContent));
assert.equal(uploads.length,2);
// Not audio at all.
const junk=p.waitForEvent('filechooser');
await p.click('#sndnew');
await (await junk).setFiles({name:'notes.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('hello')});
await p.click('#sndup');
await p.waitForFunction(()=>/isn.t audio/.test(document.getElementById('sndnote').textContent));
// Locked settings.
info.fs={u:600,t:9000};pinLocked=true;
await p.evaluate(()=>poll());
const locked=p.waitForEvent('filechooser');
await p.click('#sndnew');
await (await locked).setFiles({name:'horn.wav',mimeType:'audio/wav',buffer:testWav()});
await p.click('#sndup');
await p.waitForFunction(()=>/Unlock WLED settings first/.test(document.getElementById('sndnote').textContent));
await p.click('#sndsave');
await p.waitForFunction(()=>/Unlock WLED settings before saving/.test(document.getElementById('sndnote').textContent));
pinLocked=false;sound.error='';
// Removing a sound turns off the events that used it.
p.once('dialog',d=>{assert.match(d.message(),/Remove Stadium horn.*Team goal, Victory will be set to Off/);d.accept()});
await p.click('#sndclips .clip:first-child .del');
await p.waitForFunction(()=>/Stadium horn removed/.test(document.getElementById('sndnote').textContent));
assert.equal(deletes[0],'?func=delete&path=/gdc-0.wav');
assert.equal(await p.inputValue('#s_goal'),'0');
assert.equal(await p.inputValue('#s_win'),'0');
assert.equal(await p.locator('#sndclips .clip').count(),1);
// A saved pick whose sound is gone shows as missing until it's changed.
await p.click('#sndsave');
await p.waitForFunction(()=>document.getElementById('sndnote').textContent==='Sound saved.');
sound.picks[3]=105;
await p.evaluate(()=>poll());
assert.equal(await p.locator('#s_against option:checked').textContent(),'Missing sound');
// Stop sound.
await p.click('#sndstop');
await p.waitForFunction(()=>!document.getElementById('sndstop').disabled);
assert.deepEqual(writes.at(-1),{cmd:'hush'});
// Basketball has no penalty kill: its sound row is hidden like its other settings.
await p.evaluate(()=>{document.getElementById('league').value='nba';relabel('nba')});
assert(await p.locator('#s_kill').evaluate(e=>e.closest('.snd').hidden));
assert.equal(await p.evaluate(()=>document.getElementById('s_power').closest('.snd').firstChild.textContent),'Crunch time');

// After a brownout restart the card explains it until the settings are saved.
Object.assign(sound,{brownout:true,error:''});
await p.evaluate(()=>poll());
await p.waitForFunction(()=>document.getElementById('sndstate').textContent==='Power dipped');
assert.match(await p.textContent('#sndnote'),/restarted from low power/);
sound.brownout=false;

// Firmware without sound hides the card.
const plain=await browser.newPage();
await plain.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.pathname==='/sports')return r.fulfill({body:html,contentType:'text/html'});
  if(u.pathname==='/json/info'){const i=structuredClone(info);delete i.glowdeck.sound;return r.fulfill({json:i})}
  if(u.pathname==='/json/state')return r.fulfill({json:{seg:[]}});
  return r.abort();
});
await plain.goto('http://wled.test/sports');
await plain.waitForFunction(()=>document.getElementById('lightstatus').textContent==='Stopped');
assert(await plain.locator('#sound').isHidden());
assert.deepEqual(errors,[]);
console.log('Sound settings tests passed');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
