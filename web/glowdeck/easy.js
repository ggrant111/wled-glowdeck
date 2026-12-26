// GlowDeck's screens: Lights, Schedule, Sports and Settings, with one Edit look screen.
// The markup is in index.htm; index.js holds the controller state and talks to WLED.
//
// Rules the screens follow:
// - The strip at the top is the control. Tap a zone to edit that zone alone.
// - Edit look changes the lights at once and can be undone. Zones waits for Apply.
// - Full tools (layers, playlists, custom palettes) stay one tap deeper.
const EZ_HASH={home:'Lights',look:'Look',zones:'Zones',schedule:'Schedules',sports:'Sports',settings:'Settings',presets:'Presets',segments:'Segments'};
// Main, background and accent colors of the themes in index.htm.
const EZ_THEMES=[['30b6ff','0a2a8c','7de8ff'],['ff7a2f','b3126a','ffc24a'],['57d96a','0b5a3a','c8e86a'],['ffbe78','7a2e00','ffe2b8']];
// Look settings compared to tell whether the lights still match the loaded preset.
const EZ_CMP=['start','stop','on','fx','pal','col','sx','ix','c1','c2','c3','o1','o2','o3','bri','rev','mi','bm'];
const ezSvg=p=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const EZ_FWD='m9 5 7 7-7 7';
const ezHex=h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16));

