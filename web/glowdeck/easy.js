// GlowDeck's simple screens: Lights, Looks, Change it, Schedule, Sports and Settings.
// The markup is in index.htm; index.js holds the controller state and talks to WLED.
//
// Rules the screens follow:
// - A look is an effect with colors and speed already chosen, under a plain name (EZ_LOOKS).
// - Changes reach the lights at once and can be undone. Zones waits for Apply.
// - Every effect, slider and setting stays available under Settings, Advanced.
const EZ_HASH={home:'Lights',looks:'Looks',tune:'Change',own:'Color',look:'Look',zones:'Zones',schedule:'Schedules',sports:'Sports',settings:'Settings',fix:'Fix',adv:'Advanced',presets:'Presets',segments:'Segments'};
// Main, background and accent colors of the themes in index.htm.
const EZ_THEMES=[['30b6ff','0a2a8c','7de8ff'],['ff7a2f','b3126a','ffc24a'],['57d96a','0b5a3a','c8e86a'],['ffbe78','7a2e00','ffe2b8']];
// Look settings compared to tell whether the lights still match the loaded preset.
const EZ_CMP=['start','stop','on','fx','pal','col','sx','ix','c1','c2','c3','o1','o2','o3','bri','rev','mi','bm'];
// Name|mood|effect|speed|intensity|main, background and accent color|palette|name of the intensity slider|search words.
// Palette 4 blends the three colors; 0 leaves the effect to use them itself.
const EZ_LOOKS=`Aurora|Calm|38|24|128|19e38a,5a6bff,1fd0c4|50|Width|northern green
Ocean|Calm|101|90|128|14b8ff,0a2a9c,7be9ff|4|Wave shape|blue water
Candle|Calm|102|96|200|ff8a1f,200800,ffd08a|0|Flicker|warm cozy orange
Breathing|Calm|2|70|128|9b4aff,1a0838,5b4be0|0||purple pulse
Clouds|Calm|218|24|32|8fb8ff,e9f1ff,b8a6ff|4|Amount|soft white
Sunrise|Calm|233|22|144|ff6a1f,5a1030,ffd08a|0|Width|morning orange
Fireplace|Nature|45|110|190|ff5a0a,300800,ffb03a|0|Flicker|fire cozy warm orange
Falling stars|Nature|236|60|88|8fa8ff,060e38,eef4ff|0|Width|night blue meteor
Rain|Nature|43|128|128|3a8bff,000612,9fd0ff|0|How heavy|blue water
Thunderstorm|Nature|57|128|128|eef4ff,060a20,8fa8ff|0|How long|lightning flashes
Lake|Nature|75|80|128|0a7a8c,0a2a8c,30d6c8|4||teal water calm
Twinkle|Sparkle|80|90|170|ffc98a,1a0a00,ffe8cc|2|How many|fairy warm white
Glitter|Sparkle|87|60|128|ff4aac,9b4aff,ffffff|4|How many|pink purple
Fireworks|Sparkle|89|128|128|ffffff,000000,ffd21a|11|Burst size|party
Ripples|Sparkle|79|110|128|00d4e7,02102a,7be9ff|4|How many|blue water
Rainbow|Party|9|90|128|ff2d2d,24e05a,1f8bff|0|Width|pride
Color chase|Party|28|110|90|1f8bff,ff1f7a,ffd21a|0|Block size|marquee
Comets|Party|59|100|60|ff7a1a,c02dff,00d4e7|4|Tail length|
Dance floor|Party|68|64|128|9b4aff,00d4e7,ff4aac|4||disco beat
Sonic Boom|Party|237|128|150|30b6ff,000000,ff7a1a|0|How many waves|rocket
Christmas|Holidays|54|40|60|ff1010,00b828,fff4ea|0|Bulb size|xmas red green white
Candy cane|Holidays|54|50|90|ff1010,fff4ea,ff1010|0|Stripe width|christmas xmas red white
Roofline|Outdoor|223|0|48|ffbe78,2a1400,ffbe78|0|Light width|house warm white
Color bands|Outdoor|224|70|60|ff4aac,0a0a30,1f8bff|0|Band width|house
Roof peak|Outdoor|226|70|70|ffbe78,301000,ff9000|0|Width|house gable
Sound bars|Music|132|128|128|24e05a,000000,ff2d2d|11|How sensitive|meter mic
Beat splash|Music|134|128|140|00d4e7,000000,c02dff|11|Splash size|mic
DJ lights|Music|159|128|128|ffffff,000000,ffffff|0||mic party`.split('\n').map(x=>{
 const [n,m,fx,sx,ix,c,pal,d,w]=x.split('|');
 return {n,m,d,w,s:{fx:+fx,sx:+sx,ix:+ix,pal:+pal,col:c.split(',').map(h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)))}};
});
const EZ_ONE={n:'One color',m:'',w:'solid plain steady white',s:{fx:0,sx:128,ix:128,pal:0,col:[[255,190,120],[0,0,0],[0,0,0]]}};
const EZ_MOODS=['All','Calm','Nature','Sparkle','Party','Holidays','Outdoor','Music'];
const EZ_MIX='A mix of looks';
const EZ_START=['Aurora','Fireplace','Ocean','Twinkle','Rainbow','Candle'];
// Screens that share a section, and where Back goes.
const EZ_SEC={own:'look',fix:'settings',adv:'settings'},EZ_UP={zones:'settings',fix:'settings',adv:'settings',own:'tune'},EZ_ANY=['look','presets','segments'];
const ezSvg=p=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const EZ_FWD='m9 5 7 7-7 7';
const ezHex=h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16));

