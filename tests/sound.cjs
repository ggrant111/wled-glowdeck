// Sound settings on the Sports page: wiring, per-event sounds, previews and clip uploads.
const {chromium}=require('playwright');
const fs=require('fs'),assert=require('assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../web/sports.htm'),'utf8');
const shots=process.env.GD_SHOTS;

const sound={on:true,vol:50,max:70,brownout:false,bclk:-1,ws:-1,dout:-1,amp:-1,picks:[0,3,1,0,0,0,4,3,9,5,6,7],ready:false,playing:false,port:-1,clips:0,error:''};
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
const errors=[],writes=[],uploads=[],deletes=[];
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
    if(cmd.cmd==='clips')sound.clips=uploads.length&&!deletes.length?1<<keys.indexOf('goal'):0;
    return r.fulfill({json:{success:true}});
  }
  if(u.pathname==='/upload'){
    if(pinLocked)return r.fulfill({status:401,body:'Unlock'});
    uploads.push(parseUpload(req));
    return r.fulfill({body:'File Uploaded!'});
  }
  if(u.pathname==='/edit'){deletes.push(u.search);return r.fulfill({body:'File deleted'})}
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
assert.equal(await p.locator('#s_goal option').count(),12);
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

// Your clip: choosing it opens the file picker; the upload is a trimmed mono 16-bit WAV.
const chooser=p.waitForEvent('filechooser');
await p.selectOption('#s_goal','255');
await (await chooser).setFiles({name:'horn.wav',mimeType:'audio/wav',buffer:testWav()});
await p.waitForFunction(()=>/Clip ready/.test(document.getElementById('sndnote').textContent));
assert.equal(uploads.length,1);
const {name,wav}=uploads[0];
assert.equal(name,'gds-goal.wav');
assert.equal(wav.toString('ascii',0,4),'RIFF');
assert.equal(wav.readUInt16LE(20),1);   // PCM
assert.equal(wav.readUInt16LE(22),1);   // mono
assert.equal(wav.readUInt32LE(24),22050);
assert.equal(wav.readUInt16LE(34),16);
const secs=wav.readUInt32LE(40)/2/22050;
assert(secs>1.95&&secs<2.05,'silence trimmed: '+secs);
let peak=0;
for(let i=44;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));
assert(peak>28000&&peak<=29200,'normalized to -1 dBFS: '+peak);
assert(Math.abs(wav.readInt16LE(44))<500&&Math.abs(wav.readInt16LE(wav.length-2))<500,'faded ends');
assert.equal(await p.textContent('#s_goal ~ .clip small'),'Clip uploaded');
assert.equal(await p.textContent('#s_goal ~ .clip button'),'Replace');
if(shots)await p.locator('#sound').screenshot({path:path.join(shots,'sound-phone.png')});
// The layout fits a phone.
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

// Little free space: a lower sample rate, then a clear error.
info.fs={u:8900,t:9000};
await p.evaluate(()=>poll());
const again=p.waitForEvent('filechooser');
await p.click('#s_goal ~ .clip button');
await (await again).setFiles({name:'horn.wav',mimeType:'audio/wav',buffer:testWav()});
await p.waitForFunction(()=>/Clip ready/.test(document.getElementById('sndnote').textContent));
assert.equal(uploads[1].wav.readUInt32LE(24),16000);
info.fs={u:8990,t:9000};
await p.evaluate(()=>poll());
const full=p.waitForEvent('filechooser');
await p.click('#s_goal ~ .clip button');
await (await full).setFiles({name:'horn.wav',mimeType:'audio/wav',buffer:testWav()});
await p.waitForFunction(()=>/Not enough storage/.test(document.getElementById('sndnote').textContent));
assert.equal(uploads.length,2);
// Not audio at all.
const junk=p.waitForEvent('filechooser');
await p.click('#s_goal ~ .clip button');
await (await junk).setFiles({name:'notes.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('hello')});
await p.waitForFunction(()=>/isn.t audio/.test(document.getElementById('sndnote').textContent));
// Locked settings.
info.fs={u:600,t:9000};pinLocked=true;
await p.evaluate(()=>poll());
const locked=p.waitForEvent('filechooser');
await p.click('#s_goal ~ .clip button');
await (await locked).setFiles({name:'horn.wav',mimeType:'audio/wav',buffer:testWav()});
await p.waitForFunction(()=>/Unlock WLED settings first/.test(document.getElementById('sndnote').textContent));
await p.click('#sndsave');
await p.waitForFunction(()=>/Unlock WLED settings before saving/.test(document.getElementById('sndnote').textContent));
pinLocked=false;sound.error='';
// Remove a clip: the event falls back to Off until a sound is chosen.
p.once('dialog',d=>d.accept());
await p.click('#s_goal ~ .clip button:nth-of-type(2)');
await p.waitForFunction(()=>/Clip removed/.test(document.getElementById('sndnote').textContent));
assert.equal(deletes[0],'?func=delete&path=/gds-goal.wav');
assert.equal(await p.inputValue('#s_goal'),'0');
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
