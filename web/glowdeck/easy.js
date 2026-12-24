// GlowDeck's default layout: Lights, Schedule, Sports and Settings, with one Edit look screen.
// It is a second view over the same controller state and handlers as index.js, which keeps
// talking to WLED. Settings → Appearance → Classic layout turns it off (ezOn in index.js).
//
// Rules the screens follow:
// - The strip at the top is the control. Tap a zone to edit that zone alone.
// - Edit look changes the lights at once and can be undone. Zones waits for Apply.
// - Full tools (layers, playlists, custom palettes) stay in the original pages, one tap deeper.
const EZ_HASH={home:'Lights',look:'Look',zones:'Zones',schedule:'Schedules',sports:'Sports',settings:'Settings',presets:'Presets',segments:'Segments'};
const EZ_TABS=[
 ['home','Lights','M9 18h6M10 21h4M8 14a6.5 6.5 0 1 1 8 0q-1 1-1 2H9q0-1-1-2Z'],
 ['schedule','Schedule','M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2'],
 ['sports','Sports','M7 3h10v6a5 5 0 0 1-10 0zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 2v6m-5 0h10'],
 ['settings','Settings','M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z']];
const EZ_SW=[['Red','ff272d'],['Orange','ff9000'],['Yellow','ffdb1c'],['Green','47e86b'],['Cyan','00d4e7'],['Blue','307aff'],['Purple','9344ff'],['Pink','ff4aac'],['Warm white','ffbe78'],['White','ffffff'],['Teal','3cdcd2'],['Black','000000']];
// Main, background and accent colors.
const EZ_THEMES=[['Ocean','30b6ff','0a2a8c','7de8ff'],['Sunset','ff7a2f','b3126a','ffc24a'],['Forest','57d96a','0b5a3a','c8e86a'],['Candlelight','ffbe78','7a2e00','ffe2b8']];
// Look settings compared to tell whether the lights still match the loaded preset.
const EZ_CMP=['start','stop','on','fx','pal','col','sx','ix','c1','c2','c3','o1','o2','o3','bri','rev','mi','bm'];
const ez={at:'',tab:'fx',hist:[],sig:'',sigT:0,loaded:0,key:'',edited:false,ids:[],nl:null,raf:0,drag:false,strip:'',grid:''};
const ezSvg=p=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const EZ_BACK='m15 5-7 7 7 7',EZ_FWD='m9 5 7 7-7 7';
const ezHex=h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16));