function ezInit(){
 const el=gId('ez');
 gId('ezDir').innerHTML=GS_DIR.map((x,i)=>`<button type="button" data-i="${i}">${x[0]}</button>`).join('');
 el.addEventListener('click',ezClick);
 // Brightness, and the two sliders on Change it. Send while dragging, but not on every pixel.
 for(const r of el.querySelectorAll('.ezD input')){
  const k=r.closest('.ezD').dataset.k;let last=0;
  const send=()=>{last=Date.now();k?requestJson({seg:ezTargets().map(g=>({id:g.id,[k]:+r.value}))}):setBri()};
  r.oninput=()=>{ez.drag=true;ezDial(r);if(Date.now()-last>150)send()};
  r.onchange=()=>{ez.drag=false;ezDial(r);send()};
 }
 // Holiday looks come from the same library as the holiday animations.
 GD_HOLIDAY_CATALOG.forEach((t,i)=>{if(i)EZ_LOOKS.push({n:i===6?'Fourth of July':t.holiday,m:'Holidays',d:'Width',w:i===6?'usa red white blue':'',s:gdHolidayNative(t).state})});
 gId('ezQ').oninput=()=>ezDraw();
 const hue=gId('ezHue');
 hue.oninput=()=>{const c=cpick.color.hsv;cpick.color.hsv={h:+hue.value,s:c.s<20?100:c.s,v:c.v<20?100:c.v}};
 hue.onchange=()=>setColor(0);
 const tune=gId('tune'),hex=gId('hexw');
 tune.addEventListener('input',gdReadouts);
 for(const r of tune.querySelectorAll('input'))r.setAttribute('aria-label',r.parentNode.title);
 // Safari blurs a text input before delivering a tap on the submit button.
 gId('hexc').onfocus=e=>{hex.classList.add('editing');e.target.select()};
 d.addEventListener('pointerdown',e=>{
  if(hex.contains(e.target)||!hex.classList.contains('editing'))return;
  hex.classList.remove('editing');gId('hexc').blur();updatePSliders();
 });
 gId('ezZn').onchange=e=>ezZone(t=>{t.n=e.target.value.trim()});
 gId('ezZl').onchange=e=>{const t=ezSel();if(t)ezResize(gsNum(e.target.value)-(t.stop-t.start))};
 // Hold + or − to keep going.
 for(const b of el.querySelectorAll('.ezStep button')){
  let tm,n=0;const stop=()=>clearTimeout(tm),go=()=>{ezResize(b.dataset.d*(n++>12?5:1));tm=setTimeout(go,n<2?450:90)};
  b.onpointerdown=e=>{if(e.button)return;n=0;go()};
  b.onpointerup=b.onpointerleave=b.onpointercancel=stop;
  b.onclick=e=>{if(!e.detail)ezResize(+b.dataset.d)}; // keyboard
 }
 if(window.ResizeObserver)new ResizeObserver(()=>ezDraw()).observe(gId('ezStrip'));
 setInterval(ezPaint,80);
}

// ---------- moving between screens ----------
function ezGo(at,push=true){
 if(at==='zones'&&isM)at='segments'; // zones are one-dimensional; a matrix keeps its own editor
 if(at===ez.at)return;
 if(ez.at==='zones'&&at!=='segments'&&gsDirty())return gsMenu('Keep these zones?',[
  ['Apply zones',()=>{gsApply();if(gs.applied)ezLeave(at,push)}],
  ['Discard changes',()=>{gsDiscard();ezLeave(at,push)},'danger'],
  ['Keep editing',()=>history.replaceState(null,'','#Zones')]]);
 ezLeave(at,push);
}
function ezLeave(at,push){
 const was=ez.at;ez.at=at;
 d.body.dataset.ez=at;
 if(isInfo)toggleInfo();
 if(isNodes)toggleNodes();
 const panel=gId('gdPanel');
 // Sports stays loaded behind the other screens, so coming back is instant. Its status checks
 // pause meanwhile. Another controller's page may be older and unable to pause, so drop that one.
 const away=at!=='sports',f=panel.querySelector('iframe');
 if(!away)gdSports();
 else if(f&&f.dataset.origin!==location.origin||!f&&panel.firstChild)gdSportsDrop();
 panel.inert=away;
 gdSportsPause(away);
 _C.inert=at!=='presets'&&at!=='segments';
 if(at==='segments')setTimeout(gsRender);
 if(at==='schedule'){if(!sc.ok&&!sc.loading&&lastinfo.ver&&!gdBusy)scLoad();scRender()}
 if(at==='zones'){gs.hist=[];gs.fut=[]}
 if(at==='look'){ez.hist=[];gdKey='';gdRender()}
 if(at==='tune'&&was!=='own'||at==='own'&&was!=='tune')ez.hist=[];
 if(at==='looks')gId('ezQ').value='';
 // These open from several places. Back returns there.
 if(was&&EZ_ANY.includes(at)&&!EZ_ANY.includes(was))ez.up=was;
 gId('ezT').textContent={looks:'Looks',look:'All effects',zones:'Zones',presets:'My looks',segments:'Zone editor',fix:'Fix a problem',adv:'Advanced'}[at]||'';
 ezRender();size();
 if(push&&location.hash!=='#'+EZ_HASH[at])history[was&&location.hash?'pushState':'replaceState'](null,'','#'+EZ_HASH[at]);
 ezDraw();
 if(was)(gId('ezTop').hidden&&gId('ez').querySelector('section:not([hidden]) h1')||gId('ezT')).focus?.({preventScroll:true});
}
function ezBack(){ezGo(ez.at==='tune'||ez.at==='own'&&ezSolid()?ez.from:EZ_UP[ez.at]||EZ_ANY.includes(ez.at)&&ez.up||'home')}
// Links from the Sports page and old bookmarks still work.
function ezRoute(){
 const h=location.hash.slice(1);
 if(h==='Colors'||h==='Effects'){ez.tab=h==='Colors'?'color':'fx';return ezGo('look',false)}
 ezGo(Object.keys(EZ_HASH).find(k=>EZ_HASH[k]===h)||'home',false);
}
// Called at the end of size(): the original pages, the Sports frame and toasts sit between
// the screen's header and the tab bar.
function ezSize(){
 const nav=gId('ezNav');if(!nav)return;
 const rail=wW>=900,old=ez.at==='presets'||ez.at==='segments';
 sCol('--th',old?gId('ezTop').offsetHeight+'px':'0px');
 sCol('--bh',rail||!nav.offsetHeight?'0px':nav.offsetHeight+'px');
 sCol('--ezl',rail&&nav.offsetWidth?nav.offsetWidth+'px':'0px');
}

