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
