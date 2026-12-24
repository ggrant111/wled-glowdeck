// Exercise the browser renderer without a device, wall clock or network.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname+'/../web/glowdeck/index.js','utf8');
const paint = vm.runInNewContext(source.slice(source.indexOf('function gdDot('),
  source.indexOf('const gdVisible='))+'\ngdPaint');
function sample(fx,t,look){
  const row=[];
  const ctx={clearRect(){},beginPath(){},arc(){},fill(){row.push(this.fillStyle)}};
  paint({fx,look,getContext:()=>ctx,remove(){}},t);
  return row;
}
const ids=[26,30,8,63,9,33,99,94,24,14];
const clips=ids.map(id=>Array.from({length:32},(_,i)=>sample(id,i/32)));
for(const frames of clips){
  assert(frames.every(f=>f.length===20 && f.every(c=>!c.includes('NaN'))));
  assert(new Set(frames.map(String)).size>1);
}
assert.equal(new Set(clips.map(String)).size,ids.length);
assert.equal(new Set(sample(8,.2)).size,1); // Colorloop fills the whole strip
assert.equal(new Set(sample(9,.2)).size,20); // Rainbow spans the strip
const on=row=>row.filter(c=>c!=='#314354').length;
assert(on(sample(26,.3))>on(sample(24,.3))); // blink vs short strobe
assert.equal(on(sample(14,.1)),5);
assert.notDeepEqual(sample(14,.1),sample(14,.3));
assert.equal(sample(999,0).length,0);
console.log('Ten Rainbow previews passed motion and pattern checks');

// Active C3 effect IDs, including the 1D particle effects, excluding Copy Segment which needs another segment.
const available = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 115, 116, 117, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 140, 141, 143, 144, 145, 147, 148, 151, 155, 156, 157, 158, 159, 161, 163, 179, 184, 185, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 218, 219, 221, 222];
const patterns = new Map();
for(const id of available) {
  const frames = Array.from({length:45},(_,k)=>sample(id,k/11));
  assert(frames.every(row=>row.length===20 && row.every(c=>!c.includes('NaN'))), 'bad preview '+id);
  const key=JSON.stringify(frames);
  assert(!patterns.has(key),'identical previews '+id+' and '+patterns.get(key));
  patterns.set(key,id);
}
assert.equal(sample(77,0).length,0);
console.log(patterns.size+' distinct C3 samples');

// Selected colors and palettes replace the illustrative hues.
const orange={c1:[255,120,0],bg:null,pal:null};
assert.deepEqual(new Set(sample(0,.3,orange)),new Set(['rgb(255,120,0)']));
assert(sample(28,.3,{...orange,bg:[0,0,200]}).includes('rgb(0,0,90)')); // Chase background is Color 2
assert(sample(9,.2,orange).every(c=>c.startsWith('hsl'))); // Rainbow ignores Color 1 without a palette
const ramp={c1:[255,120,0],bg:null,pal:x=>[255*x,0,255*(1-x)]};
const fade=sample(9,.2,ramp);
assert(fade.every(c=>c.startsWith('rgb(')) && new Set(fade).size>10); // Rainbow follows the palette
assert.equal(sample(0,.3,ramp)[0],'rgb(0,0,255)'); // Solid with a palette starts at its first color
console.log('Previews follow selected colors and palettes');


// 1D particle effects animate and use their own patterns.
for(let id=202;id<=216;id++){
  const frames=Array.from({length:24},(_,k)=>String(sample(id,k/8)));
  assert(new Set(frames).size>4,'static particle preview '+id);
}
console.log('15 particle previews animate');

// The five new architectural effect IDs use the same integer sampling as firmware.
const arch=vm.runInNewContext(source.slice(source.indexOf('function gdDot('),
  source.indexOf('const gdVisible='))+'\ngdArchSample');
let hash=2166136261;
const variants=[{sx:88,ix:48,c1:56,c2:48,c3:0},{sx:0,ix:0,c1:0,c2:255,c3:0},
  {sx:255,ix:255,c1:255,c2:255,c3:31},{sx:25,ix:216,c1:49,c2:77,c3:12}];
for(const c of variants)for(let id=223;id<228;id++)for(const ms of [0,400,1000,999999,0xffffffff])
  for(let i=0;i<21;i++)for(const b of arch(id,i,21,ms/1000,c))hash=Math.imul(hash^b,16777619)>>>0;