// ---------- state ----------
function ezLive(){return gdSegLive().slice().sort((a,b)=>a.start-b.start||a.id-b.id)}
function ezKey(){return JSON.stringify(ezLive().map(g=>EZ_CMP.map(k=>g[k])))}
function ezSaved(id,key){
 ez.loaded=id;ez.key=key;
 try{sessionStorage.setItem(gdK('ezL'),JSON.stringify([id,key]))}catch(e){}
}
// After every state from the controller. WLED forgets the preset on the first change, so
// remember which one was loaded and compare the lights with it.
function ezState(s){
 ez.nl=s.nl;
 if(!ez.loaded)try{[ez.loaded,ez.key]=JSON.parse(sessionStorage.getItem(gdK('ezL')))||[0,'']}catch(e){}
 const id=s.pl>0?s.pl:s.ps;
 if(id>0)ezSaved(id,ezKey());
 ez.edited=!!ez.loaded&&ezKey()!==ez.key;
}
function ezReset(){Object.assign(ez,{look:'',hist:[],loaded:0,key:'',edited:false,ids:[],nl:null,strip:'',grid:''})}
function ezLoaded(){return ez.loaded>0&&isObj(pJson[ez.loaded])?ez.loaded:0}
// Undo: remember the look before each change this page sends.
function ezNote(cmd){
 if(ez.undoing)return;
 if(cmd.ps||cmd.pd||cmd.playlist){ez.hist=[];return}
 if(!cmd.seg)return;
 const keys=[...new Set([].concat(cmd.seg).flatMap(Object.keys))];
 if(keys.includes('stop')){ez.hist=[];return}
 if(!keys.some(k=>GS_LOOK.includes(k)))return;
 // Repeated changes to the same setting in quick succession are one step.
 const sig=keys.join()+csel,now=Date.now(),same=sig===ez.sig&&now-ez.sigT<900&&!keys.includes('fx');
 ez.sig=sig;ez.sigT=now;
 if(same)return;
 ez.hist.push(ezLive().map(g=>{const o={id:g.id,fxdef:false};for(const k of GS_LOOK)if(g[k]!=null)o[k]=g[k];return o}));
 if(ez.hist.length>30)ez.hist.shift();
}
function ezUndo(){
 const seg=ez.hist.pop();if(!seg)return;
 ez.sig='';ez.undoing=true;requestJson({seg});ez.undoing=false;
 ezDraw();
}

// ---------- zones on the strip ----------
function ezItems(){return ez.at==='zones'?gs.draft:ezLive().map(g=>({...g,k:'L'+g.id}))}
function ezNm(t,i,n){return t.n||(n===1?'Whole strip':'Zone '+(i+1))}
function ezSel(){return gsItem(gs.sel)||gs.draft[0]}
function ezTargets(){const L=ezLive(),s=L.filter(g=>g.sel);return s.length?s:L.filter(g=>g.id===gs.main).slice(0,1)}
function ezPick(ids){
 const L=ezLive(),cur=L.filter(g=>g.sel).map(g=>g.id);
 if(ids.length===cur.length&&ids.every(i=>cur.includes(i)))return;
 for(const g of gs.live)g.sel=ids.includes(g.id); // show the choice before the controller answers
 gdSegPick(ids);
}
function ezTapZone(k){
 if(ez.at==='zones'){gs.sel=k;return ezDraw()}
 const id=+k.slice(1),all=ezLive().map(g=>g.id),s=ezTargets();
 ezPick(ez.at==='look'&&s.length===1&&s[0].id===id?all:[id]);
 ezGo('look');ezDraw();
}
function ezZone(fn){const t=ezSel();if(t)gsDo(()=>fn(t))}
// Resizing moves the boundary shared with the next zone (or the previous one, for the last).
function ezResize(by){
 const t=ezSel();if(!t||!by)return;
 const N=gsN(),nx=gs.draft.find(u=>u!==t&&u.start===t.stop),pv=gs.draft.find(u=>u!==t&&u.stop===t.start);
 const len=u=>u.stop-u.start,free=()=>Math.min(N,...gs.draft.filter(u=>u.start>=t.stop).map(u=>u.start))-t.stop;
 by=Math.max(by,1-len(t));
 if(nx){by=Math.min(by,len(nx)-1);if(by)gsDo(()=>{t.stop+=by;nx.start+=by})}
 else if(pv&&t.stop>=N){by=Math.min(by,len(pv)-1);if(by)gsDo(()=>{t.start-=by;pv.stop-=by})}
 else{by=Math.min(by,free());if(by)gsDo(()=>{t.stop+=by})}
}
function ezSplit(n){
 const old=gs.draft,names={1:[''],2:['Left','Right'],3:['Left','Center','Right']}[n];
 let p=0;
 const rows=gsTake(old,gsSplitL(gsN(),n).map((len,i)=>gsNew({n:names?names[i]:'Zone '+(i+1),start:p,stop:p+=len})));
 gsDo(()=>{gs.draft=rows});
 gs.sel=rows[0].k;ezDraw();
}