function ezInit(){
 const el=d.createElement('div');
 el.id='ez';
 el.innerHTML=
 `<header id="ezTop"><button id="ezName" type="button" data-z="ctl"><b><span></span>${ezSvg('m6 9 6 6 6-6')}</b><small></small></button>`+
 `<button id="ezBack" type="button" data-z="back" aria-label="Back">${ezSvg(EZ_BACK)}</button><h1 id="ezT" tabindex="-1"></h1>`+
 `<button id="ezUndo" type="button" data-z="undo">Undo</button><button id="ezSave" type="button" class="ezP" data-z="save">Save</button>`+
 `<button id="ezPwr" type="button" data-z="pwr" aria-label="Power">${ezSvg('M12 2v10M6.2 5.4a9 9 0 1 0 11.6 0')}</button></header>`+
 `<div id="ezStrip" class="noslide" role="group" aria-label="Your lights"></div>`+
 `<section id="ezHome"><label id="ezBri">${ezSvg('M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4m0-15.6-1.4 1.4M5.6 18.4l-1.4 1.4')}<input type="range" min="1" max="255" aria-label="Brightness"><span></span></label>`+
 `<div id="ezNow"><div><b></b><small></small></div><button type="button" class="ezS" data-z="edit">Edit look</button></div>`+
 `<div class="ezH"><h2>Presets</h2><button type="button" class="ezL" data-z="presets">Manage</button></div><div id="ezPre" class="ezG"></div></section>`+
 `<section id="ezLook"><div id="ezFor"><span>Changing <b></b></span><button type="button" class="ezL" data-z="all">Change all zones</button><small>Tap a zone to edit it alone</small></div>`+
 `<div class="ezSeg" id="ezTabs"><button type="button" data-t="fx">Effect</button><button type="button" data-t="color">Colors</button></div>`+
 `<div id="ezFx"></div><div id="ezDock"><p>This effect has nothing to adjust.</p></div>`+
 `<div id="ezCol"><div id="ezOwn"><p></p><button type="button" class="ezS" data-z="scene">Edit animation</button></div><div id="ezSlots"></div>`+
 `<div id="ezSw">${EZ_SW.map(([n,c])=>`<button type="button" data-c="${c}" style="--s:#${c}" aria-label="${n}"></button>`).join('')}</div>`+
 `<label id="ezHueL">Any color<input id="ezHue" type="range" min="0" max="359"></label><div id="ezPal"></div>`+
 `<div id="ezTh"><div class="ezH"><h2>Color themes</h2><button type="button" class="ezL" data-z="themes">Holiday colors</button></div><div class="ezG">${EZ_THEMES.map((t,i)=>`<button type="button" data-th="${i}"><i style="background:linear-gradient(90deg,#${t[1]} 50%,#${t[2]} 0)"></i>${t[0]}</button>`).join('')}</div></div>`+
 `<button type="button" class="ezL" id="ezFineB" data-z="fine" aria-expanded="false"></button><div id="ezFine" hidden></div></div></section>`+
 `<section id="ezZones"><div id="ezWarn"></div><h2>Split evenly into</h2><div id="ezSplit">${[1,2,3,4,5].map(n=>`<button type="button" data-n="${n}">${n}</button>`).join('')}</div>`+
 `<div id="ezZ"><label class="ezR">Name<input id="ezZn" type="text" maxlength="32" autocomplete="off"></label>`+
 `<div class="ezR"><span>Length<small id="ezZr"></small></span><span class="ezStep"><button type="button" data-d="-1" aria-label="Shorter">−</button><input id="ezZl" type="number" inputmode="numeric" min="1" aria-label="Length in LEDs"><button type="button" data-d="1" aria-label="Longer">+</button></span></div>`+
 `<div>Direction</div><div class="ezSeg" id="ezDir">${GS_DIR.map((x,i)=>`<button type="button" data-i="${i}">${x[0]}</button>`).join('')}</div>`+
 `<button type="button" class="ezS" data-z="flash">Flash this zone on the strip</button><button type="button" class="ezL" data-z="segments">Advanced zone editor</button></div></section>`+
 `<div id="ezApply"><p></p><button type="button" class="ezS" data-z="discard">Discard</button><button type="button" class="ezP" data-z="apply">Apply zones</button></div>`+
 `<section id="ezSchedule"><h1>Schedule</h1><h2>Turn off in</h2><div id="ezNl">${[[0,'No timer'],[30,'30 min'],[60,'1 hour'],[120,'2 hours']].map(([m,t])=>`<button type="button" data-m="${m}">${t}</button>`).join('')}</div><p id="ezNlT" role="status"></p><h2>Repeats</h2></section>`+
 `<section id="ezSettings"><h1>Settings</h1><div id="ezRows"></div><div id="ezLogo">GLOW<span>DECK</span></div></section>`+
 `<nav id="ezNav" aria-label="Main">${EZ_TABS.map(([k,n,p])=>`<button type="button" data-go="${k}">${ezSvg(p)}<span>${n}</span></button>`).join('')}</nav>`;
 d.body.insertBefore(el,d.body.firstChild);
 // The original controls move in with their handlers, so effects, palettes, custom sliders and
 // white channels behave as they do in the classic layout.
 const s=gId('gdSearch'),tools=d.createElement('div');
 tools.id='ezTools';tools.innerHTML='<button type="button" class="ezS" data-z="create">Create</button>';
 tools.prepend(s);
 gId('ezFx').append(tools,gId('gdCats'),gId('fx'));
 gId('ezDock').append(gId('sliders'));
 gId('ezSlots').append(gId('csl'));
 gId('ezPal').append(gId('paletteRow'));
 gId('ezFine').append(gId('hexw'),gId('tune'));
 gId('ezSchedule').append(gId('scPane'));
 const sync=d.createElement('button');
 sync.type='button';sync.id='ezSync';sync.setAttribute('role','switch');
 sync.innerHTML='<span>Send changes to other lights<small>Lights in the same WLED sync group follow this one.</small></span><i></i>';
 sync.onclick=()=>{toggleSync();ezDraw()};
 gId('gdAdd').after(sync);

 el.addEventListener('click',ezClick);
 const bri=gId('ezBri').querySelector('input');let last=0;
 const send=()=>{last=Date.now();gId('sliderBri').value=bri.value;setBri()};
 bri.oninput=()=>{ez.drag=true;ezBriT(bri.value);if(Date.now()-last>150)send()};
 bri.onchange=()=>{ez.drag=false;send()};
 const hue=gId('ezHue');
 hue.oninput=()=>{const c=cpick.color.hsv;cpick.color.hsv={h:+hue.value,s:c.s<20?100:c.s,v:c.v<20?100:c.v}};
 hue.onchange=()=>setColor(0);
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
 if(at==='sports')gdSports();
 else if(panel.firstChild){panel.replaceChildren();delete panel.dataset.host}
 const old=at==='presets'?3:at==='segments'?2:-1;
 _C.inert=old<0;
 if(old>=0){iSlide=old;_C.style.setProperty('--i',old);updateTablinks(old);if(old===2)setTimeout(gsRender)}
 if(at==='schedule'){if(!sc.ok&&!sc.loading&&lastinfo.ver&&!gdBusy)scLoad();scRender()}
 if(at==='zones'){gs.hist=[];gs.fut=[]}
 if(at==='look'){ez.hist=[];gdKey='';gdRender()}
 gId('ezT').textContent={look:'Edit look',zones:'Zones',presets:'Presets',segments:'Advanced zones'}[at]||'';
 size();
 if(push&&location.hash!=='#'+EZ_HASH[at])history[was&&location.hash?'pushState':'replaceState'](null,'','#'+EZ_HASH[at]);
 ezDraw();
 if(was)(gId('ez').querySelector(`#ez${EZ_HASH[at]==='Schedules'?'Schedule':EZ_HASH[at]} h1`)||gId('ezT')).focus?.({preventScroll:true});
}
function ezBack(){ezGo({zones:'settings',segments:isM?'settings':'zones'}[ez.at]||'home')}
// Links from the classic layout, the Sports page and old bookmarks still work.
function ezRoute(){
 const h=location.hash.slice(1);
 if(h==='Colors'||h==='Effects'){ez.tab=h==='Colors'?'color':'fx';return ezGo('look',false)}
 ezGo(Object.keys(EZ_HASH).find(k=>EZ_HASH[k]===h)||'home',false);
}
function ezOpenTab(i){
 if(i<2)ez.tab=i?'fx':'color';
 ezGo(['look','look','segments','presets','sports'][i]);
 ezDraw();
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
function ezReset(){Object.assign(ez,{hist:[],loaded:0,key:'',edited:false,ids:[],nl:null,strip:'',grid:''})}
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
function ezBriT(v){const s=gId('ezBri');s.lastElementChild.textContent=Math.max(1,Math.round(v/2.55))+'%';s.querySelector('input').style.setProperty('--p',v/2.55+'%')}
const ezOnly=(el,on)=>{if(el.hidden===on)el.hidden=!on};
function ezRender(){
 const at=ez.at,strip=gId('ezStrip');if(!at)return;
 for(const [k] of Object.entries(EZ_HASH)){const s=gId('ez'+k[0].toUpperCase()+k.slice(1));if(s)ezOnly(s,k===at)}
 const sub=!['home','schedule','sports','settings'].includes(at);
 ezOnly(gId('ezName'),at==='home');ezOnly(gId('ezPwr'),at==='home');
 for(const i of ['ezBack','ezT'])ezOnly(gId(i),sub);
 ezOnly(gId('ezUndo'),at==='look');ezOnly(gId('ezSave'),at==='look');
 ezOnly(gId('ezTop'),sub||at==='home');ezOnly(gId('ezNav'),!sub);ezOnly(gId('ezApply'),at==='zones');
 for(const b of gId('ezNav').children)b.dataset.go===at?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
 gId('ezSync').setAttribute('aria-checked',!!syncSend);
 ezOnly(strip,at==='home'||at==='look'||at==='zones');
 if(!strip.hidden)ezStrip();
 ({home:ezHome,look:ezLook,zones:ezZones,schedule:ezTimer,settings:ezSettings})[at]?.();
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
function ezPaint(){
 const box=gId('ezStrip');
 if(d.hidden||!box||box.hidden||!box.firstChild||!lastinfo.leds)return;
 const t=gdMotion.matches?2.3:performance.now()/1600,items=ezItems(),px=isM?null:gsCompose(t),k=.25+.75*gId('sliderBri').value/255;
 [...box.children].forEach((b,i)=>{
  const g=items[i],cv=b.firstChild;if(!g)return;
  const n=gsC(Math.round(cv.clientWidth/11),3,60),len=g.stop-g.start;
  ezDots(cv,Array.from({length:n},(_,j)=>{
   if(!isOn)return [38,39,46];
   const c=px?px[g.start+Math.floor((j+.5)/n*len)]||[0,0,0]:ezLed(g,j,n,t),o=c.map(v=>v*k);
   return o[0]+o[1]+o[2]<24?[26,27,32]:o;
  }),true);
 });
}
function ezHome(){
 const n=gId('ezName'),live=ezLive(),id=ezLoaded();
 n.querySelector('span').textContent=gId('namelabel').textContent||'GlowDeck';
 n.setAttribute('aria-label',n.querySelector('span').textContent+', choose controller');
 n.lastElementChild.textContent=[gId('connind').textContent,gdRemote].filter(Boolean).join(' at ');
 n.dataset.s=gId('connind').dataset.s||'';
 gId('ezPwr').setAttribute('aria-pressed',isOn);
 if(!ez.drag){const b=gId('ezBri').querySelector('input');b.value=gId('sliderBri').value;ezBriT(b.value)}
 const fx=[...new Set(live.map(g=>gsFx(g.fx)))],name=id?pJson[id].n||'Preset '+id:fx.length>1?'Mixed effects':fx[0]||'';
 const [b,s]=gId('ezNow').firstChild.children;
 b.textContent=isOn?name:'Lights are off';
 s.textContent=!live.length?'':!isOn?'Tap the power button to turn them on':lastinfo.live?'Receiving live data from another source':!id?'Not saved as a preset':ez.edited?'Edited, not saved yet':isPlaylist(id)?'Playlist':live.length>1?`Playing on all ${live.length} zones`:'Playing on the whole strip';
 // Your quick-load presets if you use them, otherwise the first ones in the list.
 const ids=ez.ids.slice(0,11),key=JSON.stringify([ids.map(i=>pJson[i]),!!palettesData,gdSceneSlots.length]),box=gId('ezPre');
 if(key!==ez.grid){
  ez.grid=key;
  box.innerHTML=ids.map(i=>`<button type="button" class="ezT" data-p="${i}"><canvas aria-hidden="true"></canvas><span>${pName(i)}</span></button>`).join('')+
   (ez.ids.length>ids.length?`<button type="button" class="ezT ezDash" data-z="presets">All ${ez.ids.length} presets</button>`:'')+
   `<button type="button" class="ezT ezDash" data-z="save">${ezSvg('M12 5v14M5 12h14')}Save this look</button>`;
  ids.forEach((i,j)=>{
   const segs=gdPresetSegs(pJson[i]).filter(g=>Number.isFinite(g.fx)),cv=box.children[j].firstChild;
   const note=isPlaylist(i)?'Playlist':pJson[i].on===false?'Turns the lights off':'';
   if(segs.length&&!note)ezDots(cv,Array.from({length:18},(_,v)=>{
    const m=Math.min(segs.length,6),z=Math.floor(v/18*m),g=segs[z],n=18/m,c=ezLed({...g,c3:g.fx===232&&g.c3===8?-1:g.c3},Math.floor(v-z*n),Math.ceil(n),2.3);
    return c[0]+c[1]+c[2]<40?[52,54,63]:c;
   }));
   else{const s=d.createElement('small');s.textContent=note;cv.replaceWith(s)}
  });
 }
 for(const b of box.children)if(b.dataset.p)b.setAttribute('aria-pressed',+b.dataset.p===id);
}
function ezLook(){
 const live=ezLive(),tg=ezTargets(),g=tg[0],all=tg.length===live.length,one=live.length<2,fx=ez.tab==='fx';
 const f=gId('ezFor');
 ezOnly(f,!one);
 f.querySelector('b').textContent=all?'all zones':tg.map(x=>ezNm(x,live.indexOf(x),live.length)).join(', ');
 ezOnly(f.children[1],!all);ezOnly(f.children[2],all);
 for(const b of gId('ezTabs').children)b.setAttribute('aria-pressed',b.dataset.t===ez.tab);
 gId('ezUndo').disabled=!ez.hist.length;
 ezOnly(gId('ezFx'),fx);ezOnly(gId('ezCol'),!fx);
 const used=gId('sliders').querySelector('.slider:not(.hide),#fxopt:not(.fade) .ochkl:not(.hide)');
 ezOnly(gId('ezDock'),fx);ezOnly(gId('ezDock').firstChild,!used||selectedFx===0);ezOnly(gId('sliders'),!!used&&selectedFx!==0);
 if(fx||!g)return;
 const scene=g.fx===232,c=gdCaps(g.fx),plain=hasRGB&&!scene&&c.cols>0,own=scene||hasRGB&&!c.cols&&!c.pal;
 ezOnly(gId('ezOwn'),own);
 gId('ezOwn').firstChild.textContent=scene?'This animation carries its own colors.':gsFx(g.fx)+' makes its own colors. Choose another effect to use yours.';
 ezOnly(gId('ezOwn').lastChild,scene);
 for(const i of ['ezSlots','ezSw','ezHueL'])ezOnly(gId(i),plain);
 ezOnly(gId('ezTh'),hasRGB&&!own);
 const white=hasWhite||hasCCT;
 ezOnly(gId('ezFineB'),plain||white);
 const open=ez.fine||!hasRGB;
 ezOnly(gId('ezFine'),open&&!scene);
 gId('ezFineB').setAttribute('aria-expanded',!!open);
 gId('ezFineB').textContent=ez.fine?'Hide exact color':white?'Exact color and white':'Enter an exact color';
 const rgb=gdRGB(csel)||[0,0,0],hex=rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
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
function ezTimer(){
 const nl=ez.nl||{},cur=nlA?nl.dur:0,left=nlA&&nl.rem>0?Math.ceil(nl.rem/60):0;
 for(const b of gId('ezNl').children)b.setAttribute('aria-pressed',+b.dataset.m===cur);
 gId('ezNlT').textContent=!nlA?'':(nlTar>0?'Changes brightness':'Turns off')+(left?` in ${left} minute${left>1?'s':''}`:` after ${nlDur} minutes`);
}
function ezSetTimer(m){
 nlA=m>0;nlDur=m||nlDur;nlTar=0;ez.nl={dur:m,rem:m*60};
 requestJson({nl:m?{on:true,dur:m,mode:0,tbri:0}:{on:false}});
 if(m)showToast('Lights turn off in '+(m<60?m+' minutes':m/60+(m>60?' hours':' hour')));
 ezDraw();
}
function ezSettings(){
 const n=ezLive().length;
 const rows=[['zones','Zones',isM?`${mw} × ${mh} matrix`:`${n} zone${n===1?'':'s'} on ${ledCount} LEDs`],
  ['ctl','Controllers and sync','Choose a controller, or link lights together'],
  ['sound','Microphone and speaker','Sound reactive effects and game sounds'],
  ['look2','Appearance',(cfg.theme.base==='light'?'Light':'Dark')+' theme'],
  ...(gId('installApp').hidden?[]:[['install','Add to Home Screen','Open GlowDeck like an app']]),
  ['update','Updates',gdVersion?'GlowDeck '+gdVersion.replace(/^v/,''):'Check for a new version'],
  ['adv','Advanced','Files, palettes, WLED settings, restart']];
 const h=rows.map(([k,t,s])=>`<button type="button" data-z="${k}"${k==='adv'?` aria-expanded="${!!ez.adv}"`:''}><span><b>${t}</b><small>${esc(s)}</small></span>${ezSvg(k==='adv'?'m6 9 6 6 6-6':EZ_FWD)}</button>`).join('')+
  (ez.adv?'<div>'+[['Files','/edit'],['Custom palettes','/cpal.htm'],['WLED settings','/settings']].map(x=>`<a href="${esc(getURL(x[1]))}">${x[0]}</a>`).join('')+[['lv','Live view from the controller'],['info','Device information'],['restart','Restart controller']].map(x=>`<button type="button" data-z="${x[0]}">${x[1]}</button>`).join('')+'</div>':'');
 const box=gId('ezRows');if(box.dataset.h!==h){box.dataset.h=h;box.innerHTML=h}
}

// ---------- taps ----------
async function ezTheme(i){
 const [,...c]=EZ_THEMES[i],col=c.map(h=>[...ezHex(h),0]);
 ezNote({seg:[{col:1,i}]});
 try{await gdApplyTheme({col,colors:[...col,col[0]]})}
 catch(e){ez.hist.pop();showToast(esc(e.message),true)}
}
function ezLiveView(){
 const s=gsSheet('ezLv','Live view');
 s.querySelector('.gsBody').innerHTML=`<iframe title="Live view" src="${esc(getURL(isM?'/liveview2D':'/liveview'))}"></iframe>`;
 s.onclose=()=>{s.querySelector('.gsBody').textContent='';if(ws&&ws.readyState===WebSocket.OPEN)ws.send('{"lv":false}')};
 s.showModal();
}
function ezClick(e){
 const b=e.target.closest('button');if(!b||b.disabled)return;
 const x=b.dataset;
 if(x.go)return ezGo(x.go);
 if(x.k&&b.parentNode.id==='ezStrip')return ezTapZone(x.k);
 if(b.closest('#ezPre')&&x.p)return setPreset(+x.p);
 if(b.closest('#ezTabs')){ez.tab=x.t;if(x.t==='fx'){gdKey='';gdRender()}return ezDraw()}
 if(b.closest('#ezSw')){pC('#'+x.c);return ezDraw()}
 if(x.th)return ezTheme(+x.th);
 if(b.closest('#ezSplit'))return ezSplit(+x.n);
 if(b.closest('#ezDir')){const i=GS_DIR[x.i];return ezZone(t=>{t.rev=!!i[2];t.mi=!!i[3]})}
 if(b.closest('#ezNl'))return ezSetTimer(+x.m);
 switch(x.z){
  case 'ctl':return toggleNodes();
  case 'pwr':togglePower();return ezDraw();
  case 'back':return ezBack();
  case 'undo':return ezUndo();
  case 'save':return gdSaveSheet();
  case 'edit':ez.tab='fx';ezPick(ezLive().map(g=>g.id));return ezGo('look');
  case 'all':ezPick(ezLive().map(g=>g.id));return ezDraw();
  case 'fine':ez.fine=!ez.fine;return ezDraw();
  case 'themes':return gdThemeOpen();
  case 'scene':return gdSceneOpen();
  case 'create':return gsMenu('Create',[
   gdSceneSupported()&&['Build an animation',()=>gdSceneOpen(),'','Layer colors and movement'],
   gdSceneSupported()&&['Import an animation',()=>gdSceneImportOpen(),'','From a file or an AI chat'],
   gdHolidaySupported()&&['Holiday looks',()=>gdHolidayOpen(),'','Ready-made colors and animations'],
   ['Custom palette',()=>{location.href=getURL('/cpal.htm')},'','Mix your own set of colors']].filter(Boolean));
  case 'flash':return ezSel()&&gsIdent(ezSel().k);
  case 'discard':gsDiscard();gs.hist=[];return;
  case 'apply':return gsApply();
  case 'sound':return gsMenu('Microphone and speaker',[
   gdSound!=null&&[gdSound?'Turn off sound reactive effects':'Turn on sound reactive effects',()=>requestJson({AudioReactive:{on:!gdSound}})],
   ['Set up a microphone',()=>{location.href=getURL('/settings/um')}],
   ['Game sounds and speaker',()=>ezGo('sports'),'','In Sports, under Sound']].filter(Boolean));
  case 'look2':return gsMenu('Appearance',[
   [cfg.theme.base==='light'?'Use the dark theme':'Use the light theme',()=>{tglTheme();ezDraw()}],
   ['Use the classic layout',()=>ezLayout('classic'),'','Colors, Effects, Segments and Presets tabs, as before']]);
  case 'install':return gdInstall();
  case 'update':location.href=getURL('/gd');return;
  case 'adv':ez.adv=!ez.adv;return ezDraw();
  case 'lv':return ezLiveView();
  case 'info':return toggleInfo();
  case 'restart':return gdRestart();
  case 'zones':case 'segments':case 'presets':return ezGo(x.z);
 }
}
// The layout is chosen when the page loads. '' is this one.
function ezLayout(v){
 try{v?localStorage.setItem('gdLayout',v):localStorage.removeItem('gdLayout')}catch(e){return showToast('Storage unavailable',true)}
 history.replaceState(null,'',location.pathname+location.search);
 location.reload();
}