assert.equal(hash.toString(16),'d387ca51','native/render preview sample parity');
const look={c1:[255,120,20],accent:[40,170,255],bg:[15,15,15],arch:variants[0]};
const clipsArch=[];
for(let id=223;id<228;id++){
 const frames=Array.from({length:24},(_,k)=>sample(id,k/8,look));
 assert(frames.every(f=>f.length===20&&f.every(x=>!x.includes('NaN'))));
 assert(id===223?new Set(frames.map(String)).size===1:new Set(frames.map(String)).size>1);
 clipsArch.push(JSON.stringify(frames));
}
assert.equal(new Set(clipsArch).size,5,'all five architectural effects have distinct previews');
assert(arch(226,2,18,0.4,variants[0]).join()===arch(226,15,18,0.4,variants[0]).join(),'gable symmetry');
console.log('Five architectural previews and native sample parity passed');
const boom=vm.runInNewContext(source.slice(source.indexOf('function gdBoom('),source.indexOf('function gdBoomRGB('))+'\ngdBoom');
let boomHash=2166136261;
for(const [sx,ix,c1,c2,o1,o2] of [[128,150,70,170,false,true],[128,255,0,0,true,false],[0,0,255,255,false,false],[255,255,255,255,true,true]])
 for(const n of [21,250])for(const ms of [0,900,1650,2400,3500,999999,0xfffff])for(let i=0;i<n;i++)
  for(const v of boom(i,n,ms,{sx,ix,c1,c2,o1,o2}))boomHash=Math.imul(boomHash^v,16777619)>>>0;
console.log('Sonic boom browser parity='+boomHash.toString(16));
assert.equal(boomHash.toString(16),'5f486b8d','sonic boom native/browser parity');

// Layered compositing uses the same immutable scene definitions, independent
// clocks, masks and blend operators on both sides of the WLED API.
const layered=vm.runInNewContext(source.slice(source.indexOf('function gdDot('),
  source.indexOf('const gdVisible='))+'\n({prepare:gdLayerPrepare,rgb:gdLayerRGB,blend:gdLayerBlend,preset:gdLayerPreset})');