// ---------- drawing ----------
function ezDraw(){if(!ez.raf)ez.raf=requestAnimationFrame(()=>{ez.raf=0;ezRender()})}
const EZ_WORD={sx:['Slow','Medium','Fast'],ix:['Less','Medium','More']};
function ezDial(r){
 const l=r.closest('.ezD'),v=r.value/r.max;
 r.style.setProperty('--p',v*100+'%');
 l.querySelector('small').textContent=l.dataset.k?EZ_WORD[l.dataset.k][v<.34?0:v<.67?1:2]:Math.max(1,Math.round(v*100))+'%';
}
const ezOnly=(el,on)=>{if(el.hidden===on)el.hidden=!on};
function ezRender(){
 const at=ez.at,strip=gId('ezStrip');if(!at)return;
 const sec=EZ_SEC[at]||at;
 for(const k in EZ_HASH){const s=gId('ez'+k[0].toUpperCase()+k.slice(1));if(s)ezOnly(s,k===sec)}
 const sub=!['home','schedule','sports','settings'].includes(at),tune=at==='tune'||at==='own',home=at==='home';
 ezOnly(gId('ezName'),at==='home');ezOnly(gId('ezPwr'),at==='home');
 for(const i of ['ezBack','ezT'])ezOnly(gId(i),sub);
 ezOnly(gId('ezUndo'),at==='look'||tune);gId('ezUndo').disabled=!ez.hist.length;ezOnly(gId('ezSave'),at==='look');
 ezOnly(gId('ezTop'),sub||at==='home');ezOnly(gId('ezNav'),!sub);ezOnly(gId('ezApply'),at==='zones');
 for(const b of gId('ezNav').children)b.dataset.go===at?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
 gId('ezSync').setAttribute('aria-checked',!!syncSend);
 ezOnly(strip,at==='look'||at==='zones');
 ezOnly(gId('ezWall'),home||tune);ezOnly(gId('ezNow'),home||at==='looks');ezOnly(gId('ezKeep'),tune);
 if(home||at==='looks')ezNow();
 ezWhere(tune);
 if(!strip.hidden)ezStrip();
 ({home:ezHome,looks:ezLooks,tune:ezTune,look:ezLook,own:ezLook,zones:ezZones,schedule:ezTimer,settings:ezRows,fix:ezRows,adv:ezRows})[at]?.();
}
function ezStrip(){
 const items=ezItems(),zones=ez.at==='zones',tg=new Set(ez.at==='look'?ezTargets().map(g=>'L'+g.id):zones?[ezSel()?.k]:[]),box=gId('ezStrip');
 const key=JSON.stringify([ez.at,items.map(t=>[t.k,t.n,t.start,t.stop])]);
 if(key!==ez.strip){
  ez.strip=key;
  box.innerHTML=items.map((t,i)=>`<button type="button" data-k="${t.k}" style="flex-grow:${Math.max(1,t.stop-t.start)}"><canvas height="44" aria-hidden="true"></canvas><span>${esc(ezNm(t,i,items.length))}</span></button>`).join('');
 }
 [...box.children].forEach((b,i)=>{
  const sel=tg.has(b.dataset.k);
  b.setAttribute('aria-pressed',sel);
  b.setAttribute('aria-label',(zones?'Select ':'Edit ')+ezNm(items[i],i,items.length));
 });
}
// One simulated LED of a segment: v of vl along it, t seconds.
function ezLed(g,v,vl,t){
 const k=gsLookOf(g);
 if(k.custom)return gdSceneDisplay(gdSceneRGBA(k.custom,gdSceneFrame(k.custom,t),v,vl));
 if(g.fx===232)return k.c0;
 if(gdLayered(g.fx))return gdLayerRGB(gdLayerPrepare(g.fx,t,k.arch),v,vl,k);
 return gdArch(g.fx)?gdArchRGB(g.fx,v,vl,t,k):gsDotRGB(g.fx,Math.min(19,Math.floor(v/vl*20)),t*(.35+(g.sx??128)/170),k);
}
function ezDots(cv,cols,glow){
 const dpr=devicePixelRatio||1,W=Math.round(cv.clientWidth*dpr),H=Math.round(cv.clientHeight*dpr);
 if(!W||!H)return;
 if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}
 const x=cv.getContext('2d'),w=W/cols.length,r=Math.min(w*.34,3.5*dpr);
 x.clearRect(0,0,W,H);
 cols.forEach((c,i)=>{
  x.fillStyle=`rgb(${c.map(n=>n|0)})`;
  x.shadowColor=x.fillStyle;x.shadowBlur=glow&&c[0]+c[1]+c[2]>30?12*dpr:0;
  x.beginPath();x.arc((i+.5)*w,H/2,r,0,7);x.fill();
 });
}
// Light falling down a wall from the strip above it, or the same colors filling a tile.
function ezWash(cv,cols,wall){
 const dpr=devicePixelRatio||1,W=Math.round(cv.clientWidth*dpr),H=Math.round(cv.clientHeight*dpr);
 if(!W||!H)return;
 if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}
 const x=cv.getContext('2d'),n=cols.length,g=x.createLinearGradient(0,0,W,0),css=c=>`rgb(${c.map(v=>v|0)})`;
 cols.forEach((c,i)=>g.addColorStop((i+.5)/n,css(c)));
 x.globalCompositeOperation='source-over';
 x.fillStyle=g;x.fillRect(0,0,W,H);
 if(!wall)return;
 const f=x.createLinearGradient(0,0,0,H),w=W/n,s=Math.min(w*.5,7*dpr),b=14*dpr;
 f.addColorStop(0,'#000');f.addColorStop(.45,'#0008');f.addColorStop(1,'#0000');
 x.globalCompositeOperation='destination-in';x.fillStyle=f;x.fillRect(0,0,W,H);
 x.globalCompositeOperation='source-over';x.fillStyle='#050506';x.fillRect(0,0,W,b);
 cols.forEach((c,i)=>{x.fillStyle=css(c.map(v=>v+(255-v)*(isOn?.35:.08)));x.fillRect((i+.5)*w-s/2,(b-s)/2,s,s)});
}
function ezPaint(){
 if(d.hidden||!lastinfo.leds)return;
 const box=gId('ezStrip'),wall=gId('ezWall'),t=gdMotion.matches?2.3:performance.now()/1600,k=.3+.7*gId('sliderBri').value/255;
 const draw=!wall.hidden||!box.hidden&&box.firstChild;if(!draw)return;
 const items=ezItems(),px=isM?null:gsCompose(t);
 const at=(g,j,n)=>{
  if(!isOn||!g)return [26,27,32];
  const len=g.stop-g.start,c=px?px[g.start+Math.floor((j+.5)/n*len)]||[0,0,0]:ezLed(g,j,n,t);
  return c.map(v=>v*k);
 };
 if(!wall.hidden){
  const n=gsC(Math.round(wall.clientWidth/16),12,60),N=Math.max(1,...items.map(g=>g.stop));
  return ezWash(wall,Array.from({length:n},(_,j)=>at(px?{start:0,stop:N}:items[Math.floor(j/n*items.length)],j,n)),1);
 }
 [...box.children].forEach((b,i)=>{
  const cv=b.firstChild,n=gsC(Math.round(cv.clientWidth/11),3,60);if(!items[i])return;
  ezDots(cv,Array.from({length:n},(_,j)=>{const o=at(items[i],j,n);return o[0]+o[1]+o[2]<24?[26,27,32]:o}),true);
 });
}