function ezInit(){
 const el=gId('ez');
 gId('ezDir').innerHTML=GS_DIR.map((x,i)=>`<button type="button" data-i="${i}">${x[0]}</button>`).join('');
 el.addEventListener('click',ezClick);
 const bri=gId('sliderBri');let last=0;
 const send=()=>{last=Date.now();setBri()};
 bri.oninput=()=>{ez.drag=true;ezBriT();if(Date.now()-last>150)send()};
 bri.onchange=()=>{ez.drag=false;send()};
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
 gId('ezT').textContent={look:'Edit look',zones:'Zones',presets:'Presets',segments:'Advanced zones'}[at]||'';
 size();
 if(push&&location.hash!=='#'+EZ_HASH[at])history[was&&location.hash?'pushState':'replaceState'](null,'','#'+EZ_HASH[at]);
 ezDraw();
 if(was)(gId('ez').querySelector(`#ez${EZ_HASH[at]==='Schedules'?'Schedule':EZ_HASH[at]} h1`)||gId('ezT')).focus?.({preventScroll:true});
}
function ezBack(){ezGo({zones:'settings',segments:isM?'settings':'zones'}[ez.at]||'home')}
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
function ezBriT(){const s=gId('sliderBri'),v=s.value/2.55;s.nextSibling.textContent=Math.max(1,Math.round(v))+'%';s.style.setProperty('--p',v+'%')}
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
 const live=ezLive(),id=ezLoaded();
 gId('ezName').setAttribute('aria-label',gId('namelabel').textContent+', choose controller');
 gId('ezHost').textContent=gdRemote&&' at '+gdRemote;
 gId('ezPwr').setAttribute('aria-pressed',isOn);
 ezBriT();
 const fx=[...new Set(live.map(g=>g.fx===232&&gdSceneAt(g.c3)?.name||gsFx(g.fx)))],name=id?pJson[id].n||'Preset '+id:fx.length>1?'Mixed effects':fx[0]||'';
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
 const fz=gId('ezFrz');
 ezOnly(fz,selectedFx!==0);
 fz.textContent=tg.length&&tg.every(x=>x.frz)?'Resume animation':'Pause animation';
 if(fx||!g)return;
 const scene=g.fx===232,c=gdCaps(g.fx),plain=hasRGB&&!scene&&c.cols>0,own=scene||hasRGB&&!c.cols&&!c.pal;
 ezOnly(gId('ezOwn'),own);
 gId('ezOwn').firstChild.textContent=scene?'This animation carries its own colors.':gsFx(g.fx)+' makes its own colors. Choose another effect to use yours.';
 ezOnly(gId('ezOwn').lastChild,scene);
 for(const i of ['csl','ezSw','ezHueL'])ezOnly(gId(i),plain);
 ezOnly(gId('ezTh'),hasRGB&&!own);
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
function ezSettings(){
 const n=ezLive().length;
 const rows=[['zones','Zones',isM?`${mw} × ${mh} matrix`:`${n} zone${n===1?'':'s'} on ${ledCount} LEDs`],
  ['ctl','Controllers and sync','Choose a controller, or link lights together'],
  ['sound','Microphone and speaker',gdSound==null?'Game sounds':'Sound reactive effects are '+(gdSound?'on':'off')],
  ['look2',cfg.theme.base==='light'?'Use the dark theme':'Use the light theme','Changes this phone or computer only'],
  ...(navigator.standalone||matchMedia('(display-mode:standalone)').matches?[]:[['install','Add to Home Screen','Open GlowDeck like an app']]),
  ['update','Updates',gdVersion?'GlowDeck '+gdVersion.replace(/^v/,''):'Check for a new version'],
  ['adv','Advanced','Files, palettes, controller settings, restart']];
 const h=rows.map(([k,t,s])=>`<button type="button" data-z="${k}"${k==='adv'?` aria-expanded="${!!ez.adv}"`:''}><span><b>${t}</b><small>${esc(s)}</small></span>${ezSvg(k==='adv'?'m6 9 6 6 6-6':EZ_FWD)}</button>`).join('')+
  (ez.adv?'<div>'+[['Files','/edit'],['Custom palettes','/cpal.htm'],['Controller settings','/settings']].map(x=>`<a href="${esc(getURL(x[1]))}">${x[0]}</a>`).join('')+[['lv','Live view from the controller'],['info','Device information'],['restart','Restart controller']].map(x=>`<button type="button" data-z="${x[0]}">${x[1]}</button>`).join('')+'</div>':'');
 const box=gId('ezRows');if(box.dataset.h!==h){box.dataset.h=h;box.innerHTML=h}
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
 if(b.closest('#ezTabs')){ez.tab=x.t;if(x.t==='fx'){gdKey='';gdRender()}return ezDraw()}
 if(b.closest('#ezSw')){pC(x.c);return ezDraw()}
 if(x.th)return ezTheme(+x.th);
 if(b.closest('#ezSplit'))return ezSplit(+x.n);
 if(b.closest('#ezDir')){const i=GS_DIR[x.i];return ezZone(t=>{t.rev=!!i[2];t.mi=!!i[3]})}
 if(b.closest('#ezNl'))return x.m==='x'?ezTimerSheet():ezSetTimer(+x.m);
 switch(x.z){
  case 'ctl':return toggleNodes();
  case 'pwr':togglePower();return ezDraw();
  case 'back':return ezBack();
  case 'undo':return ezUndo();
  case 'save':return gdSaveSheet();
  case 'edit':ez.tab='fx';ezPick(ezLive().map(g=>g.id));return ezGo('look');
  case 'all':ezPick(ezLive().map(g=>g.id));return ezDraw();
  case 'pick':return gdSegSheet();
  case 'freeze':{const t=ezTargets(),frz=!t.every(g=>g.frz);return requestJson({seg:t.map(g=>({id:g.id,frz}))})}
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
   ...(gdSound==null?[]:[[gdSound?'Turn off sound reactive effects':'Turn on sound reactive effects',()=>gdSetSound(!gdSound)],
    ['Set up a microphone',()=>{location.href=getURL('/settings/um')}]]),
   ['Game sounds and speaker',()=>ezGo('sports'),'',gdSound==null?'In Sports. This controller’s firmware has no microphone support.':'In Sports, under Sound']]);
  case 'look2':tglTheme();return ezDraw();
  case 'install':return gdInstall();
  case 'update':location.href=getURL('/gd');return;
  case 'adv':ez.adv=!ez.adv;return ezDraw();
  case 'lv':return ezLiveView();
  case 'info':return toggleInfo();
  case 'restart':return gdRestart();
  case 'zones':case 'segments':case 'presets':return ezGo(x.z);
 }
}