const layeredControls=[
 {sx:80,ix:80,c1:50,c2:22,c3:13,o1:false,o2:false,o3:false},
 {sx:0,ix:0,c1:0,c2:0,c3:0,o1:false,o2:false,o3:false},
 {sx:255,ix:255,c1:255,c2:255,c3:31,o1:false,o2:false,o3:false},
 {sx:90,ix:12,c1:70,c2:100,c3:7,o1:true,o2:true,o3:true},
 {sx:90,ix:12,c1:70,c2:100,c3:7,o1:false,o2:false,o3:true}
];
const layeredLook={c1:[0x55,0xb4,0xff],bg:[0x11,0x0c,0x09],accent:[0xff,0x77,0x20]};
let layeredHash=2166136261;
for(const c of layeredControls)for(let id=228;id<232;id++)for(const ms of [0,400,1000,999999,0xffffffff]){
 const frame=layered.prepare(id,ms/1000,c);
 for(let i=0;i<31;i++)for(const x of layered.rgb(frame,i,31,layeredLook))layeredHash=Math.imul(layeredHash^x,16777619)>>>0;
}
assert.equal(layeredHash.toString(16),'abc2a204','layered native/browser RGB sample parity');
const layerClips=[];
for(let id=228;id<232;id++){
 const frames=Array.from({length:32},(_,i)=>sample(id,i/8,{...layeredLook,arch:layeredControls[0]}));
 assert(frames.every(f=>f.length===20&&f.every(x=>!x.includes('NaN'))));
 assert(new Set(frames.map(String)).size>1,'moving layered preview '+id);
 layerClips.push(JSON.stringify(frames));
}
assert.equal(new Set(layerClips).size,4);
const start=layered.prepare(228,1.234,layeredControls[0]);
const stoppedPrimary=layered.prepare(228,1.234,{...layeredControls[0],sx:0});
assert.notEqual(start.layers[0].shift,stoppedPrimary.layers[0].shift);
assert.equal(start.layers[1].shift,stoppedPrimary.layers[1].shift);
const disabled=layered.prepare(228,1.234,{...layeredControls[0],o1:true,o2:true});
assert.equal(disabled.layers[1].l[11],0);
assert.equal(disabled.layers[2].l[11],0);
assert(Array.from({length:31},(_,i)=>i).some(i=>String(layered.rgb(start,i,31,layeredLook))!==String(layered.rgb(disabled,i,31,layeredLook))));
assert.equal(layered.preset(228,{o3:true}).layers[1][1],0);
console.log('Four layered previews and native RGB sample parity passed');
let roofHash=2166136261;
for(const c of layeredControls)for(let id=233;id<237;id++)for(const ms of [0,400,1000,999999,0xffffffff]){
 const frame=layered.prepare(id,ms/1000,c);
 for(let i=0;i<31;i++){
  const px=layered.rgb(frame,i,31,layeredLook);
  for(const x of px)roofHash=Math.imul(roofHash^x,16777619)>>>0;
  if(id===234)assert.deepEqual(px,layered.rgb(frame,30-i,31,layeredLook),'symmetric peak sweep');
 }
}
assert.equal(roofHash.toString(16),'2bd11a02','roofline native/browser RGB sample parity');
console.log('Roofline browser parity='+roofHash.toString(16));
const roofClips=[];
for(let id=233;id<237;id++){
 const frames=Array.from({length:32},(_,i)=>sample(id,i/8,{...layeredLook,arch:layeredControls[0]}));
 assert(frames.every(f=>f.length===20&&f.every(x=>!x.includes('NaN'))),'valid roofline '+id);
 assert(new Set(frames.map(String)).size>1,'moving roofline '+id);
 roofClips.push(JSON.stringify(frames));
 const frame=layered.prepare(id,1.234,layeredControls[0]);
 assert(Array.from({length:72},(_,i)=>i).some(i=>String(layered.rgb(frame,i,72,layeredLook))!==String(layered.rgb(frame,i,72,{...layeredLook,pal:()=>[0,255,0]}))),'roofline palette '+id);
}
assert.equal(new Set([...layerClips,...roofClips]).size,8);
console.log('Four roofline previews, motion, palette and symmetry passed');

// Custom scene codec and native RGBW parity (same fixture as tests/scenes.cpp).
const custom=vm.runInNewContext(source.slice(source.indexOf('function gdDot('),source.indexOf('const gdVisible='))+
 '\n({encode:gdSceneEncode,decode:gdSceneDecode,crc:gdSceneCRC,prepare:gdLayerPrepareScene,rgba:gdSceneRGBA,color:gdSceneColor,preset:gdLayerPreset,randomize:gdSceneRandomize,hsl:gdSceneHsl,timeline:gdSceneFrame,timelineTime:gdTimelineTime})');
const fixture=custom.preset(228,layeredControls[0]);
fixture.name='Roofline Test';fixture.base=custom.color(0x07030509);fixture.background=255;
fixture.layers[2][3]=0;fixture.layers.push([2,3,3,3,64,63,65535,255,255,0,255,120,255,255,255,255]);
fixture.from=Array.from({length:4},(_,i)=>custom.color(0x48300011+i*0x01234567));
fixture.to=Array.from({length:4},(_,i)=>custom.color(0x10ffb400+i*0x01001011));
const hex=custom.encode(fixture);assert.equal(hex.length,258);assert.equal(custom.crc(hex),0xaf40f33f);
assert.equal(custom.encode(custom.decode(hex)),hex);
assert.equal(custom.decode(custom.encode(null)),null);
assert.throws(()=>custom.decode(hex.slice(0,56)+'05'+hex.slice(58)));
assert.throws(()=>custom.encode({...fixture,name:'"bad'}));
let customHash=2166136261;
for(const ms of [0,400,1000,999999,0xffffffff]){
 const frame=custom.prepare(fixture,ms/1000);
 for(let i=0;i<31;i++)for(const x of custom.rgba(fixture,frame,i,31))customHash=Math.imul(customHash^x,16777619)>>>0;
}
assert.equal(customHash,0xb5dd877e);
assert.equal(sample(232,.3,{custom:fixture}).length,20);
console.log('Custom scene wire codec and native RGBW sample parity passed');