// ---------- looks ----------
// What a set of zones looks like, for a tile. A single moment can be nearly dark (rain, comets), so add others to it.
function ezTile(cv,segs){
 const m=Math.min(segs.length,6),n=24/m,at=t=>Array.from({length:24},(_,v)=>{
  const z=Math.floor(v/n),g=segs[z];
  return ezLed({...g,c3:g.fx===232&&g.c3===8?-1:g.c3},Math.floor(v-z*n),Math.ceil(n),t);
 });
 let c=at(2.3);
 for(let t=3;t<7&&c.reduce((a,x)=>a+x[0]+x[1]+x[2],0)<6e3;t+=.7){const o=at(t);c=c.map((x,i)=>x.map((v,j)=>Math.max(v,o[i][j])))}
 ezWash(cv,c.map(x=>x.map(v=>Math.max(v,24))));
}
const ezHas=l=>!l.s.fx||gdHolidayHasFx(l.s.fx);
const ezSame=(a,b)=>!!a&&!!b&&[0,1,2].every(i=>a[i]===b[i]);
const ezSolid=()=>ezTargets()[0]?.fx===0;
// The named look a zone is playing: the same effect, and the same main color if several looks share it.
function ezLookOf(g){
 if(!g)return;
 const all=[EZ_ONE,...EZ_LOOKS].filter(l=>l.s.fx===g.fx);
 return all.find(l=>ezSame(l.s.col[0],g.col?.[0])&&ezSame(l.s.col[1],g.col?.[1]))||all.find(l=>l.n===ez.look)||all[0];
}
function ezName(){
 const id=ezLoaded();if(id)return pJson[id].n||'Look '+id;
 const live=ezLive(),n=[...new Set(live.map(g=>g.fx===232&&gdSceneAt(g.c3)?.name||ezLookOf(g)?.n||gsFx(g.fx)))];
 return n.length>1?EZ_MIX:n[0]||'';
}
function ezPlay(l){
 const live=ezLive();if(!live.length)return;
 ez.look=l.n;ezSaved(0,'');
 requestJson({on:true,seg:live.map(g=>({id:g.id,on:true,frz:false,bm:0,sel:true,fxdef:true,...l.s}))});
}
// Draw a grid of looks. Items are [attribute, name, zones to picture, note].
function ezGrid(box,key,items,on){
 if(box.dataset.h!==key){
  box.dataset.h=key;
  box.innerHTML=items.map(([a,n,,note])=>`<button type="button" class="ezT" ${a}>${note?`<small>${note}</small>`:'<canvas aria-hidden="true"></canvas>'}<span>${esc(n)}</span></button>`).join('');
  items.forEach((x,i)=>{if(!x[3])ezTile(box.children[i].firstChild,x[2])});
 }
 [...box.children].forEach((b,i)=>b.setAttribute('aria-pressed',isOn&&on(items[i])));
}
// What the pictures depend on. Palettes and effect data arrive after the first screen.
const ezReady=()=>[Object.keys(palettesData||{}).length,fxdata?.length,eJson?.length,gdSceneSlots.length,wW];
function ezNow(){
 const id=ezLoaded(),l=ezLookOf(ezLive()[0]),g=ezLive()[0],[b,s]=gId('ezNow').firstChild.children;
 const ch=id?ez.edited:l?.s.fx&&ezName()===ez.look&&(g.sx!==l.s.sx||g.ix!==l.s.ix||!ezSame(g.col[0],l.s.col[0]));
 b.textContent=isOn?ezName():'Lights are off';
 s.textContent=!isOn?'Tap a look to turn them on':lastinfo.live?'Another app is controlling them':ch?'Changed, not saved yet':id&&isPlaylist(id)?'Playing a mix':'On your lights now';
}
function ezHome(){
 gId('ezName').setAttribute('aria-label',gId('namelabel').textContent+', choose lights');
 gId('ezHost').textContent=gdRemote&&' at '+gdRemote;
 const lost=gId('connind').dataset.s==='r';
 ezOnly(gId('connind'),lost);ezOnly(gId('ezLost'),lost);
 const p=gId('ezPwr');p.setAttribute('aria-pressed',isOn);p.lastChild.textContent=isOn?'On':'Off';
 ezDial(gId('sliderBri'));
 // Your looks (the quick-load ones if you chose any), then ready-made ones until there are six.
 const ids=ez.ids.slice(0,12),names=ids.map(i=>(pJson[i].n||'').toLowerCase()),cur=ezLoaded();
 const items=ids.map(i=>{
  const segs=gdPresetSegs(pJson[i]).filter(g=>Number.isFinite(g.fx)),note=isPlaylist(i)?'Mix':pJson[i].on===false?'Turns the lights off':segs.length?'':'Special';
  return [`data-p="${i}"`,pJson[i].n||'Look '+i,segs,note];
 }).concat(EZ_START.filter(n=>!names.includes(n.toLowerCase())).map(n=>EZ_LOOKS.find(l=>l.n===n)).filter(ezHas).slice(0,Math.max(0,6-ids.length)).map(l=>['data-l="'+l.n+'"',l.n,[l.s]]));
 const now=!cur&&ezName();
 ezGrid(gId('ezPre'),JSON.stringify([ids.map(i=>pJson[i]),ezReady()]),items,x=>x[0]===`data-p="${cur}"`||x[0]===`data-l="${now}"`);
}
function ezLooks(){
 const q=gId('ezQ').value.trim().toLowerCase(),m=gId('ezMoods');
 if(!m.firstChild)m.innerHTML=EZ_MOODS.map(x=>`<button type="button" class="ezC" data-mood="${x}">${x}</button>`).join('');
 for(const b of m.children)b.setAttribute('aria-pressed',!q&&b.dataset.mood===ez.mood);
 const all=[EZ_ONE,...EZ_LOOKS].filter(ezHas),list=q?all.filter(l=>(l.n+' '+l.m+' '+l.w).toLowerCase().includes(q)):all.filter(l=>ez.mood==='All'||l.m===ez.mood);
 ezOnly(gId('ezMusic'),ez.mood==='Music'&&!q&&gdSound===false);
 const now=!ezLoaded()&&ezName(),box=gId('ezAll');
 ezGrid(box,JSON.stringify([q,ez.mood,ezReady()]),list.map(l=>['data-l="'+l.n+'"',l.n,[l.s]]),x=>x[1]===now);
 if(!list.length)box.innerHTML='<p>No look by that name. Try a color, a holiday or a word like calm.</p>';
}
function ezWhere(show){
 const box=gId('ezWhere'),L=ezLive(),tg=ezTargets(),all=tg.length===L.length;
 ezOnly(box,show&&L.length>1);if(box.hidden)return;
 const h='<button type="button" class="ezC" data-w="">All</button>'+L.map((g,i)=>`<button type="button" class="ezC" data-w="${g.id}">${esc(ezNm(g,i,L.length))}</button>`).join('');
 if(box.dataset.h!==h){box.dataset.h=h;box.innerHTML=h}
 for(const b of box.children)b.setAttribute('aria-pressed',b.dataset.w?!all&&tg.some(g=>g.id==b.dataset.w):all);
}
const EZ_SETS=['Original','Ocean','Sunset','Forest','Candlelight','My own'];
const ezCss=c=>`rgb(${c.slice(0,3)})`;
function ezTune(){
 const g=ezTargets()[0];if(!g)return;
 const l=ezLookOf(g),c=gdCaps(g.fx),can=hasRGB&&(g.fx===232||c.cols>0||c.pal),box=gId('ezSets');
 gId('ezT').textContent=ezName();
 ezOnly(box,can);ezOnly(gId('ezNoC'),!can);
 const cols=[l?.s.col||g.col,...EZ_THEMES.map(t=>t.map(ezHex)),g.col],hit=cols.slice(0,5).findIndex(x=>[0,1,2].every(i=>ezSame(x[i],g.col?.[i])));
 const on=hit<0?5:hit,h=cols.map((x,i)=>{
  const p=!i&&l?.s.pal>5&&gdPalette(l.s.pal)||!i&&g.fx===9&&(v=>gsHsl(v*360,.9,.5)),s=i===5&&on<5?[]:p?[0,.2,.4,.6,.8].map(p).map(v=>v.map(Math.round)):x.filter(v=>v&&v[0]+v[1]+v[2]>60);
  return `<button type="button" data-s="${i}"><i style="background:${s.length?`linear-gradient(90deg,${s.map((v,j)=>`${ezCss(v)} ${j*100/s.length}% ${(j+1)*100/s.length}%`)})`:''}">${s.length?'':ezSvg('M12 5v14M5 12h14')}</i>${EZ_SETS[i]}</button>`;
 }).join('');
 if(box.dataset.h!==h){box.dataset.h=h;box.innerHTML=h}
 [...box.children].forEach((b,i)=>b.setAttribute('aria-pressed',i===on));
 for(const e of gId('ezTune').querySelectorAll('.ezD')){
  const k=e.dataset.k,r=e.querySelector('input'),sl=gId(k==='sx'?'slider0':'slider1');
  ezOnly(e,g.fx!==232&&!sl.classList.contains('hide'));
  if(k==='ix')e.querySelector('b').textContent=l?.d||sl.dataset.label||'Amount';
  if(!ez.drag){r.value=g[k];ezDial(r)}
 }
}
async function ezSet(i){
 const tg=ezTargets(),l=ezLookOf(tg[0]);
 if(i===5)return ezOwn();
 if(i||!l)return ezTheme(Math.max(0,i-1));
 requestJson({seg:tg.map(g=>({id:g.id,pal:l.s.pal,col:l.s.col}))});
}
// Your own colors. An effect that is following a ready-made palette has to start using the colors first.
function ezOwn(){
 const tg=ezTargets(),n=tg.filter(g=>{const c=gdCaps(g.fx);return c.pal&&!gdArch(g.fx)&&!gdLayered(g.fx)&&(g.pal>5||!g.pal&&!c.cols)});
 if(n.length)requestJson({seg:n.map(g=>({id:g.id,pal:4}))});
 selectSlot(0);ezGo('own');
}
function ezLook(){
 const live=ezLive(),tg=ezTargets(),g=tg[0],all=tg.length===live.length,own1=ez.at==='own',one=live.length<2||own1,fx=!own1&&ez.tab==='fx';
 if(own1){gId('ezT').textContent=ezSolid()?'One color':'Pick your own colors';gId('csl').className=ezSolid()?'one':g?.pal===4?'all':''}
 ezOnly(gId('ezTabs'),!own1);
 const f=gId('ezFor');
 ezOnly(f,!one);
 f.querySelector('b').textContent=all?'all zones':tg.map(x=>ezNm(x,live.indexOf(x),live.length)).join(', ');
 ezOnly(f.children[1],!all);ezOnly(f.children[2],all);
 for(const b of gId('ezTabs').children)b.setAttribute('aria-pressed',b.dataset.t===ez.tab);
 ezOnly(gId('ezFx'),fx);ezOnly(gId('ezCol'),!fx);
 const used=gId('sliders').querySelector('.slider:not(.hide),#fxopt:not(.fade) .ochkl:not(.hide)');
 ezOnly(gId('ezDock'),fx);ezOnly(gId('ezDock').firstChild,!used||selectedFx===0);ezOnly(gId('sliders'),!!used&&selectedFx!==0);
 const fz=gId('ezFrz');
 ezOnly(fz,selectedFx!==0);
 fz.textContent=tg.length&&tg.every(x=>x.frz)?'Resume animation':'Pause animation';
 if(fx||!g)return;
 const scene=g.fx===232,c=gdCaps(g.fx),plain=hasRGB&&!scene&&(c.cols>0||own1),own=!own1&&(scene||hasRGB&&!c.cols&&!c.pal);
 ezOnly(gId('ezOwn'),own);
 gId('ezOwn').firstChild.textContent=scene?'This animation has its own colors. Use the color sets under Change it.':gsFx(g.fx)+' makes its own colors. Choose another effect to use yours.';
 for(const i of ['csl','ezSw','ezHueL'])ezOnly(gId(i),plain);
 const white=hasWhite||hasCCT;
 ezOnly(gId('ezFineB'),plain||white);
 const open=ez.fine||!hasRGB;
 ezOnly(gId('ezFine'),open&&!scene);
 gId('ezFineB').setAttribute('aria-expanded',!!open);
 gId('ezFineB').textContent=ez.fine?'Hide exact color':white?'Exact color and white':'Enter an exact color';
 const rgb=gdRGB(csel)||[0,0,0],hex='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
 for(const b of gId('ezSw').children)b.setAttribute('aria-pressed',b.dataset.c===hex);
 const h=gId('ezHue');if(d.activeElement!==h&&cpick.color.hsv.s)h.value=cpick.color.hsv.h;
}
function ezZones(){
 const t=ezSel(),n=gs.draft.length,N=gsN(),dirty=gsDirty();
 for(const b of gId('ezSplit').children){b.setAttribute('aria-pressed',+b.dataset.n===n);b.disabled=+b.dataset.n>N||!!maxSeg&&+b.dataset.n>maxSeg}
 const w=gsIssues().filter(x=>x[0]!=='ok').map(x=>`<p class="gsW ${x[0]}"><i></i><span>${x[1].replace(/\bsegments\b/g,'zones').replace('completely covered by the layers above it','hidden behind another zone')}</span></p>`).join('');
 if(gId('ezWarn').innerHTML!==w)gId('ezWarn').innerHTML=w;
 const a=gId('ezApply');
 a.firstChild.textContent=dirty?'Your lights stay as they are until you apply.':'Your lights match this layout.';
 for(const b of a.querySelectorAll('button'))b.disabled=!dirty;
 if(!t)return;
 const set=(e,v)=>{if(e!==d.activeElement||!dirty)e.value=v};
 const nm=gId('ezZn');set(nm,t.n);nm.placeholder=ezNm({},gs.draft.indexOf(t),n);
 gId('ezZl').value=t.stop-t.start;gId('ezZl').max=N;
 gId('ezZr').textContent=`LED ${t.start+1} to ${Math.min(t.stop,N)} of ${N}`;
 const di=gsDirI(t);
 for(const b of gId('ezDir').children)b.setAttribute('aria-pressed',+b.dataset.i===di);
}
const EZ_NL=[30,60,120];
function ezTimer(){
 const nl=ez.nl||{},cur=nlA?nl.dur:0,left=nlA&&nl.rem>0?Math.ceil(nl.rem/60):0;
 for(const b of gId('ezNl').children)b.setAttribute('aria-pressed',b.dataset.m==(cur&&!EZ_NL.includes(cur)?'x':cur));
 gId('ezNlT').textContent=!nlA?'':(nlTar>0?'Changes brightness':nl.mode?'Dims slowly and turns off':'Turns off')+(left?` in ${left} minute${left>1?'s':''}`:` after ${nlDur} minutes`);
}
function ezSetTimer(m,mode=0){
 nlA=m>0;nlDur=m||nlDur;nlTar=0;ez.nl={dur:m,rem:m*60,mode};
 requestJson({nl:m?{on:true,dur:m,mode,tbri:0}:{on:false}});
 if(m)showToast('Lights turn off in '+(m%60?m+' minutes':m/60+(m>60?' hours':' hour')));
 ezDraw();
}
// Any length, and the gradual fade WLED offers.
function ezTimerSheet(){
 const s=gsSheet('ezTm','Turn off in','Cancel');
 s.querySelector('.gsBody').innerHTML='<form><label class="gsLbl" for="ezTmM">Minutes</label><input id="ezTmM" type="number" inputmode="numeric" min="1" max="255" value="'+nlDur+'"><label class="gdSaveOpt"><input type="checkbox"'+(ez.nl?.mode===1?' checked':'')+'><span>Dim slowly until then</span></label><button class="btn gsPri">Start timer</button></form>';
 s.querySelector('form').onsubmit=e=>{
  e.preventDefault();s.close();
  ezSetTimer(gsC(+gId('ezTmM').value||nlDur,1,255),+s.querySelector('[type=checkbox]').checked);
 };
 s.showModal();
}
// Settings, Fix a problem and Advanced are lists. A row is [action or address, title, description].
function ezRows(){
 const n=ezLive().length,at=ez.at;
 const rows={settings:[['zones','Zones',isM?`${mw} × ${mh} light panel`:`${n===1?'1 zone':n+' zones'}, ${ledCount} lights`],
   ['ctl','My lights','Switch to another light, or link them together'],
   ['sound','Music and sound',gdSound==null?'Game sounds':'Lights react to sound: '+(gdSound?'on':'off')],
   ['look2',cfg.theme.base==='light'?'Use the dark theme':'Use the light theme','Changes this phone or computer only'],
   ...(navigator.standalone||matchMedia('(display-mode:standalone)').matches?[]:[['install','Put GlowDeck on your Home Screen','Open it like an app']]),
   ['update','Update',gdVersion?'GlowDeck '+gdVersion.replace(/^v/,''):'Check for a new version'],
   ['fix','Fix a problem','Lights dark, wrong colors, can’t connect'],
   ['adv','Advanced','Every effect and setting, for experts']],
  fix:[['lost','The lights won’t turn on','Check power and Wi-Fi'],
   ['order','The colors are wrong','Red shows as green, for example'],
   ['count','Only some of the lights work','Set how many lights there are'],
   ['schedule','The lights change on their own','See what’s on the schedule'],
   ['dim','They flicker or look dim','Usually the power supply'],
   ['moved','I have new Wi-Fi','Connect to the new network'],
   ['restart','Restart the lights','Takes about 10 seconds']],
  adv:[['fx','All effects','The full list, with every control'],
   ...(gdHolidaySupported()?[['holiday','Holiday animations','Longer ones for each holiday']]:[]),
   ['/cpal.htm','Color sets','Make and name your own'],
   ['presets','Look mixes','Play several looks in a row (playlists)'],
   ['segments','Zone editor','Overlaps, layers, spacing and blending'],
   ['/settings/leds','LED hardware','Number of lights, color order, pins, power limit'],
   ['/settings/wifi','Wi-Fi','Network, password and address'],
   ['/settings','All controller settings','Sync, time, sound, security and more'],
   ['/edit','Files and backup','What’s stored on the controller'],
   ['lv','Live view','What the controller is sending now'],
   ['info','Device information','Version, memory and signal']]}[at];
 const h=rows.map(([k,t,s])=>{const a=k[0]==='/';return `<${a?`a href="${esc(getURL(k))}"`:`button type="button" data-z="${k}"`}><span><b>${t}</b><small>${esc(s)}</small></span>${ezSvg(EZ_FWD)}</${a?'a':'button'}>`}).join('');
 const box=gId('ezRows');
 ezOnly(gId('ezSettings').firstChild,at==='settings');ezOnly(gId('ezLogo'),at==='settings');
 gId('ezHint').textContent={fix:'What’s going on?',adv:'You don’t need these for everyday use.'}[at]||'';
 if(box.dataset.h!==h){box.dataset.h=h;box.innerHTML=h;gId('ezSettings').scrollTop=0}
}
const EZ_HELP={
 lost:['Check these in order',['Is it plugged in? Unplug it, wait 10 seconds, then plug it back in.','Is this phone on your home Wi-Fi? It can’t reach the lights over cell data.','Did your Wi-Fi name or password change? Join the network called GlowDeck-AP on this phone to connect the lights again.']],
 moved:['Connect to new Wi-Fi',['Plug in the lights and wait a minute. When they can’t find the old Wi-Fi, they make their own network.','In this phone’s Wi-Fi settings, join GlowDeck-AP. The password is glowdeck unless it was changed.','Choose your new network on the page that opens, then put this phone back on it.']],
 order:['Fix the colors',['On the next page, find Color Order for your strip.','If red shows as green, change GRB to RGB, or RGB to GRB. If that isn’t it, try the others.','Tap Save at the top, then play One color in red to check.'],'/settings/leds'],
 count:['Set how many lights',['Count the lights on your strip, or read the number on its package.','On the next page, type that number in Length, then tap Save.'],'/settings/leds'],
 dim:['Flicker or dim lights',['Turn the brightness down. If the flicker stops, the power supply is too small for this many lights.','Check that every plug is pushed in all the way.','A long strip can need power at both ends.']]
};
function ezHelp(k){
 const [t,l,u]=EZ_HELP[k],s=gsSheet('ezHelp','');
 s.querySelector('.sheeth span').textContent=t;
 s.querySelector('.gsBody').innerHTML='<ol>'+l.map(x=>'<li>'+x+'</li>').join('')+'</ol>'+(u?`<a class="btn gsPri" href="${esc(getURL(u))}">Open the page</a>`:'');
 s.showModal();
}