// V2 wire format, native RGBW parity, all playback modes and keyframe ramps.
const tf=JSON.parse(JSON.stringify(fixture));
const key=(from,to,tick,motion,layer,pattern,direction,opacity,color,pulse)=>({from:custom.color(from),to:custom.color(to),tick,motion,layer,pattern,direction,opacity,color,pulse});
tf.timeline={duration:100,mode:0,keys:[
 key(0xff007700,0x114499ff,20,5120,0,2,1,125,66,20),
 key(0x220000ff,0x55ffaa00,20,0,1,3,2,255,0,0),
 key(0x10991122,0x000033ff,50,0,0,4,3,0,0,0),
 key(0x330088ff,0x99004422,80,65535,3,5,0,220,255,255),
 key(0x7700ffff,0x01020304,100,1024,1,0,1,80,100,23)]};
const th=custom.encode(tf);
assert.equal(th.length,554);assert.equal(custom.crc(th),0xeed4f0be);
assert.equal(custom.encode(custom.decode(th)),th);
assert.throws(()=>custom.decode(th.slice(0,-2)+'01'),'reject nonzero padding');
assert.throws(()=>custom.decode(th.slice(0,264)+'09'+th.slice(266)),'reject excess key count');
assert.throws(()=>custom.encode({...tf,timeline:{...tf.timeline,keys:[tf.timeline.keys[0],tf.timeline.keys[0]]}}),'reject duplicate keyframes');
assert.throws(()=>custom.encode({...tf,timeline:{...tf.timeline,duration:9}}),'reject short duration');
let timelineHash=2166136261;
for(let mode=0;mode<3;mode++){
 tf.timeline.mode=mode;
 for(const ms of [0,1,999,1000,1001,1999,2000,2001,4999,5000,8000,9999,10000,10001,19999,20000,0xffffffff]){
  const frame=custom.timeline(tf,ms/1000);
  for(let i=0;i<31;i++)for(const x of custom.rgba(tf,frame,i,31))timelineHash=Math.imul(timelineHash^x,16777619)>>>0;
 }
}
assert.equal(timelineHash,0x1d20248f,'timeline C++/JS RGBW parity');
tf.timeline.mode=0;
assert.equal(custom.timelineTime(tf.timeline,10000),0);
assert.equal(custom.timelineTime({...tf.timeline,mode:1},12000),8000);
assert.equal(custom.timelineTime({...tf.timeline,mode:2},12000),10000);
const one=JSON.parse(JSON.stringify(fixture));
one.layers=one.layers.slice(0,1);one.from=[[0,0,0,0]];one.to=one.to.slice(0,1);
one.layers[0][0]=0;one.layers[0][6]=0;one.layers[0][7]=0;one.layers[0][8]=0;one.layers[0][11]=50;one.layers[0][12]=0;one.layers[0][13]=0;
one.timeline={duration:20,mode:2,keys:[key(0xffaa5500,0,20,2560,0,1,1,250,100,0)]};
const middle=custom.timeline(one,1);
assert.equal(String(middle.from[0]),'85,42,0,127');
assert.equal(middle.layers[0].l[11],150);assert.equal(middle.layers[0].l[6],1280);
assert.equal(middle.layers[0].shift,640%middle.layers[0].period);assert.equal(middle.layers[0].hue,25);
assert.equal(middle.layers[0].l[0],0);
assert.equal(custom.timeline(one,2).layers[0].l[0],1);
assert.equal(JSON.stringify(custom.timeline(one,2)),JSON.stringify(custom.timeline(one,9)));
assert.equal(custom.encode(tf),th,'preview never mutates the draft');
assert.equal(sample(232,1.2,{custom:tf}).length,20);
console.log('Timeline v2 codec and all playback modes: parity '+timelineHash.toString(16));

// Random suggestions are valid native scene records, use the requested hue
// relationships, and never mutate or alter timing in the original draft.
function rng(seed){let x=seed>>>0;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296}}
function hue(c){
 const [r,g,b]=c.map(x=>x/255),m=Math.max(r,g,b),d=m-Math.min(r,g,b);
 return d?((m===r?(g-b)/d:m===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0;
}
const circularError=(a,b)=>Math.abs((a-b+540)%360-180);
const modes={complementary:180,split:150,analogous:30,triadic:120,monochromatic:0};
assert.equal(String(custom.hsl(0,1,.5)),'255,0,0,0');
assert.equal(String(custom.hsl(120,1,.5)),'0,255,0,0');
assert.equal(String(custom.hsl(240,1,.5)),'0,0,255,0');
const original=custom.encode(fixture),randomScenes=new Set(),autoModes=new Set();
for(let k=1;k<=100;k++){
 // Mix the seeds to cover each harmony in automatic selection, not just
 // nearby xorshift states whose first sample would be nearly identical.
 const seed=Math.imul(k,0x9e3779b9);
 for(const [mode,delta] of Object.entries(modes)){
  const generated=custom.randomize(fixture,mode,false,rng(seed));
  const s=generated.scene,encoded=custom.encode(s);
  assert.equal(generated.harmony,mode);
  assert.equal(custom.encode(custom.decode(encoded)),encoded);
  assert.equal(s.name,fixture.name);
  assert(s.layers.length>=2&&s.layers.length<=4);
  assert(s.layers.every(l=>l[6]>=512&&l[6]<=18*256&&l[8]<=28&&l[9]>=175));
  assert(circularError((hue(s.from[1])-hue(s.from[0])+360)%360,delta)<2.1,mode+' hue relationship');
  for(const c of [s.base,...s.from,...s.to])assert.equal(c[3],0);
  randomScenes.add(encoded);
  const frame=custom.prepare(s,1.25);
  for(let i=0;i<72;i++)assert(custom.rgba(s,frame,i,72).every(x=>Number.isInteger(x)&&x>=0&&x<=255));
  const recolor=custom.randomize(fixture,mode,true,rng(seed)).scene;
  assert.equal(JSON.stringify(recolor.layers),JSON.stringify(fixture.layers));
  assert.equal(recolor.name,fixture.name);
  assert.equal(recolor.base[3],fixture.base[3]);
  assert.equal(String(recolor.from.map(c=>c[3])),String(fixture.from.map(c=>c[3])));
  assert.equal(String(recolor.to.map(c=>c[3])),String(fixture.to.map(c=>c[3])));
  assert.notEqual(custom.encode(recolor),original);
  assert.equal(custom.encode(fixture),original);
 }
 autoModes.add(custom.randomize(fixture,'auto',false,rng(seed)).harmony);
}
assert.equal(autoModes.size,5);
assert(randomScenes.size>480);
console.log('Scene randomizer: 500 generated and 500 recolored scenes, harmony, bounds and immutability verified');

// Colors only recolors timeline endpoints and preserves all non-color fields.
const timelineOriginal=custom.encode(tf),recolor=custom.randomize(tf,'triadic',true,rng(42)).scene;
assert.equal(custom.encode(tf),timelineOriginal);
const timing=t=>JSON.stringify(t.keys.map(({from,to,...k})=>k));
assert.equal(timing(tf.timeline),timing(recolor.timeline));
assert.equal(String(tf.timeline.keys.map(k=>k.from[3])),String(recolor.timeline.keys.map(k=>k.from[3])));
assert.notEqual(custom.encode(recolor),timelineOriginal);
assert.equal(custom.randomize(tf,'triadic',false,rng(42)).scene.timeline,undefined);
console.log('Timeline randomizer compatibility passed');

// Curated presets ship as browser data. Every timeline is a valid v2
// scene, every direct preset uses a registered roofline effect and the
// default main/accent gradient, and all 18 animations have distinct frames.
const holiday=vm.runInNewContext(source.slice(source.indexOf('function gdDot('),source.indexOf('const gdVisible='))+
 '\n({catalog:GD_HOLIDAY_CATALOG,native:gdHolidayNative,scene:gdHolidayScene,encode:gdSceneEncode,decode:gdSceneDecode,frame:gdSceneFrame,pixel:gdSceneRGBA,prepare:gdLayerPrepare,rgb:gdLayerRGB})');
assert.equal(holiday.catalog.length,9);
const holidayNames=new Set(),holidayClips=new Set(),holidayEffects=new Set();
for(const theme of holiday.catalog){
 const native=holiday.native(theme),timeline=holiday.scene(theme),s=timeline.scene;
 assert(!holidayNames.has(native.name)&&!holidayNames.has(timeline.name));holidayNames.add(native.name);holidayNames.add(timeline.name);
 holidayEffects.add(native.state.fx);assert([233,234,235,236].includes(native.state.fx));
 assert.equal(native.state.pal,0);assert.equal(native.state.fxdef,false);
 assert(native.state.col.every(c=>c.length===3&&c.every(x=>Number.isInteger(x)&&x>=0&&x<=255)));
 const encoded=holiday.encode(s);assert.equal(encoded.length,554);
 assert.equal(holiday.encode(holiday.decode(encoded)),encoded);
 assert(s.timeline.keys.length<=8&&s.timeline.keys.length>=2);
 const n=56,look={c1:native.state.col[0],bg:native.state.col[1],accent:native.state.col[2]};
 const nativeFrames=Array.from({length:12},(_,i)=>{
  const f=holiday.prepare(native.state.fx,i/2,native.state);
  return Array.from({length:n},(_,j)=>holiday.rgb(f,j,n,look));
 });
 const sceneFrames=Array.from({length:12},(_,i)=>{
  const f=holiday.frame(s,s.timeline.duration/10*i/12);
  return Array.from({length:n},(_,j)=>holiday.pixel(s,f,j,n));
 });
 assert(new Set(nativeFrames.map(String)).size>1,'animated native '+native.name);
 assert(new Set(sceneFrames.map(String)).size>1,'animated scene '+s.name);
 holidayClips.add(JSON.stringify(nativeFrames));holidayClips.add(JSON.stringify(sceneFrames));
 if(s.timeline.mode===0){
  const first=holiday.frame(s,0,true),last=holiday.frame(s,s.timeline.duration/10,true);
  for(let j=0;j<n;j++)assert.equal(String(holiday.pixel(s,first,j,n)),String(holiday.pixel(s,last,j,n)),s.name+' seamless loop boundary');
 }
}
assert.equal(holidayNames.size,18);assert.equal(holidayClips.size,18);assert.equal(holidayEffects.size,4);
console.log('18 holiday presets: nine native, nine timeline, valid data, distinct animation clips and seamless loop boundaries');

// Theme recolor: stable repeated endpoints, no mutation or timing changes,
// RGBW preserved, all nine themes and all nine timeline templates.
const themes=vm.runInNewContext(source.slice(source.indexOf('function gdDot('),source.indexOf('const gdVisible='))+
 '\n({theme:gdColorTheme,recolor:gdThemeRecolor,scale:gdSceneScale,scene:gdHolidayScene,catalog:GD_HOLIDAY_CATALOG,encode:gdSceneEncode,decode:gdSceneDecode})');
for(const original of themes.catalog){
 const scene=themes.scene(original).scene;
 const before=themes.encode(scene);
 for(let i=0;i<9;i++){
  const themed=themes.recolor(scene,themes.theme(i));
  assert.equal(themes.encode(themes.decode(themes.encode(themed))),themes.encode(themed));
  assert.equal(JSON.stringify(themed.layers),JSON.stringify(scene.layers));
  assert.equal(JSON.stringify(themed.timeline.keys.map(({from,to,...k})=>k)),JSON.stringify(scene.timeline.keys.map(({from,to,...k})=>k)));
  for(const k of themed.timeline.keys.filter(k=>k.tick===themed.timeline.duration)){
   assert.equal(String(k.from),String(themed.from[k.layer]));
   assert.equal(String(k.to),String(themed.to[k.layer]));
  }
  const scaled=themes.scale(themed,50,50);
  assert.equal(scaled.layers[0][6],Math.round(themed.layers[0][6]/2));
  assert.equal(scaled.timeline.keys[0].opacity,Math.round(themed.timeline.keys[0].opacity/2));
  assert.equal(themes.encode(themes.decode(themes.encode(scaled))),themes.encode(scaled));
 }
 assert.equal(themes.encode(scene),before);
}
const withWhite=JSON.parse(JSON.stringify(tf));withWhite.from[0][3]=87;
assert.equal(themes.recolor(withWhite,themes.theme(0)).from[0][3],87);
console.log('81 theme/timeline combinations, endpoint continuity, color preservation and live motion/intensity scaling verified');

// Portable v1 JSON is a lossless exchange format, not WLED API state.
const exchange=vm.runInNewContext(source.slice(source.indexOf('function gdDot('),source.indexOf('const gdVisible='))+
 '\n({to:gdSceneToPortable,from:gdSceneFromPortable,parse:gdSceneImportText,encode:gdSceneEncode,decode:gdSceneDecode,scene:gdHolidayScene,catalog:GD_HOLIDAY_CATALOG,randomize:gdSceneRandomize,prompt:gdSceneAIPrompt})');
const records=[fixture,tf,...exchange.catalog.map(t=>exchange.scene(t).scene)];
for(let i=0;i<150;i++)records.push(exchange.randomize(records[i%11],'triadic',i%2===0,rng(i+1000)).scene);
for(const r of records){
 const data=exchange.encode(r),portable=exchange.to(r),json=JSON.stringify(portable);
 assert.equal(exchange.encode(exchange.parse(json)),data,'portable JSON must round-trip exactly');
 assert.equal(exchange.encode(exchange.parse('```json\n'+json+'\n```')),data,'AI fenced JSON');
 assert.equal(exchange.encode(exchange.parse(JSON.stringify({gdScene:{id:123,slot:7,expected:0,data},seg:{start:9999,fx:0},on:false}))),data,'legacy installer extracts only scene data');
}
const mini={format:'glowdeck-scene',version:1,name:'Example Import',layers:[
 {colorA:'#ff0000',pattern:'bands',opacity:100},
 {colorA:'#00FF00',colorB:'#ffcc66',whiteA:21,whiteB:32,pattern:'comet',direction:'center-out',speed:2.5}],
 timeline:{duration:12.5,keyframes:[
 {time:8,layer:2,opacity:220,colorA:'#fff8ee'},
 {time:1,layer:2,speed:9.25,whiteB:0},
 {time:3,layer:1,opacity:0}]}};
const imported=exchange.from(mini);
assert.equal(imported.timeline.duration,125);
assert.equal(imported.timeline.keys[0].motion,9.25*256);
assert.equal(imported.timeline.keys[2].motion,9.25*256,'inherit previous value on same layer after sort');
assert.equal(imported.timeline.keys[2].from[3],21);
assert.equal(imported.timeline.keys[2].to[3],0);
assert.equal(imported.timeline.keys[2].pattern,3);
assert.equal(imported.timeline.keys[2].opacity,220);
assert.equal(imported.layers[1][3],3);
for(const change of [
 x=>x.version=2,x=>x.name='<img onerror=alert(1)>',x=>x.layers=[],x=>x.layers.push(...x.layers,...x.layers),
 x=>x.layers[0].colorA='red',x=>x.layers[0].speed=256,x=>x.layers[0].opacity=-1,
 x=>x.layers[0].width='8',x=>x.layers[0].pulseMin=200,x=>{x.layers[0].pulseMin=200;x.layers[0].pulseMax=100},
 x=>x.layers[0].foo=1,x=>x.timeline.duration=121,x=>x.timeline.duration=12.55,
 x=>x.timeline.keyframes[0].time=0,x=>x.timeline.keyframes[0].time=12.6,x=>x.timeline.keyframes[0].layer=0,
 x=>x.timeline.keyframes.push(x.timeline.keyframes[0]),x=>x.timeline.keyframes.push(...Array(8).fill(x.timeline.keyframes[0])),
 x=>x.timeline.keyframes[0].blend='screen',x=>x.seg={fx:232}
]){
 // pulseMin=200 alone is valid with default 255; check only invalid cases.
 const copy=JSON.parse(JSON.stringify(mini));change(copy);
 if(copy.layers?.[0]?.pulseMin===200&&copy.layers[0].pulseMax===undefined)continue;
 assert.throws(()=>exchange.from(copy),'reject malformed scene '+JSON.stringify(copy));
}
assert.throws(()=>exchange.parse('x'.repeat(65537)));
assert.throws(()=>exchange.parse('{"seg":{"fx":232,"c3":7}}'),/not a scene/);
assert.throws(()=>exchange.parse('{"gdScene":{"data":"'+ '00'.repeat(129)+'"}}'),/empty scene/);
const promptExample=exchange.prompt().match(/^\{"format":.*\}$/m)[0]; // one line, as the answer should be
assert(exchange.parse(promptExample).timeline);
console.log(records.length+' portable scenes round-tripped; partial keyframe inheritance, legacy compatibility, AI prompt and rejection tests passed');