// ---------- taps ----------
async function ezTheme(i){
 const col=EZ_THEMES[i].map(h=>[...ezHex(h),0]);
 ezNote({seg:[{col:1,i}]});
 try{await gdApplyTheme({col,colors:[...col,col[0]]})}
 catch(e){ez.hist.pop();showToast(esc(e.message),true)}
}
function ezLiveView(){
 const s=gsSheet('ezLv','Live view');
 s.querySelector('.gsBody').innerHTML=`<iframe title="Live view" src="${esc(getURL((isM?'/liveview2D':'/liveview')+(ws?.readyState===1?'?ws':'')))}"></iframe>`;
 s.onclose=()=>{s.querySelector('.gsBody').textContent='';if(ws&&ws.readyState===WebSocket.OPEN)ws.send('{"lv":false}')};
 s.showModal();
}
function ezClick(e){
 const b=e.target.closest('button');if(!b||b.disabled)return;
 const x=b.dataset;
 if(x.go)return ezGo(x.go);
 if(x.k&&b.parentNode.id==='ezStrip')return ezTapZone(x.k);
 if(b.closest('#ezPre')&&x.p)return setPreset(+x.p);
 if(x.l){
  const l=[EZ_ONE,...EZ_LOOKS].find(y=>y.n===x.l);
  if(l!==EZ_ONE||!ezLive().every(g=>!g.fx))ezPlay(l);
  if(l===EZ_ONE){ez.from=ez.at;selectSlot(0);ezGo('own')}
  return;
 }
 if(x.mood){ez.mood=x.mood;gId('ezQ').value='';gId('ezLooks').scrollTop=0;return ezDraw()}
 if(b.closest('#ezWhere')){ezPick(x.w?[+x.w]:ezLive().map(g=>g.id));return ezDraw()}
 if(b.closest('#ezSets'))return ezSet(+x.s);
 if(EZ_HELP[x.z])return ezHelp(x.z);
 if(b.closest('#ezTabs')){ez.tab=x.t;if(x.t==='fx'){gdKey='';gdRender()}return ezDraw()}
 if(b.closest('#ezSw')){pC(x.c);return ezDraw()}
 if(b.closest('#ezSplit'))return ezSplit(+x.n);
 if(b.closest('#ezDir')){const i=GS_DIR[x.i];return ezZone(t=>{t.rev=!!i[2];t.mi=!!i[3]})}
 if(b.closest('#ezNl'))return x.m==='x'?ezTimerSheet():ezSetTimer(+x.m);
 switch(x.z){
  case 'ctl':return toggleNodes();
  case 'pwr':togglePower();return ezDraw();
  case 'back':return ezBack();
  case 'undo':return ezUndo();
  case 'save':return gdSaveSheet();
  case 'tune':ez.from=ez.at;ezPick(ezLive().map(g=>g.id));return ezGo(ezLive().every(g=>!g.fx)?'own':'tune');
  case 'fx':ez.tab='fx';return ezGo('look');
  case 'holiday':return gdHolidayOpen();
  case 'all':ezPick(ezLive().map(g=>g.id));return ezDraw();
  case 'pick':return gdSegSheet();
  case 'freeze':{const t=ezTargets(),frz=!t.every(g=>g.frz);return requestJson({seg:t.map(g=>({id:g.id,frz}))})}
  case 'fine':ez.fine=!ez.fine;return ezDraw();
  case 'create':return gsMenu('Create',[
   gdHolidaySupported()&&['Holiday animations',()=>gdHolidayOpen(),'','Longer ones for each holiday'],
   ['Holiday colors',()=>gdThemeOpen(),'','Keep the animation, change its colors'],
   ['Color set',()=>{location.href=getURL('/cpal.htm')},'','Mix your own set of colors']].filter(Boolean));
  case 'flash':return ezSel()&&gsIdent(ezSel().k);
  case 'discard':gsDiscard();gs.hist=[];return;
  case 'apply':return gsApply();
  case 'mic':return gdSetSound(true);
  case 'sound':return gsMenu('Music and sound',[
   ...(gdSound==null?[]:[[gdSound?'Turn off sound reactive effects':'Turn on sound reactive effects',()=>gdSetSound(!gdSound)],
    ['Set up a microphone',()=>{location.href=getURL('/settings/um')}]]),
   ['Game sounds and speaker',()=>ezGo('sports'),'',gdSound==null?'In Sports. This controller’s firmware has no microphone support.':'In Sports, under Sound']]);
  case 'look2':tglTheme();return ezDraw();
  case 'install':return gdInstall();
  case 'update':{
   const go=()=>{location.href=getURL('/gd')};
   // Until the simple interface is released, the newest release on GitHub is the regular one.
   return gdVersion?.includes('simple')?gsMenu('Update',[['Keep this version',()=>{}],['Open the Update page',go,'','Updating from GitHub replaces this simple version with the regular one.']]):go();
  }
  case 'lv':return ezLiveView();
  case 'info':return toggleInfo();
  case 'restart':return gdRestart();
  case 'zones':case 'segments':case 'presets':case 'looks':case 'fix':case 'adv':case 'schedule':return ezGo(x.z);
 }
}
