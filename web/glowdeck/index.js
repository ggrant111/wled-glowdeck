//page js
var loc = false, locip, locproto = "http:";
var isOn = false, nlA = false, isLv = false, isInfo = false, isNodes = false, syncSend = false/*, syncTglRecv = true*/;
var hasWhite = false, hasRGB = false, hasCCT = false, has2D = false;
var nlDur = 60, nlTar = 0;
var nlMode = false;
var segLmax = 0; // size (in pixels) of largest selected segment
var selectedFx = 0;
var selectedPal = 0;
var csel = 0; // selected color slot (0-2)
var cpick; // iro color picker
var currentPreset = -1;
var lastUpdate = 0;
var segCount = 0, ledCount = 0, lowestUnused = 0, maxSeg = 0, lSeg = 0;
var pcMode = false, pcModeA = false, lastw = 0, wW;
var simplifiedUI = false;
var tr = 7;
var d = document;
const ranges = RangeTouch.setup('input[type="range"]', {});
var palettesData;
var fxdata = [];
var pJson = {}, eJson = {}, lJson = {};
var plJson = {}; // array of playlists
var pN = "", pI = 0, pNum = 0;
var pmt = 1, pmtLS = 0;
var lastinfo = {};
var isM = false, mw = 0, mh=0;
var bsOpts = null; // blending style options snapshot, used for dynamic filtering based on matrix mode (iOS compatibility)
var ws, wsRpt=0;
var _selFxInterval = null; // interval ID for selected effect position update
var cfg = {
	theme:{base:"dark", bg:{url:"", rnd: false, rndGrayscale: false, rndBlur: false}, alpha:{bg:0.6,tab:0.8}, color:{bg:""}},
	comp :{colors:{picker: true, rgb: false, quick: true, hex: false},
		  labels:true, pcmbot:false, pid:true, seglen:false, segpwr:false, segexp:false,
		  css:true, hdays:false, fxdef:true, on:0, off:0, idsort: false}
};
// [year (0 for any year), month, day, duration in days, image url]
var hol = [
	[0, 12, 24, 4, "https://aircoookie.github.io/xmas.png"],		// christmas
	[0, 3, 17, 1, "https://images.alphacoders.com/491/491123.jpg"],	// st. Patrick's day
	[2027, 3, 28, 2, "https://aircoookie.github.io/easter.png"],	// easter 2027
	[2028, 4, 16, 2, "https://aircoookie.github.io/easter.png"],	// easter 2028
	//[2029, 4, 1, 2, "https://aircoookie.github.io/easter.png"],	// easter 2029
	[0, 7, 4, 1, "https://images.alphacoders.com/516/516792.jpg"],	// 4th of July
	[0, 1, 1, 1, "https://images.alphacoders.com/119/1198800.jpg"]	// new year
];

// load iro.js sequentially to avoid 503 errors, retries until successful
(function loadIro() {
	const l = d.createElement('script');
	l.src = 'iro.js';
	l.onload = () => {
		cpick = new iro.ColorPicker("#picker", {
			width: 260,
			handleRadius: 12,
			wheelLightness: false,
			wheelAngle: 270,
			wheelDirection: "clockwise",
			layout: [{component: iro.ui.Wheel, options: {}}]
		});
		d.readyState === 'complete' ? onLoad() : window.addEventListener('load', onLoad);
	};
	l.onerror = () => setTimeout(loadIro, 100);
	document.head.appendChild(l);
})();


function handleVisibilityChange() {if (!d.hidden && new Date () - lastUpdate > 3000) requestJson();}
function sCol(na, col) {d.documentElement.style.setProperty(na, col);}
function gId(c) {return d.getElementById(c);}
function gEBCN(c) {return d.getElementsByClassName(c);}
function isEmpty(o) {for (const i in o) return false; return true;}
function isObj(i) {return (i && typeof i === 'object' && !Array.isArray(i));}
function isNumeric(n) {return !isNaN(parseFloat(n)) && isFinite(n);}
function esc(s) {return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

// returns true if dataset R, G & B values are 0
function isRgbBlack(a) {return (parseInt(a.r) == 0 && parseInt(a.g) == 0 && parseInt(a.b) == 0);}

// returns RGB color from a given dataset
function rgbStr(a) {return "rgb(" + a.r + "," + a.g + "," + a.b + ")";}

// brightness approximation for selecting white as text color if background bri < 127, and black if higher

// sets background of color slot selectors
function setCSL(cs) {
	const w = Number(cs.dataset.w) || 0;
	const rgb = hasRGB && !isRgbBlack(cs.dataset);
	const white = 'rgb(' + [w,w,w] + ')';
	const color = rgb ? rgbStr(cs.dataset) : white;
	cs.style.setProperty('--swatch', rgb && hasWhite && w ? 'linear-gradient('+color+' 30%,'+white+')' : color);
}

function applyCfg()
{
	cTheme(cfg.theme.base === "light");
	var bg = cfg.theme.color.bg;
	if (bg) sCol('--c-1', bg);
	var l = cfg.comp.labels;
	sCol('--bhd', l ? "block":"none"); // show/hide labels
	sCol('--sgp', !cfg.comp.segpwr ? "block":"none"); // show/hide segment power
	size();
	localStorage.setItem('wledUiCfg', JSON.stringify(cfg));
	if (lastinfo.leds) updateUI(); // update component visibility
}


function tglTheme()
{
	cfg.theme.base = (cfg.theme.base === "light") ? "dark":"light";
	applyCfg();
}

function tglLabels()
{
	cfg.comp.labels = !cfg.comp.labels;
	applyCfg();
}

function gdChannels(rgb) {
	cfg.comp.colors.rgb = rgb;
	applyCfg();
}

function cTheme(light) {
	d.documentElement.classList.toggle('light', light);
	d.querySelector('meta[name="theme-color"]').content = light ? '#f2f2f7' : '#0c0d10';
	gId('imgw').style.filter = light ? 'invert(0.8)' : '';
	const f = gId('gdPanel').querySelector('iframe');
	try {f?.contentWindow.postMessage({gdTheme:cfg.theme.base}, f.dataset.origin);} catch(e) {}
}

function loadBg() {
	const { url: iUrl, rnd: iRnd } = cfg.theme.bg;
	const bg = gId('bg');
	const img = d.createElement("img");
	img.src = iUrl;
	if (!iUrl || iRnd) {
		const today = new Date();
		for (const holiday of (hol || [])) {
			const year = holiday[0] == 0 ? today.getFullYear() : holiday[0];
			const holidayStart = new Date(year, holiday[1]-1, holiday[2]);
			const holidayEnd = new Date(holidayStart);
			holidayEnd.setDate(holidayEnd.getDate() + holiday[3]);
			if (today >= holidayStart && today <= holidayEnd) img.src = holiday[4];
		}
	}
	img.addEventListener('load', (e) => {
		var a = parseFloat(cfg.theme.alpha.bg);
		if (isNaN(a)) a = 0.6;
		bg.style.opacity = a;
		bg.style.backgroundImage = `url(${img.src})`;
		gId('namelabel').style.color = "var(--c-c)"; // improve namelabel legibility on background image
	});
}

function loadSkinCSS(cId) {
	return new Promise((resolve, reject) => {
		if (gId(cId)) return resolve();
		const l = d.createElement('link');
		l.id = cId;
		l.rel = 'stylesheet';
		l.href = getURL('/skin.css');
		l.onload = resolve;
		l.onerror = reject;
		d.head.appendChild(l);
	});
}

function getURL(path) {
	return (loc ? locproto + "//" + locip : "") + path;
}
function onLoad()
{
	let l = window.location;
	if (l.protocol == "file:") {
		loc = true;
		locip = localStorage.getItem('locIp');
		if (!locip) {
			locip = prompt("File Mode. Please enter WLED IP!");
			localStorage.setItem('locIp', locip);
		}
	} else {
		// detect reverse proxy and/or HTTPS
		let pathn = l.pathname;
		let paths = pathn.slice(1,pathn.endsWith('/')?-1:undefined).split("/");
		locproto = l.protocol;
		locip = l.hostname + (l.port ? ":" + l.port : "");
		if (paths.length > 0 && paths[0]!=="") {
			loc = true;
			locip +=  "/" + paths.join('/');
		} else if (locproto==="https:") {
			loc = true;
		}
	}
	gdHome = {loc, locip, locproto};
	var sett = localStorage.getItem('wledUiCfg');
	if (sett) cfg = mergeDeep(cfg, JSON.parse(sett));

	tooltip();
	resetPUtil();
	initFilters();

	pcModeA = localStorage.getItem('gdWide') === 'true';
	applyCfg();
	if (cfg.comp.hdays) { //load custom holiday list
		fetch(getURL("/holidays.json"), {	// may be loaded from external source
			method: 'get'
		})
		.then((res)=>{
			//if (!res.ok) showErrorToast();
			return res.json();
		})
		.then((json)=>{
			if (Array.isArray(json)) hol = json;
			//TODO: do some parsing first
		})
		.catch((e)=>{
			console.log("No array of holidays in holidays.json. Defaults loaded.");
		})
		.finally(()=>{
			loadBg();
		});
	} else
		loadBg();

	initPickers();
	selectSlot(0);
	updateTablinks(0);
	handleLocationHash();
	cpick.on("input:end", () => {setColor(1);});
	cpick.on("color:change", () => {updatePSliders()});
	gdBoot();
	resetUtil();

	d.addEventListener("visibilitychange", handleVisibilityChange, false);
	//size();
	gId('cv').hidden=true;
	d.querySelectorAll('input[type="range"]').forEach((sl)=>{
		sl.addEventListener('touchstart', toggleBubble);
		sl.addEventListener('touchend', toggleBubble);
	});
	// limiter for all number inputs except segment inputs: limit inputs instantly  note: segment inputs are special if matrix is enabled, they allow for trailing strips, need a lot of special cases to handle that
	d.addEventListener("input", function(e) {
		const t = e.target;
		if (t.tagName === "INPUT" && t.type === "number" && !(t.id && t.id.startsWith("seg"))) {
			let val = parseFloat(t.value);
			const max = parseFloat(t.max);
			const min = parseFloat(t.min);

			if (!isNaN(val)) {
				if (val > max) t.value = max;
				if (val < min) t.value = min;
				if (t.oninput) t.oninput(); // refresh UI labels
			}
		}
	}, false);
}

// Load initial data sequentially, no parallel requests to avoid "503" errors when heap is low (slower but much more reliable)
async function loadDevice() {
	await loadPalettes();        // loads base palettes and builds #pallist (safe first)
	await loadFXData();          // loads fx data
	await loadFX();              // populates effect list
	await requestJson();         // updates info variables
	await loadPalettesData();    // fills palettesData[] for previews
	populatePalettes();          // repopulate with custom palettes now that cpalcount is known
	pmtLS = localStorage.getItem(gdK('wledPmt'));
	if(pmt == pmtLS) populatePresets(true); // load presets from localStorage if signature matches (i.e. no device reboot)
	else await loadPresets();    // load and populate presets
	if (cfg.comp.css) await loadSkinCSS('skinCss');
	if (!ws) makeWS();
}

function updateTablinks(tabI) {
	Array.from(gEBCN('tablinks')).forEach((tab,i)=>{
		tab.classList.toggle('active',i===tabI);
		if(i===tabI) tab.setAttribute('aria-current','page');
		else tab.removeAttribute('aria-current');
	});
	Array.from(gEBCN('tabcontent')).forEach((page,i)=>page.inert = !pcMode && i!==tabI);
}

function openTab(tabI) {
	const panel = gId('gdPanel');
	if ((tabI!==1 && !pcMode) || tabI===4) gId('gdAdjust')?.close();
	if (isInfo) toggleInfo();
	if (isNodes) toggleNodes();
	if (tabI===4) {
		if (!panel.firstChild || panel.dataset.host !== gdRemote) gdSports();
	} else {
		if(panel.firstChild) {panel.replaceChildren(); delete panel.dataset.host;}
		_C.inert = false;
		iSlide = simplifiedUI ? 0 : tabI;
		_C.style.setProperty('--i',pcMode ? 0 : iSlide);
	}
	updateTablinks(tabI===4 ? 4 : iSlide);
	gdCompact();
	const next = ['Colors','Effects','Segments','Presets','Sports'][tabI];
	if(location.hash!=='#'+next) {
		if(!location.hash) history.replaceState(null,'','#'+next);
		else history.pushState(null,'','#'+next);
	}
}

function handleLocationHash() {
	switch (window.location.hash) {
		case "#Sports": openTab(4); break;
		case "": case "#Colors": openTab(0); break;
		case "#Effects": openTab(1); break;
		case "#Segments": openTab(2); break;
		case "#Presets": openTab(3); break;
		case "#Schedules": scOpen(); break;
	}
}

var timeout;
function showToast(text, error = false)
{
	var x = gId('toast');
	//if (error) text += '<i class="icons btn-icon" style="transform:rotate(45deg);position:absolute;top:10px;right:0px;" onclick="clearErrorToast(100);">&#xe18a;</i>';
	x.innerHTML = text;
	x.classList.add(error ? 'error':'show');
	clearTimeout(timeout);
	x.style.animation = 'none';
	timeout = setTimeout(()=>{ x.classList.remove('show'); }, 2900);
	if (error) console.log(text);
}

function showErrorToast()
{
	gdConn('r');
	showToast('Connection to light failed!', true);
}

function clearErrorToast(n=5000)
{
	var x = gId('toast');
	if (x.classList.contains('error')) {
		clearTimeout(timeout);
		timeout = setTimeout(()=>{
			x.classList.remove('show');
			x.classList.remove('error');
		}, n);
	}
}

function getRuntimeStr(rt)
{
	var t = parseInt(rt);
	var days = Math.floor(t/86400);
	var hrs = Math.floor((t - days*86400)/3600);
	var mins = Math.floor((t - days*86400 - hrs*3600)/60);
	var str = days ? (days + " " + (days == 1 ? "day" : "days") + ", ") : "";
	str += (hrs || days) ? (hrs + " " + (hrs == 1 ? "hour" : "hours")) : "";
	if (!days && hrs) str += ", ";
	if (t > 59 && !days) str += mins + " min";
	if (t < 3600 && t > 59) str += ", ";
	if (t < 3600) str += (t - mins*60) + " sec";
	return str;
}

function inforow(key, val, unit = "")
{
	return `<tr><td class="keytd">${key}</td><td class="valtd">${val}${unit}</td></tr>`;
}

function getLowestUnusedP()
{
	var l = 1;
	for (var key in pJson) if (key == l) l++;
	if (l > 250) l = 250;
	return l;
}

function checkUsed(i)
{
	var id = gId(`p${i}id`).value;
	if (pJson[id] && (i == 0 || id != i))
		gId(`p${i}warn`).innerHTML = `&#9888; Overwriting ${pName(id)}!`;
	else
		gId(`p${i}warn`).innerHTML = id>250?"&#9888; ID must be 250 or less.":"";
}

function pName(i)
{
	var n = "Preset " + i;
	if (pJson && pJson[i] && pJson[i].n) n = pJson[i].n;
	return esc(n);
}

function isPlaylist(i)
{
	if (isNumeric(i)) return pJson[i].playlist && pJson[i].playlist.ps;
	if (isObj(i)) return i.playlist && i.playlist.ps;
	return false;
}

function papiVal(i)
{
	if (!pJson || !pJson[i]) return "";
	var o = Object.assign({},pJson[i]);
	if (o.win) return o.win;
	delete o.n; delete o.p; delete o.ql;
	return JSON.stringify(o);
}

function qlName(i)
{
	if (!pJson || !pJson[i] || !pJson[i].ql) return "";
	return esc(pJson[i].ql);
}

function cpBck()
{
	var copyText = gId("bck");

	copyText.select();
	copyText.setSelectionRange(0, 999999);
	d.execCommand("copy");
	showToast("Copied to clipboard!");
}

function presetError(empty)
{
	var hasBackup = false; var bckstr = "";
	try {
		bckstr = localStorage.getItem(gdK("wledP"));
		if (bckstr.length > 10) hasBackup = true;
	} catch (e) {}

	var cn = `<div class="pres c${empty?' gdEmpty':''}" style="padding:8px;margin-bottom:8px;${empty?'':'cursor:pointer;'}" ${empty?'':'onclick="loadPresets();"'}>`;
	if (empty)
		cn += `No presets yet. Save the current colors and effect as a preset to bring them back with one tap.`;
	else
		cn += `Sorry, there was an issue loading your presets!`;

	if (hasBackup) {
		cn += `<br><br>`;
		if (empty)
			cn += `However, there is backup preset data of a previous installation available.<br>(Saving a preset will hide this and overwrite the backup)`;
		else
			cn += `Here is a backup of the last known good state:`;
		cn += `<textarea id="bck"></textarea><br><button class="btn" style="margin-top:12px;" onclick="cpBck()">Copy to clipboard</button>`;
		cn += `<br><button type="button" class="btn" style="margin-top:12px;" onclick="restore(gId('bck').value)">Restore</button>`;
	}
	cn += `</div>`;
	gId('pcont').innerHTML = cn;
	if (hasBackup) gId('bck').value = bckstr;
}

function restore(txt) {
	var req = new XMLHttpRequest();
	req.addEventListener('load', function(){showToast(this.responseText,this.status >= 400)});
	req.addEventListener('error', function(e){showToast(e.stack,true);});
	req.open("POST", getURL("/upload"));
	var formData = new FormData();
	var b = new Blob([txt], {type: "application/json"});
	formData.append("data", b, '/presets.json');
	req.send(formData);
	setTimeout(loadPresets, 2000);
	return false;
}

async function loadPresets() {
	return new Promise((resolve) => {
		fetch(getURL('/presets.json'), {method: 'get'})
		.then(res => res.status=="404" ? {"0":{}} : res.json())
		.then(json => {
			pJson = json;
			populatePresets();
			resolve();
		})
		.catch(() => {
			presetError(false);
			resolve();
		})
	});
}

async function loadPalettes(retry=0) {
	return new Promise((resolve) => {
		fetch(getURL('/json/palettes'), {method: 'get'})
		.then(res => res.ok ? res.json() : Promise.reject())
		.then(json => {
			lJson = Object.entries(json);
			populatePalettes();
			resolve();
		})
		.catch((e) => {
			if (retry<5) {
				setTimeout(() => loadPalettes(retry+1).then(resolve), 100);
			} else {
				showToast(e, true);
				resolve();
			}
		});
	});
}

async function loadFX(retry=0) {
	return new Promise((resolve) => {
		fetch(getURL('/json/effects'), {method: 'get'})
		.then(res => res.ok ? res.json() : Promise.reject())
		.then(json => {
			eJson = Object.entries(json);
			populateEffects();
			resolve();
		})
		.catch((e) => {
			if (retry<5) {
				setTimeout(() => loadFX(retry+1).then(resolve), 100);
			} else {
				showToast(e, true);
				resolve();
			}
		});
	});
}

async function loadFXData(retry=0) {
	return new Promise((resolve) => {
		fetch(getURL('/json/fxdata'), {method: 'get'})
		.then(res => res.ok ? res.json() : Promise.reject())
		.then(json => {
			fxdata = json||[];
			fxdata.shift();
			fxdata.unshift(";!;");
			resolve();
		})
		.catch((e) => {
			fxdata = [];
			if (retry<5) {
				setTimeout(() => loadFXData(retry+1).then(resolve), 100);
			} else {
				showToast(e, true);
				resolve();
			}
		});
	});
}

var pQL = [];
function populateQL()
{
	var cn = "";
	if (pQL.length > 0) {
		pQL.sort((a,b) => a[0]-b[0]);
		cn += `<p class="labels hd">Quick load</p>`;
		for (var key of (pQL||[])) {
			cn += `<button class="btn btn-xs psts" id="p${key[0]}qlb" title="${key[2]?key[2]:''}" onclick="setPreset(${key[0]});">${key[1]}</button>`;
		}
		gId('pql').classList.add('expanded');
	} else gId('pql').classList.remove('expanded');
	gId('pql').innerHTML = cn;
}

// Use the saved primary channel for both the shortcut and the preset list.
// Playlists and command-only presets may have no saved color.
function gdRGBok(c) { return Array.isArray(c) && c.length>=3 && c.slice(0,3).every(Number.isFinite); }
// What a saved segment shows: its palette's colors when the effect draws from a palette,
// otherwise its primary color. WLED's Default palette (0) means the segment colors for
// effects that use color slots, and its own palette only for palette-only effects.
function gdSegPal(s) {
	if(!isObj(s) || !Number.isFinite(s.fx) || !Number.isFinite(s.pal) || !isObj(palettesData)) return '';
	const caps = gdCaps(s.fx);
	if(!caps.pal || (s.pal==0 && caps.cols)) return '';
	const pd = palettesData[s.pal];
	if(!Array.isArray(pd) || !pd.length) return '';
	const cols = (s.col||[]).filter(gdRGBok), list = pd.length==1 ? [pd[0],pd[0]] : pd;
	return list.map((e,j)=>{
		let c, pos = j/(list.length-1);
		if(Array.isArray(e)) { c = 'rgb('+e.slice(1,4)+')'; pos = e[0]/255; }
		else if(e=='r') c = `hsl(${j*67%360} 85% 55%)`; // Random palette: a fixed stand-in
		else { const k = cols[+e[1]-1] || [0,0,0]; c = 'rgb('+k.slice(0,3)+')'; }
		return [c,pos];
	});
}
function gdStops(list,from=0,to=100) { return list.map(([c,p])=>`${c} ${(from+(to-from)*p).toFixed(1)}%`).join(','); }
function gdPresetSegs(p) { return (Array.isArray(p?.seg) ? p.seg : isObj(p?.seg) ? [p.seg] : []).filter(s=>isObj(s) && s.stop!==0); }

function gdPresetSwatch(id) {
	const s = gdPresetSegs(pJson[id])[0];
	const pal = gdSegPal(s);
	if(pal) return `<span class="presetDot presetPal" style="background:linear-gradient(90deg,${gdStops(pal)})" aria-hidden="true"></span>`;
	const rgb = s?.col?.[0];
	if(!gdRGBok(rgb)) return '';
	return '<span class="presetDot" style="background:rgb('+rgb.slice(0,3)+')" aria-hidden="true"></span>';
}

// A preset row's look: one block per saved segment, its palette or primary color, then the
// first segment's effect and the segment count. Playlists and command-only presets show none.
function gdPresetLook(id) {
	const p = pJson[id];
	if(!isObj(p) || isPlaylist(id)) return '';
	return gdSegsLook(gdPresetSegs(p));
}
function gdSegsLook(segs) {
	const looks = segs.map(s=>gdSegPal(s) || (gdRGBok(s.col?.[0]) ? 'rgb('+s.col[0].slice(0,3)+')' : '')).filter(Boolean).slice(0,8);
	const fx = segs.find(s=>Number.isFinite(s.fx));
	const name = fx && Array.isArray(eJson) ? eJson.find(o=>o.id==fx.fx)?.name : '';
	const info = [name, segs.length>1 ? segs.length+' segments' : ''].filter(Boolean).join(' · ');
	if(!looks.length && !info) return '';
	const n = looks.length;
	const stops = looks.map((l,i)=>typeof l==='string' ? `${l} ${i/n*100}% ${(i+1)/n*100}%` : gdStops(l,i/n*100,(i+1)/n*100)).join(',');
	const bar = n ? `<span class="gdPsBar" style="background:linear-gradient(90deg,${stops})"></span>` : '';
	return `<span class="gdPsLook" aria-hidden="true">${bar}${info ? '<small>'+esc(info)+'</small>' : ''}</span>`;
}

// Menu → Restart controller. Asks first, then stays on the page, which reconnects
// once the controller is back.
async function gdRestart() {
	const name = gId('namelabel').textContent.trim() || 'the controller';
	if (!confirm('Restart '+name+'? The lights go out for a few seconds.')) return;
	try { await requestJson({rb:true}); } catch(e) {}
	showToast('Restarting '+name+'…');
}

function gdPress(e) {
	if (e.key==='Enter' || e.key===' ') {
		e.preventDefault();
		e.currentTarget.click();
	}
}

function populatePresets(fromls)
{
	if (fromls) pJson = JSON.parse(localStorage.getItem(gdK("wledP")));
	if (!pJson) {loadPresets(); return;} // note: no await as this is a fallback that should not be needed as init function fetches pJson
	delete pJson["0"];
	var cn = "";
	var arr = Object.entries(pJson).sort(cmpP);
	pQL = [];
	var is = [];
	pNum = 0;
	for (var key of (arr||[]))
	{
		if (!isObj(key[1])) continue;
		let i = parseInt(key[0]);
		var qll = key[1].ql;
		if (qll) pQL.push([i, esc(qll), pName(i)]);
		is.push(i);

		cn += `<div class="pres lstI" id="p${i}o">`;
		if (cfg.comp.pid) cn += `<div class="pid">${i}</div>`;
		cn += `<div class="pname lstIname" role="button" tabindex="0" onkeydown="gdPress(event)" onclick="setPreset(${i})">${i==lastinfo.leds.bootps?"<i class='icons btn-icon'>&#xe410;</i>":""}${isPlaylist(i)?"<i class='icons btn-icon'>&#xe139;</i>":""}${pName(i)}${gdPresetLook(i)}
	<i class="icons edit-icon flr" id="p${i}nedit" onclick="tglSegn(${i+100})">&#xe2c6;</i></div>
	<i class="icons e-icon flr" role="button" tabindex="0" onkeydown="gdPress(event)" aria-label="Edit ${pName(i)}" id="sege${i+100}" onclick="expand(${i+100})">&#xe395;</i>
	<div class="presin lstIcontent" id="seg${i+100}"></div>
</div>`;
		pNum++;
	}

	gId('pcont').innerHTML = cn;
	if (pNum > 0) {
		if (pmtLS != pmt && pmt != 0) {
			localStorage.setItem(gdK("wledPmt"), pmt);
			pJson["0"] = {};
			localStorage.setItem(gdK("wledP"), JSON.stringify(pJson));
		}
		pmtLS = pmt;
	} else { presetError(true); }
	updatePA();
	populateQL();
	scRender();
	gdQP(pQL.length?pQL.map(q=>q[0]):is);
}

function parseInfo(i) {
	lastinfo = i;
	var name = i.name;
	gId('namelabel').textContent = name;
	gId('controller').setAttribute('aria-label',name + (gdRemote ? ' at ' + gdRemote : '') + ', choose controller');
	if (!gdRemote) {gdHomeName = name; gdHomeNdc = i.ndc; if (i.ip) gdHomeIp = i.ip;}
	gId('leds').textContent = i.leds.count + (i.leds.count===1?' LED':' LEDs');
	if (name === "Dinnerbone") d.documentElement.style.transform = "rotate(180deg)"; // Minecraft easter egg
	if (i.live) name = "(Live) " + name;
	if (loc && !gdRemote) name = "(L) " + name;
	d.title = 'GlowDeck · ' + name;
	simplifiedUI = i.simplifiedui;
	ledCount     = i.leds.count;
	//syncTglRecv   = i.str;
	maxSeg       = i.leds.maxseg;
	pmt          = i.fs.pmt;
	// do we have a matrix set-up
	mw = i.leds.matrix ? i.leds.matrix.w : 0;
	mh = i.leds.matrix ? i.leds.matrix.h : 0;
	isM = mw>0 && mh>0;
	if (!bsOpts) bsOpts = Array.from(gId('bs').options).map(o => o.cloneNode(true)); // snapshot all options on first call
	const bsSel = gId('bs');
	// note: style.display='none' for option elements is not supported on all browsers (notably iOS)
	bsSel.replaceChildren(...bsOpts.filter(o => isM || o.dataset.type !== "2D").map(o => o.cloneNode(true))); // allow all in matrix mode, filter 2D blends otherwise
	if (!isM) {
		gId("filter2D").classList.add('hide'); // hide 2D effects in non-matrix mode
	} else {
		gId("filter2D").classList.remove('hide');
	}
	// Updates (/gd) also manages the interface, so it stays visible when OTA is disabled.
//	if (i.noaudio) {
//		gId("filterVol").classList.add("hide");
//		gId("filterFreq").classList.add("hide");
//	}
//	if (!i.u || !i.u.AudioReactive) {
//		gId("filterVol").classList.add("hide"); hideModes(" ♪"); // hide volume reactive effects
//		gId("filterFreq").classList.add("hide"); hideModes(" ♫"); // hide frequency reactive effects
//	}
}

//https://stackoverflow.com/questions/2592092/executing-script-elements-inserted-with-innerhtml
//var setInnerHTML = function(elm, html) {
//	elm.innerHTML = html;
//	Array.from(elm.querySelectorAll("script")).forEach( oldScript => {
//	  const newScript = d.createElement("script");
//	  Array.from(oldScript.attributes)
//		.forEach( attr => newScript.setAttribute(attr.name, attr.value) );
//	  newScript.appendChild(d.createTextNode(oldScript.innerHTML));
//	  oldScript.parentNode.replaceChild(newScript, oldScript);
//	});
//}
//setInnerHTML(obj, html);

// Controllers that still carry the factory name are listed by address instead.
function defaultName(n) { return n==='WLED' || n==='GlowDeck'; }

function populateInfo(i)
{
	var cn="";
	var pwr = i.leds.pwr;
	var pwru = "Not calculated";
	if (pwr > 1000) {pwr /= 1000; pwr = pwr.toFixed((pwr > 10) ? 0 : 1); pwru = pwr + " A";}
	else if (pwr > 0) {pwr = 50 * Math.round(pwr/50); pwru = pwr + " mA";}
	var urows="";
	if (i.u) {
		for (const [k, val] of Object.entries(i.u)) {
			if (val[1])
				urows += inforow(k,val[0],val[1]);
			else
				urows += inforow(k,val);
		}
	}
	var vcn = "Kuuhaku";
	if (i.cn) vcn = i.cn;

	cn += `v${i.ver} <i>"${vcn}"</i>${i.release ? '<br>('+i.release+')' : ''}<br><br><table>
${urows}
${urows===""?'':'<tr><td colspan=2><hr style="height:1px;border-width:0;color:gray;background-color:gray"></td></tr>'}
${i.opt&0x100?inforow("Debug","<button class=\"btn btn-xs\" onclick=\"requestJson({'debug':"+(i.opt&0x0080?"false":"true")+"});\"><i class=\"icons "+(i.opt&0x0080?"on":"off")+"\">&#xe08f;</i></button>"):''}
<tr id="gdVer" style="display:none"><td class="keytd">GlowDeck</td><td class="valtd"></td></tr>
${inforow("Build",i.vid)}
${inforow("Signal strength",i.wifi.signal +"% ("+ i.wifi.rssi, " dBm)")}
${i.wifi.band?inforow("WiFi band",i.wifi.band + " (Ch " + i.wifi.channel + ")"):""}
${inforow("Uptime",getRuntimeStr(i.uptime))}
${inforow("Time",i.time)}
${inforow("Free heap",(i.freeheap/1024).toFixed(1)," kB")}
${i.psram?inforow("Free PSRAM",(i.psram/1024).toFixed(1)," kB"):""}
<tr><td colspan=2><hr class="sml"></td></tr>
${i.leds.count?inforow("Total LEDs",i.leds.count):""}
${inforow("Estimated current",pwru)}
${inforow("Average FPS",i.leds.fps)}
<tr><td colspan=2><hr class="sml"></td></tr>
${inforow("MAC address",i.mac)}
${inforow("CPU clock",i.clock," MHz")}
${inforow("Flash size",i.flash," MB")}
${inforow("Filesystem",i.fs.u + "/" + i.fs.t + " kB (" +Math.round(i.fs.u*100/i.fs.t) + "%)")}
${inforow("Environment",i.arch + " " + i.core + ( i.lwip ? " (" + i.lwip + ")" : ""))}
${i.repo?inforow("GitHub","<a href=\"https://github.com/"+i.repo+"\" target=\"_blank\" rel=\"noopener noreferrer\">" + i.repo + "</a>"):""}
</table>`;
	gId('kv').innerHTML = cn;
	showGdVersion();
	//  update all sliders in Info
	d.querySelectorAll('#kv .sliderdisplay').forEach((sd,i) => {
		let s = sd.previousElementSibling;
		if (s) updateTrail(s);
	});
}

// GlowDeck firmware and interface versions come from the Updates service.
var gdVersion = null;
function showGdVersion()
{
	let row = gId('gdVer');
	let show = () => {
		if (!row || !gdVersion) return;
		row.lastElementChild.textContent = gdVersion;
		row.style.display = '';
	};
	if (gdVersion) return show();
	fetch(getURL('/gd/status'), {cache:'no-store'})
	.then(r => r.ok ? r.json() : null)
	.then(s => {
		if (!s) return;
		let fw = s.fw || '', ui = s.version || '';
		if (!fw && !ui) return;
		gdVersion = fw && ui && fw !== ui ? `firmware ${fw}, interface ${ui}` : (fw || ui);
		row = gId('gdVer');
		show();
	})
	.catch(() => {});
}

function populateSegments(s)
{
	gsSync(s);
	var cn = "";
	let li = lastinfo;
	segCount = 0; lowestUnused = 0; lSeg = 0;

	for (var inst of (s.seg||[])) {
		segCount++;

		let i = parseInt(inst.id);
		if (i == lowestUnused) lowestUnused = i+1;
		if (i > lSeg) lSeg = i;

		let sg = gId(`seg${i}`);
		let exp = sg ? (sg.classList.contains('expanded') || (i===0 && cfg.comp.segexp)) : false;

		// segment set icon color
		let cG = "var(--c-b)";
		switch (inst.set) {
			case 1: cG = "var(--c-r)"; break;
			case 2: cG = "var(--c-g)"; break;
			case 3: cG = "var(--c-l)"; break;
		}

		let segp = `<div id="segp${i}" class="sbs">`+
						`<i class="icons slider-icon pwr ${inst.on ? "act":""}" id="seg${i}pwr" title="Power" onclick="setSegPwr(${i})">&#xe08f;</i>`+
						`<div class="sliderwrap il" title="Opacity/Brightness">`+
							`<input id="seg${i}bri" class="noslide" onchange="setSegBri(${i})" oninput="updateTrail(this)" max="255" min="1" type="range" value="${inst.bri}" />`+
							`<div class="sliderdisplay"></div>`+
						`</div>`+
					`</div>`;
		let staX = inst.start;
		let stoX = inst.stop;
		let staY = inst.startY;
		let stoY = inst.stopY;
		let isMSeg = isM && staX<mw*mh; // 2D matrix segment
		let rvXck = `<label class="check revchkl">Reverse ${isM?'':'direction'}<input type="checkbox" id="seg${i}rev" onchange="setRev(${i})" ${inst.rev?"checked":""}><span class="checkmark"></span></label>`;
		let miXck = `<label class="check revchkl">Mirror<input type="checkbox" id="seg${i}mi" onchange="setMi(${i})" ${inst.mi?"checked":""}><span class="checkmark"></span></label>`;
		let rvYck = "", miYck ="";
		let smpl = simplifiedUI ? 'hide' : '';
		if (isMSeg) {
			rvYck = `<label class="check revchkl">Reverse<input type="checkbox" id="seg${i}rY" onchange="setRevY(${i})" ${inst.rY?"checked":""}><span class="checkmark"></span></label>`;
			miYck = `<label class="check revchkl">Mirror<input type="checkbox" id="seg${i}mY" onchange="setMiY(${i})" ${inst.mY?"checked":""}><span class="checkmark"></span></label>`;
		}
		let map2D = `<div id="seg${i}map2D" data-map="map2D" class="lbl-s hide">Expand 1D FX<br>`+
						`<div class="sel-p"><select class="sel-p" id="seg${i}m12" onchange="setM12(${i})">`+
							`<option value="0" ${inst.m12==0?' selected':''}>Pixels</option>`+
							`<option value="1" ${inst.m12==1?' selected':''}>Bar</option>`+
							`<option value="2" ${inst.m12==2?' selected':''}>Arc</option>`+
							`<option value="3" ${inst.m12==3?' selected':''}>Corner</option>`+
							`<option value="4" ${inst.m12==4?' selected':''}>Pinwheel</option>`+
						`</select></div>`+
					`</div>`;
		let blend = `<div class="lbl-l">Blend mode<br>`+
						`<div class="sel-p"><select class="sel-ple" id="seg${i}bm" onchange="setBm(${i})">`+
							`<option value="0" ${inst.bm==0?' selected':''}>Top/Default</option>`+
							`<option value="1" ${inst.bm==1?' selected':''}>Bottom/None</option>`+
							`<option value="2" ${inst.bm==2?' selected':''}>Add</option>`+
							`<option value="3" ${inst.bm==3?' selected':''}>Subtract</option>`+
							`<option value="4" ${inst.bm==4?' selected':''}>Difference</option>`+
							`<option value="5" ${inst.bm==5?' selected':''}>Average</option>`+
							`<option value="6" ${inst.bm==6?' selected':''}>Multiply</option>`+
							`<option value="7" ${inst.bm==7?' selected':''}>Divide</option>`+
							`<option value="8" ${inst.bm==8?' selected':''}>Lighten</option>`+
							`<option value="9" ${inst.bm==9?' selected':''}>Darken</option>`+
							`<option value="10" ${inst.bm==10?' selected':''}>Screen</option>`+
							`<option value="11" ${inst.bm==11?' selected':''}>Overlay</option>`+
							`<option value="12" ${inst.bm==12?' selected':''}>Hard Light</option>`+
							`<option value="13" ${inst.bm==13?' selected':''}>Soft Light</option>`+
							`<option value="14" ${inst.bm==14?' selected':''}>Dodge</option>`+
							`<option value="15" ${inst.bm==15?' selected':''}>Burn</option>`+
							`<option value="16" ${inst.bm==16?' selected':''}>Stencil</option>`+
						`</select></div>`+
					`</div>`;
		let sndSim = `<div data-snd="si" class="lbl-s hide">Sound sim<br>`+
						`<div class="sel-p"><select class="sel-p" id="seg${i}si" onchange="setSi(${i})">`+
							`<option value="0" ${inst.si==0?' selected':''}>BeatSin</option>`+
							`<option value="1" ${inst.si==1?' selected':''}>WeWillRockYou</option>`+
							`<option value="2" ${inst.si==2?' selected':''}>10/13</option>`+
							`<option value="3" ${inst.si==3?' selected':''}>14/3</option>`+
						`</select></div>`+
					`</div>`;
		cn += `<div class="seg lstI ${i==s.mainseg && !simplifiedUI ? 'selected' : ''} ${exp ? "expanded":""}" id="seg${i}" data-set="${inst.set}">`+
				`<label class="check schkl ${smpl}">`+
					`<input type="checkbox" id="seg${i}sel" onchange="selSeg(${i})" ${inst.sel ? "checked":""}>`+
					`<span class="checkmark" title="Select"></span>`+
				`</label>`+
				`<div class="segname ${smpl}" onclick="selSegEx(${i})">`+
					`<i class="icons e-icon frz" id="seg${i}frz" title="(un)Freeze" onclick="event.preventDefault();tglFreeze(${i});">&#x${inst.frz ? (li.live && li.liveseg==i?'e410':'e0e8') : 'e325'};</i>`+
					(inst.n ? esc(inst.n) : "Segment "+i) +
					`<div class="pop hide" onclick="event.preventDefault();event.stopPropagation();">`+
						`<i class="icons g-icon" title="Set group" style="color:${cG};" onclick="this.nextElementSibling.classList.toggle('hide');">&#x278${String.fromCharCode(inst.set+"A".charCodeAt(0))};</i>`+
						`<div class="pop-c hide"><span style="color:var(--c-f);" onclick="setGrp(${i},0);">&#x278A;</span><span style="color:var(--c-r);" onclick="setGrp(${i},1);">&#x278B;</span><span style="color:var(--c-g);" onclick="setGrp(${i},2);">&#x278C;</span><span style="color:var(--c-l);" onclick="setGrp(${i},3);">&#x278D;</span></div>`+
					`</div> `+
					`<i class="icons edit-icon flr ${smpl}" id="seg${i}nedit" title="Edit" onclick="tglSegn(${i})">&#xe2c6;</i>`+
				`</div>`+
				`<i class="icons e-icon flr ${smpl}" id="sege${i}" onclick="expand(${i})">&#xe395;</i>`+
				(cfg.comp.segpwr ? segp : '') +
				`<div class="segin ${smpl}" id="seg${i}in">`+
					`<input type="text" class="ptxt" id="seg${i}t" autocomplete="off" maxlength=${li.arch=="esp8266"?32:64} value="${inst.n?esc(inst.n):""}" placeholder="Enter name..."/>`+
					`<table class="infot segt">`+
					`<tr>`+
						`<td>${isMSeg?'Start X':'Start LED'}</td>`+
						`<td>${isMSeg?(cfg.comp.seglen?"Width":"Stop X"):(cfg.comp.seglen?"LED count":"Stop LED")}</td>`+
						`<td>${isMSeg?'':'Offset'}</td>`+
					`</tr>`+
					`<tr>`+
						`<td><input class="segn" id="seg${i}s" type="number" min="0" max="${(isMSeg?mw:ledCount)-1}" value="${staX}" oninput="updateLen(${i})" onkeydown="segEnter(${i})"></td>`+
						`<td><input class="segn" id="seg${i}e" type="number" min="0" max="${(isMSeg?mw:ledCount)}" value="${stoX-(cfg.comp.seglen?staX:0)}" oninput="updateLen(${i})" onkeydown="segEnter(${i})"></td>`+
						`<td ${isMSeg?'style="text-align:revert;"':''}>${isMSeg?miXck+'<br>'+rvXck:''}<input class="segn ${isMSeg?'hide':''}" id="seg${i}of" type="number" value="${inst.of}" oninput="updateLen(${i})"></td>`+
					`</tr>`+
					(isMSeg ? '<tr><td>Start Y</td><td>'+(cfg.comp.seglen?'Height':'Stop Y')+'</td><td></td></tr>'+
					'<tr>'+
						'<td><input class="segn" id="seg'+i+'sY" type="number" min="0" max="'+(mh-1)+'" value="'+staY+'" oninput="updateLen('+i+')" onkeydown="segEnter('+i+')"></td>'+
						'<td><input class="segn" id="seg'+i+'eY" type="number" min="0" max="'+mh+'" value="'+(stoY-(cfg.comp.seglen?staY:0))+'" oninput="updateLen('+i+')" onkeydown="segEnter('+i+')"></td>'+
						'<td style="text-align:revert;">'+miYck+'<br>'+rvYck+'</td>'+
					'</tr>' : '') +
					`<tr>`+
						`<td>Grouping</td>`+
						`<td>Spacing</td>`+
						`<td></td>`+
					`</tr>`+
					`<tr>`+
						`<td><input class="segn" id="seg${i}grp" type="number" min="1" max="255" value="${inst.grp}" oninput="updateLen(${i})" onkeydown="segEnter(${i})"></td>`+
						`<td><input class="segn" id="seg${i}spc" type="number" min="0" max="255" value="${inst.spc}" oninput="updateLen(${i})" onkeydown="segEnter(${i})"></td>`+
						`<td><button class="btn btn-xs" title="Update" onclick="setSeg(${i})"><i class="icons btn-icon" id="segc${i}">&#xe390;</i></button></td>`+
					`</tr>`+
					`</table>`+
					`<div class="h bp" id="seg${i}len"></div>`+
					blend +
					(!isMSeg ? rvXck : '') +
					(isMSeg&&stoY-staY>1&&stoX-staX>1 ? map2D : '') +
					(s.AudioReactive && s.AudioReactive.on ? "" : sndSim) +
					`<label class="check revchkl" id="seg${i}lbtm">`+
						(isMSeg?'Transpose':'Mirror effect') + (isMSeg ?
						'<input type="checkbox" id="seg'+i+'tp" onchange="setTp('+i+')" '+(inst.tp?"checked":"")+'>':
						'<input type="checkbox" id="seg'+i+'mi" onchange="setMi('+i+')" '+(inst.mi?"checked":"")+'>') +
						`<span class="checkmark"></span>`+
					`</label>`+
					`<div class="del">`+
						`<button class="btn btn-xs" id="segr${i}" title="Repeat until end" onclick="rptSeg(${i})"><i class="icons btn-icon">&#xe22d;</i></button>`+
						`<button class="btn btn-xs" id="segd${i}" title="Delete" onclick="delSeg(${i})"><i class="icons btn-icon">&#xe037;</i></button>`+
					`</div>`+
				`</div>`+
				(cfg.comp.segpwr ? '' : segp) +
			`</div>`;
	}

	gId('segcont').innerHTML = cn;
	gId("segcont").classList.remove("hide");
	let noNewSegs = (lowestUnused >= maxSeg);
	resetUtil(noNewSegs);
	if (segCount === 0) return; // no segments to populate
	for (var i = 0; i <= lSeg; i++) {
		if (!gId(`seg${i}`)) continue;
		updateLen(i);
		updateTrail(gId(`seg${i}bri`));
		gId(`segr${i}`).classList.add("hide");
	}
	if (segCount < 2) {
		gId(`segd${lSeg}`).classList.add("hide"); // hide delete if only one segment
		if (parseInt(gId("seg0bri").value)==255 && gId("seg0pwr").classList.contains("act")) gId(`segp0`).classList.add("hide");
		// hide segment controls if there is only one segment in simplified UI
		if (simplifiedUI) gId("segcont").classList.add("hide");
	}
	if (!isM && !noNewSegs && (cfg.comp.seglen?parseInt(gId(`seg${lSeg}s`).value):0)+parseInt(gId(`seg${lSeg}e`).value)<ledCount) gId(`segr${lSeg}`).classList.remove("hide");
	gId('segutil2').style.display = (segCount > 1) ? "block":"none"; // rsbtn parent

	if (Array.isArray(li.maps) && li.maps.length>1) {
		let cont = `Ledmap:&nbsp;<select class="sel-sg" onchange="requestJson({'ledmap':parseInt(this.value)})">`;
		for (const k of li.maps) cont += `<option ${s.ledmap===k.id?"selected":""} value="${k.id}">${k.id==0?'Default':(k.n?esc(k.n):'ledmap'+k.id+'.json')}</option>`;
		cont += "</select></div>";
		gId("ledmap").innerHTML = cont;
		gId("ledmap").classList.remove('hide');
	} else {
		gId("ledmap").classList.add('hide');
	}
	tooltip("#Segments");
}

function populateEffects()
{
	var effects = eJson;
	var html = "";

	effects.shift(); // temporary remove solid
	for (let i = 0; i < effects.length; i++) {
		effects[i] = {
			id: effects[i][0],
			name:effects[i][1]
		};
	}
	effects.sort((a,b) => (a.name).localeCompare(b.name));
	effects.unshift({
		"id": 0,
		"name": "Solid"
	});

	for (let ef of effects) {
		// add slider and color control to setFX (used by requestjson)
		let id = ef.id;
		let nm = ef.name+" ";
		let fd = "";
		if (ef.name.indexOf("RSVD") < 0) {
			if (Array.isArray(fxdata) && fxdata.length>id) {
				if (fxdata[id].length==0) fd = ";;!;1"
				else fd = fxdata[id];
				let eP = (fd == '')?[]:fd.split(";"); // effect parameters
				let p = (eP.length<3 || eP[2]==='')?[]:eP[2].split(","); // palette data
				if (p.length>0 && (p[0] !== "" && !isNumeric(p[0]))) nm += "&#x1F3A8;";	// effects using palette
				let m = (eP.length<4 || eP[3]==='')?'1':eP[3]; // flags
				if (id == 0) m = ''; // solid has no flags
				if (m.length>0) {
					if (m.includes('0')) nm += "&#8226;"; // 0D effects (PWM & On/Off)
					if (m.includes('1')) nm += "&#8942;"; // 1D effects
					if (m.includes('2')) nm += "&#9638;"; // 2D effects
					if (m.includes('v')) nm += "&#9834;"; // volume effects
					if (m.includes('f')) nm += "&#9835;"; // frequency effects
				}
			}
			html += generateListItemHtml('fx',id,nm,'setFX','',fd);
		}
	}

	gId('fxlist').innerHTML=html;
	for(const row of gId('fxlist').querySelectorAll('.lstI'))if(row.querySelector('.lstIname')?.textContent.startsWith('Legacy alias:'))row.classList.add('gdLegacyAlias');
}

function populatePalettes()
{
	lJson.shift(); // temporary remove default
	lJson.sort((a,b) => (a[1]).localeCompare(b[1]));
	lJson.unshift([0,"Default"]);

	var html = "";
	for (let pa of lJson) {
		html += generateListItemHtml(
			'palette',
			pa[0],
			pa[1],
			'setPalette',
			`<div class="lstIprev" style="${genPalPrevCss(pa[0])}"></div>`
		);
	}
	gId('pallist').innerHTML=html;
	// append usermod palettes (fixed ID space: 255 down to 201)
	let li = lastinfo;
	if (!isEmpty(li) && li.umpalcount && li.umpalnames) {
		for (let j = 0; j < li.umpalcount; j++) {
			let div = d.createElement("div");
			gId('pallist').appendChild(div);
			div.outerHTML = generateListItemHtml(
				'palette',
				255-j,
				li.umpalnames[j],
				'setPalette',
				`<div class="lstIprev" style="${genPalPrevCss(255-j)}"></div>`
			);
		}
	}
	// append user custom palettes (fixed ID space: 200 down to FIXED_PALETTE_COUNT+1)
	if (!isEmpty(li) && li.cpalcount) {
		for (let j = 0; j < li.cpalcount; j++) {
			const id = 200 - j;
			const pd = palettesData[id];
			if (pd && pd.length === 16 && pd.every(e => e[1] === 128 && e[2] === 128 && e[3] === 128)) continue; // skip gray gap-placeholder entries
			let div = d.createElement("div");
			gId('pallist').appendChild(div);
			div.outerHTML = generateListItemHtml(
				'palette',
				id,
				'~ Custom '+j+' ~',
				'setPalette',
				`<div class="lstIprev" style="${genPalPrevCss(id)}"></div>`
			);
		}
	}
	updateSelectedPalette(selectedPal); // update selection after adding usermod and custom palettes
}

function redrawPalPrev()
{
	d.querySelectorAll('#pallist .lstI').forEach((pal,i) =>{
		let lP = pal.querySelector('.lstIprev');
		if (lP) {
			lP.style = genPalPrevCss(pal.dataset.id);
		}
	});
}

function genPalPrevCss(id)
{
	if (!palettesData) return;

	var paletteData = palettesData[id];

	if (!paletteData) return 'display: none';

	// We need at least two colors for a gradient
	if (paletteData.length == 1) {
		paletteData[1] = paletteData[0];
		if (Array.isArray(paletteData[1])) {
			paletteData[1][0] = 255;
		}
	}

	var gradient = [];
	paletteData.forEach((e,j) => {
		let r, g, b;
		let index = false;
		if (Array.isArray(e)) {
			index = Math.round(e[0]/255*100);
			r = e[1];
			g = e[2];
			b = e[3];
		} else if (e == 'r') {
			r = Math.random() * 255;
			g = Math.random() * 255;
			b = Math.random() * 255;
		} else {
			let i = e[1] - 1;
			var cd = gId('csl').children;
			r = parseInt(cd[i].dataset.r);
			g = parseInt(cd[i].dataset.g);
			b = parseInt(cd[i].dataset.b);
		}
		if (index === false) {
			index = Math.round(j / paletteData.length * 100);
		}
		gradient.push(`rgb(${r},${g},${b}) ${index}%`);
	});

	return `background: linear-gradient(to right,${gradient.join()});`;
}

function generateListItemHtml(listName, id, name, clickAction, extraHtml = '', effectPar = '')
{
	return `<div class="lstI${id==0?' sticky':''}" data-id="${id}" ${effectPar===''?'':'data-opt="'+effectPar+'" '}onClick="${clickAction}(${id})">`+
		`<label title="(${id})" class="radio schkl" onclick="event.preventDefault()">`+ // (#1984)
			`<input type="radio" value="${id}" name="${listName}">`+
			`<span class="radiomark"></span>`+
			`<div class="lstIcontent">`+
				`<span class="lstIname">${name}</span>`+
			`</div>`+
		`</label>`+
		extraHtml +
	`</div>`;
}

function btype(b)
{
	switch (b) {
		case 2:
		case 32: return "ESP32";
		case 3:
		case 33: return "ESP32-S2";
		case 4:
		case 34: return "ESP32-S3";
		case 5:
		case 35: return "ESP32-C3";
		case 39: return "ESP32-C6";
		case 40: return "ESP32-C61";
		case 41: return "ESP32-C5";
		case 42:
		case 43: return "ESP32-P4";
		case 1:
		case 82: return "ESP8266";
	}
	return "?";
}

// ---------- schedules ----------
// GlowDeck edits WLED's own timer list (cfg.json "timers.ins"), so schedules
// keep running on the controller and match Settings → Time & Macros.
// A schedule applies a preset at a time, at sunrise or sunset (±120 min) or
// every hour, on chosen weekdays and optionally only between two dates.
const SC_SUNRISE = 255, SC_SUNSET = 254, SC_HOURLY = 24, SC_ALLDAYS = 127;
const SC_DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const SC_MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// UTC offsets in minutes (January, July) of WLED's built-in time zones; the
// index is cfg "if.ntp.tz". Zones with the same offsets behave the same.
const SC_TZ = [0,0,0,60,60,120,120,180,-300,-240,-360,-300,-420,-360,-420,-420,-480,-420,480,480,540,540,660,600,780,720,
	540,540,330,330,-360,-360,570,570,630,570,-600,-600,420,420,-540,-480,-360,-360,300,300,-180,-180,480,480];
var sc = {cfg:null, list:[], base:'', ok:false, err:'', loading:null, legacy:false, edit:-1, draft:null};

function scOn() {return gId('Presets').classList.contains('sched');}
function scMax() {return lastinfo.arch === 'esp8266' ? 16 : 64;}
function scReset() {sc = {cfg:null, list:[], base:'', ok:false, err:'', loading:null, legacy:false, edit:-1, draft:null}; gId('scEdit')?.close(); gId('scLoc')?.close(); scRender();}
function scLegacy() {return (lastinfo.vid||0) < 2605010;} // WLED before 16.0 keeps 8 fixed time slots plus one sunrise and one sunset slot
function scTzGuess() {
	const y = new Date().getFullYear(), jan = -new Date(y,0,1).getTimezoneOffset(), jul = -new Date(y,6,1).getTimezoneOffset();
	const same = [];
	for (let i = 0; i < SC_TZ.length; i += 2) if (SC_TZ[i] === jan && SC_TZ[i+1] === jul) same.push(i/2);
	return {tz: same.length ? same[0] : -1, same};
}

// cfg entry <-> editable schedule
function scFromCfg(ins) {
	let sunrise = false;
	return (ins||[]).map(t => {
		let h = t.hour|0;
		if (h === SC_SUNRISE && sc.legacy) {h = sunrise ? SC_SUNSET : SC_SUNRISE; sunrise = true;} // older WLED: first 255 is sunrise, second sunset
		const s = t.start||{}, e = t.end||{};
		return {en: !!t.en, h, m: t.min|0, p: t.macro|0, dow: (t.dow ?? SC_ALLDAYS) & SC_ALLDAYS,
			ms: s.mon||1, ds: s.day||1, me: e.mon||12, de: e.day||31};
	});
}
function scToCfg(t) {
	return {en: t.en ? 1 : 0, hour: t.h, min: t.m, macro: t.p, dow: t.dow,
		start: {mon: t.ms, day: t.ds}, end: {mon: t.me, day: t.de}};
}
function scKind(t) {return t.h === SC_SUNRISE ? 'sunrise' : t.h === SC_SUNSET ? 'sunset' : t.h === SC_HOURLY ? 'hourly' : 'time';}
function scAllYear(t) {return t.ms===1 && t.ds===1 && t.me===12 && t.de===31;}

// ---------- device time and the sun ----------
// Minutes the controller's clock is ahead of UTC, from the "time" in /json/info.
function scClock() {
	const m = /^(\d+)-(\d+)-(\d+), (\d+):(\d+):(\d+)(?: ([AP]M))?/.exec(lastinfo.time||'');
	if (!m || +m[1] < 2021) return null;
	let h = +m[4];
	if (m[7]) h = h % 12 + (m[7] === 'PM' ? 12 : 0);
	const dev = Date.UTC(+m[1], m[2]-1, +m[3], h, +m[5], +m[6]);
	const at = lastUpdate ? +lastUpdate : Date.now();
	const off = Math.round((dev - at) / 900000) * 15;
	return {off, now: () => new Date(Date.now() + off*60000)}; // read with getUTC*() as the controller's local time
}
// Port of WLED's getSunriseUTC() so the times shown match the controller. Returns minutes after UTC midnight, or null.
function scSunUTC(y, mo, d, lat, lon, set) {
	const R = Math.PI/180;
	const N = Math.trunc(275*mo/9) - Math.trunc((mo+9)/12) * (1 + Math.floor((y - 4*Math.floor(y/4) + 2) / 3)) + d - 30;
	const lng = lon/15, t = N + ((set ? 18 : 6) - lng)/24, M = 0.9856*t - 3.289;
	const L = (M + 1.916*Math.sin(R*M) + 0.02*Math.sin(2*R*M) + 282.634) % 360;
	let RA = (Math.atan(0.91764*Math.tan(R*L))/R) % 360;
	RA = (RA + Math.floor(L/90)*90 - Math.floor(RA/90)*90) / 15;
	const sinDec = 0.39782*Math.sin(R*L), cosDec = Math.cos(Math.asin(sinDec));
	const cosH = (Math.sin(R*-0.83) - sinDec*Math.sin(R*lat)) / (cosDec*Math.cos(R*lat));
	if ((cosH > 1 && !set) || (cosH < -1 && set) || isNaN(cosH)) return null;
	const H = (set ? Math.acos(cosH)/R : 360 - Math.acos(cosH)/R) / 15;
	let m = Math.trunc(((H + RA - 0.06571*t - 6.622 - lng) % 24) * 60);
	return m < 0 ? m + 1440 : m;
}
function scNtp() {return (sc.cfg && sc.cfg.if && sc.cfg.if.ntp) || {};}
function scHasLoc() {const n = scNtp(); return Math.abs(n.lt||0) >= .1 || Math.abs(n.ln||0) >= .1;}
// Local sunrise or sunset in minutes after midnight on a device-local date, or null.
function scSun(date, set, off) {
	if (!scHasLoc()) return null;
	const n = scNtp(), u = scSunUTC(date.getUTCFullYear(), date.getUTCMonth()+1, date.getUTCDate(), n.lt, n.ln, set);
	return u === null ? null : ((u + off) % 1440 + 1440) % 1440;
}
function scInRange(t, mo, d) { // WLED's isTodayInDateRange()
	let {ms, ds, me, de} = t;
	if (!ms || !ds) return true;
	if (!me) me = ms;
	if (!de) de = 31;
	if (ms < me) return (mo > ms && mo < me) || (mo === ms && d >= ds) || (mo === me && d <= de);
	if (me < ms) return mo > ms || mo < me || (mo === ms && d >= ds) || (mo === me && d <= de);
	if (de < ds) return mo !== ms || d <= de || d >= ds;
	return mo === ms && d >= ds && d <= de;
}
// Next run of an enabled schedule within the coming 8 days: {day offset, minute}.
function scNext(t, clk) {
	if (!t.en || !t.p || !clk) return null;
	const now = clk.now(), nowM = now.getUTCHours()*60 + now.getUTCMinutes();
	for (let k = 0; k < 8; k++) {
		const day = new Date(now.getTime() + k*86400000);
		const wd = (day.getUTCDay() + 6) % 7; // Monday first
		if (!(t.dow >> wd & 1) || !scInRange(t, day.getUTCMonth()+1, day.getUTCDate())) continue;
		let at;
		if (t.h === SC_HOURLY) {
			at = k ? t.m : (nowM % 60 < t.m ? nowM - nowM % 60 + t.m : nowM - nowM % 60 + 60 + t.m);
			if (at >= 1440) continue;
		} else if (t.h >= SC_SUNSET) {
			const s = scSun(day, t.h === SC_SUNSET, clk.off);
			if (s === null) return null;
			at = ((s + t.m) % 1440 + 1440) % 1440;
		} else at = t.h*60 + t.m;
		if (k || at > nowM) return {k, at, day};
	}
	return null;
}

// ---------- wording ----------
function scFmt(min) {
	const h = Math.floor(min/60) % 24, m = String(min%60).padStart(2,'0');
	if (!scNtp().ampm) return String(h).padStart(2,'0') + ':' + m;
	return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
}
function scWhen(t) {
	if (t.h === SC_HOURLY) return `Every hour at :${String(t.m).padStart(2,'0')}`;
	if (t.h >= SC_SUNSET) {
		const w = t.h === SC_SUNSET ? 'sunset' : 'sunrise', a = Math.abs(t.m);
		return t.m ? `${a} min ${t.m < 0 ? 'before' : 'after'} ${w}` : w[0].toUpperCase() + w.slice(1);
	}
	return scFmt(t.h*60 + t.m);
}
function scDays(dow) {
	if (dow === SC_ALLDAYS) return 'Every day';
	if (dow === 31) return 'Weekdays';
	if (dow === 96) return 'Weekends';
	if (!dow) return 'No days';
	return SC_DAYS.filter((_, i) => dow >> i & 1).join(', ');
}
function scSeason(t) {return scAllYear(t) ? '' : `${SC_MON[t.ms-1]} ${t.ds} – ${SC_MON[t.me-1]} ${t.de}`;}
function scWhat(p) {
	if (!p) return 'No preset';
	if (pJson && isObj(pJson[p])) return pName(p);
	return `Preset ${p}`;
}
function scMissing(p) {return Object.keys(pJson||{}).length > 1 && !isObj(pJson[p]);}
function scNextText(n) {
	if (!n) return '';
	const day = n.k === 0 ? 'today' : n.k === 1 ? 'tomorrow' : SC_DAYS[(n.day.getUTCDay()+6)%7];
	return `${day} ${scFmt(n.at)}`;
}
function scSentence(t, what) {
	what = what || (t.p ? (scOffId() === t.p ? 'Turns the lights off' : `Turns on ${scWhat(t.p)}`) : 'Choose what happens');
	let when = scWhen(t);
	if (t.h < SC_HOURLY) when = 'at ' + when;
	else if (t.h >= SC_SUNSET && !t.m) when = 'at ' + when.toLowerCase();
	const s = scSeason(t);
	const days = scDays(t.dow), each = ['Every day','Weekdays','Weekends'].includes(days) ? days.toLowerCase() : 'on ' + days;
	return `${what} ${when}, ${each}${s ? ', ' + s : ''}.`;
}

// ---------- loading and saving ----------
async function scFetch() {
	const r = await fetch(getURL('/json/cfg'));
	if (!r.ok) throw new Error('HTTP ' + r.status);
	return r.json();
}
function scLoad(quiet) {
	if (sc.loading) return sc.loading;
	const gen = gdGen;
	sc.legacy = scLegacy();
	sc.loading = scFetch().then(c => {
		if (gen !== gdGen) return;
		sc.cfg = c; sc.err = '';
		const ins = (c.timers && c.timers.ins) || [];
		sc.base = JSON.stringify(ins);
		sc.list = scFromCfg(ins);
		sc.ok = true;
	}).catch(e => {
		if (gen !== gdGen) return;
		sc.err = 'Could not read schedules from the controller';
		if (!quiet) showToast(sc.err, true);
	}).finally(() => {
		if (gen === gdGen) {sc.loading = null; scRender();}
	});
	return sc.loading;
}
// Settings writes may need the settings PIN; ask once and repeat the request.
async function scPost(body) {
	const send = b => fetch(getURL('/json/cfg'), {method:'post', headers:{'Content-Type':'application/json'}, body:JSON.stringify(b)});
	let r = await send(body);
	if (r.status === 401) {
		const pin = prompt(`Enter the settings PIN for ${lastinfo.name || 'this controller'}`);
		if (!pin) throw new Error('A settings PIN is needed to change schedules');
		r = await send({...body, pin});
		if (r.status === 401) throw new Error('Wrong PIN');
	}
	if (r.status === 403) throw new Error('The controller refused the change from this page');
	if (!r.ok) throw new Error('HTTP ' + r.status);
}
// Replace the controller's whole timer list, unless it changed elsewhere since it was read.
async function scSave(list) {
	if (sc.legacy) throw new Error('Change schedules for this controller in its Time & Macros settings');
	if (list.length > scMax()) throw new Error(`This controller holds up to ${scMax()} schedules`);
	const gen = gdGen;
	const cur = await scFetch();
	if (gen !== gdGen) throw new Error('Controller changed');
	if (JSON.stringify((cur.timers && cur.timers.ins) || []) !== sc.base) {
		await scLoad(true);
		throw new Error('Schedules changed on the controller. The latest are shown, please try again');
	}
	const ins = list.map(scToCfg);
	await scPost({timers: {ins}});
	await scLoad(true);
	if (JSON.stringify(sc.list.map(scToCfg)) !== JSON.stringify(ins)) throw new Error('The controller did not store the schedules');
}

// A preset that only turns the lights off, created on first use.
function scOffId() {
	for (const [k, v] of Object.entries(pJson||{})) {
		if (!isObj(v) || v.on !== false) continue;
		if (Object.keys(v).every(x => ['on','n','ql'].includes(x))) return +k;
	}
	return 0;
}
function scFreeId() {
	for (let i = 250; i > 0; i--) if (!pJson || !pJson[i]) return i;
	return 0;
}
async function scMakeOff() {
	let id = scOffId();
	if (id) return id;
	id = scFreeId();
	if (!id) throw new Error('No free preset slot for the Off preset');
	const wasOn = isOn, n = 'Off (schedule)';
	// WLED applies the saved command while storing it, so turn the lights back on if they were on.
	const r = await fetch(getURL('/json/state'), {method:'post', headers:{'Content-Type':'application/json'}, body:JSON.stringify({psave:id, n, o:true, on:false})});
	if (!r.ok) throw new Error('Could not save the Off preset');
	if (wasOn) await requestJson({on:true});
	pJson[id] = {n, on:false};
	populatePresets();
	return id;
}
async function scMakePreset(name) {
	await gdSaveLiveForPreset();
	const id = (() => {for (let i = 1; i <= 250; i++) if (!pJson || !pJson[i]) return i; return 0;})();
	if (!id) throw new Error('No free preset slot');
	await requestJson({psave:id, n:name, ib:true, sb:true});
	pJson[id] = {n:name};
	populatePresets();
	return id;
}

// ---------- status and fixes ----------
function scIssues() {
	const out = [], n = scNtp(), clk = scClock(), g = scTzGuess();
	if (!sc.cfg) return out;
	if (!n.en) out.push(['ntp', 'Automatic time is off, so schedules can run at the wrong time.', 'Turn on']);
	else if (!clk) out.push(['', 'The controller has no time yet. Check its internet connection.']);
	if (g.tz >= 0 && !g.same.includes(n.tz)) out.push(['tz', 'The controller’s time zone differs from this device.', 'Use this time zone']);
	if (!scHasLoc() && sc.list.some(t => t.h >= SC_SUNSET)) out.push(['loc', 'Sunrise and sunset schedules need the controller’s location.', 'Set location']);
	return out;
}
function scStatus() {
	const clk = scClock();
	let line = clk ? `Controller time ${scFmt(clk.now().getUTCHours()*60 + clk.now().getUTCMinutes())}` : 'Controller time not set';
	if (clk && scHasLoc()) {
		const d = clk.now(), r = scSun(d, false, clk.off), s = scSun(d, true, clk.off);
		if (r !== null) line += ` · Sunrise ${scFmt(r)}`;
		if (s !== null) line += ` · Sunset ${scFmt(s)}`;
	}
	if (scHasLoc() || sc.cfg) line += ` · <button type="button" class="scLink" data-e="loc">${scHasLoc() ? 'Location' : 'Set location'}</button>`;
	return line;
}
async function scFix(k) {
	const g = scTzGuess();
	try {
		if (k === 'loc') return scLocOpen();
		const ntp = {en:true};
		if (g.tz >= 0 && (k === 'tz' || !sc.cfg.if.ntp.en)) ntp.tz = g.tz;
		await scPost({if:{ntp}});
		showToast(k === 'tz' ? 'Time zone updated' : 'Automatic time is on');
		await scLoad(true);
		setTimeout(() => requestJson(), 3000); // the clock updates once WLED reaches a time server
	} catch(e) {showToast(esc(e.message), true);}
}
function scLocOpen() {
	const s = gsSheet('scLoc', 'Controller location', 'Cancel'), n = scNtp(), v = k => scHasLoc() ? n[k] : '';
	s.querySelector('.gsBody').innerHTML =
		`<p class="gsHint">Used for sunrise and sunset. South and west are negative.</p>`+
		`<div class="gsRow"><label class="gsF">Latitude<input id="scLat" type="number" step="0.01" inputmode="decimal" placeholder="40.76" value="${v('lt')}"></label>`+
		`<label class="gsF">Longitude<input id="scLon" type="number" step="0.01" inputmode="decimal" placeholder="-111.89" value="${v('ln')}"></label></div>`+
		`<p class="gsHint">WLED uses a new location after its next time sync, or right away after a restart.</p>`+
		`<div class="gsRow gsEnd"><button class="btn" data-s="1">Save and restart</button><button class="btn gsPri" data-s="0">Save</button></div>`;
	s.onclick = async e => {
		const b = e.target.closest('[data-s]');
		if (!b) return;
		const lt = +gId('scLat').value, ln = +gId('scLon').value;
		if (!(Math.abs(lt) <= 90 && Math.abs(ln) <= 180) || Math.abs(lt) + Math.abs(ln) < .1) return showToast('Enter a latitude and longitude', true);
		b.disabled = true;
		try {
			await scPost({if:{ntp:{lt:+lt.toFixed(4), ln:+ln.toFixed(4)}}});
			s.close();
			if (+b.dataset.s) await requestJson({rb:true});
			showToast(+b.dataset.s ? 'Location saved. Restarting' : 'Location saved');
			await scLoad(true);
		} catch(err) {showToast(esc(err.message), true);}
		b.disabled = false;
	};
	s.showModal();
}

// ---------- list ----------
function scRender() {
	const pane = gId('scPane');
	if (!pane) return;
	const badge = gId('scNextB'), clk = scClock();
	const nexts = sc.list.map(t => scNext(t, clk));
	let first = -1;
	nexts.forEach((n, i) => {if (n && (first < 0 || n.k*1440 + n.at < nexts[first].k*1440 + nexts[first].at)) first = i;});
	if (badge) badge.textContent = first >= 0 ? scFmt(nexts[first].at) : '';
	if (!scOn()) return;
	if (!sc.ok) {
		pane.innerHTML = sc.err ? `<p class="scEmpty">${esc(sc.err)}. <button type="button" class="scLink" data-e="retry">Try again</button></p>` : `<p class="scEmpty">Loading schedules…</p>`;
		return;
	}
	const issues = sc.legacy ? [] : scIssues(), max = scMax();
	let h = `<div class="scStat"><p>${scStatus()}</p>${issues.map(([k, t, b]) => `<div class="scWarn"><span>${esc(t)}</span>${b ? `<button type="button" class="btn btn-s" data-fix="${k}">${esc(b)}</button>` : ''}</div>`).join('')}</div>`;
	if (sc.legacy) h += `<div class="scWarn"><span>Change schedules for WLED ${esc(lastinfo.ver||'')} in its settings.</span><button class="btn btn-s" data-e="legacy">Settings</button></div>`;
	h += sc.list.map((t, i) => {
		const n = nexts[i], dup = t.en && sc.list.some((u, j) => j !== i && u.en && u.h === t.h && u.m === t.m && (u.dow & t.dow));
		let note = !t.en ? 'Off' : scMissing(t.p) ? 'Preset is missing' : t.h >= SC_SUNSET && !scHasLoc() ? 'Needs the location' : dup ? 'Same time as another schedule' : n ? 'Next ' + scNextText(n) : '';
		const warn = t.en && (scMissing(t.p) || (t.h >= SC_SUNSET && !scHasLoc()) || dup);
		const season = scSeason(t);
		return `<div class="scC${t.en ? '' : ' off'}"><button type="button" class="scMain" data-e="edit" data-i="${i}"${sc.legacy ? ' disabled' : ''}>`+
			`<b>${esc(scWhen(t))}</b><span>${esc(scDays(t.dow))}${season ? ' · ' + esc(season) : ''} → ${scWhat(t.p)}</span>${note ? `<em${warn ? ' class="w"' : ''}>${esc(note)}</em>` : ''}</button>`+
			(sc.legacy ? '' : `<label class="scSw" title="${t.en ? 'On' : 'Off'}"><input type="checkbox" data-e="tgl" data-i="${i}"${t.en ? ' checked' : ''} aria-label="${esc(scWhen(t))} on"><span></span></label>`)+
			`</div>`;
	}).join('');
	if (!sc.list.length) h += `<p class="scEmpty">No schedules yet. Start from one of these:</p>`;
	if (!sc.legacy && sc.list.length < 3) h += `<div class="scTpl">${[
		['sunset','On at sunset','Every day'],
		['bed','Off at bedtime','11:00 PM every day'],
		['wake','Weekday wake-up','6:30 AM, Mon–Fri'],
		['holiday','Holiday season','Sunset, Dec 1 – Jan 6']
	].map(([k, a, b]) => `<button type="button" class="scT" data-tpl="${k}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>`;
	if (!sc.legacy) h += `<div class="scBar"><span>${sc.list.length} of ${max}</span><button type="button" class="btn gsPri" data-e="add"${sc.list.length >= max ? ' disabled' : ''}>Add schedule</button></div>`;
	pane.innerHTML = h;
}
function scMode(m) {
	const s = m === 's';
	gId('Presets').classList.toggle('sched', s);
	gId('psMode').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.m === 's') === s));
	if (s && !sc.ok && !sc.loading && lastinfo.ver && !gdBusy) scLoad(); // otherwise scAfterLoad() reads them
	scRender();
}
function scOpen() {openTab(3); scMode('s');}
async function scToggle(i, on) {
	const list = sc.list.map(t => ({...t}));
	list[i].en = on;
	try {await scSave(list); showToast(on ? 'Schedule on' : 'Schedule off');}
	catch(e) {showToast(esc(e.message), true); scRender();}
}

// ---------- editor ----------
function scDefaultPreset() {
	if (currentPreset > 0 && pJson[currentPreset]) return currentPreset;
	const k = Object.keys(pJson||{}).map(Number).filter(i => i > 0 && isObj(pJson[i]) && i !== scOffId());
	return k.length ? k[0] : 'new';
}
function scTemplate(k) {
	const t = {en:true, h:SC_SUNSET, m:0, p:scDefaultPreset(), dow:SC_ALLDAYS, ms:1, ds:1, me:12, de:31};
	if (k === 'bed') Object.assign(t, {h:23, m:0, p:'off'});
	if (k === 'wake') Object.assign(t, {h:6, m:30, dow:31});
	if (k === 'holiday') Object.assign(t, {ms:12, ds:1, me:1, de:6});
	return t;
}
function scEdit(i, t) {
	sc.edit = i;
	sc.draft = {...(t || sc.list[i])};
	if (sc.draft.p && sc.draft.p === scOffId()) sc.draft.p = 'off';
	const s = gsSheet('scEdit', i < 0 ? 'New schedule' : 'Edit schedule', 'Cancel');
	const pres = Object.keys(pJson||{}).map(Number).filter(n => n > 0 && isObj(pJson[n]) && n !== scOffId())
		.sort((a, b) => String(pJson[a].n||a).localeCompare(String(pJson[b].n||b), undefined, {numeric:true}));
	const d = sc.draft;
	const opt = (v, l) => `<option value="${v}"${String(d.p) === String(v) ? ' selected' : ''}>${l}</option>`;
	if (typeof d.p === 'number' && d.p && !pres.includes(d.p)) pres.unshift(d.p);
	s.querySelector('.gsBody').innerHTML =
		`<div class="gsLbl">What happens</div>`+
		`<label class="gsF"><select id="scP" aria-label="What happens">${pres.map(n => opt(n, 'Turn on ' + scWhat(n))).join('')}${opt('off', 'Turn the lights off')}${opt('new', 'Save the current look as a new preset…')}</select></label>`+
		`<label class="gsF" id="scNw">New preset name<input id="scN" type="text" maxlength="32" placeholder="e.g. Evening glow" autocomplete="off"></label>`+
		`<div class="gsLbl">When</div>`+
		`<div class="scKinds">${[['time','Time'],['sunrise','Sunrise'],['sunset','Sunset'],['hourly','Every hour']].map(([k, l]) => `<button type="button" class="btn" data-k="${k}">${l}</button>`).join('')}</div>`+
		`<label class="gsF" id="scTw">Time<input id="scT" type="time" required></label>`+
		`<div id="scOw"><div class="gsLbl"><span id="scOl"></span></div><input id="scO" type="range" class="noslide gsR" min="-120" max="120" step="5" aria-label="Minutes before or after"></div>`+
		`<label class="gsF" id="scHw">At minute<input id="scH" type="number" min="0" max="59" inputmode="numeric"></label>`+
		`<div class="gsLbl">Repeat</div>`+
		`<div class="scQuick">${[[SC_ALLDAYS,'Every day'],[31,'Weekdays'],[96,'Weekends']].map(([v, l]) => `<button type="button" class="btn btn-s" data-q="${v}">${l}</button>`).join('')}</div>`+
		`<div class="scDays">${SC_DAYS.map((x, j) => `<button type="button" data-d="${j}" aria-label="${x}">${x[0]}</button>`).join('')}</div>`+
		`<details id="scRange"${scAllYear(d) ? '' : ' open'}><summary>Only between dates</summary>`+
		`<label class="check gsTg">Limit to a date range<input type="checkbox" id="scRe"${scAllYear(d) ? '' : ' checked'}><span class="checkmark"></span></label>`+
		`<div class="gsRow"><label class="gsF">From<select id="scMs">${SC_MON.map((x, j) => `<option value="${j+1}">${x}</option>`).join('')}</select></label><label class="gsF">Day<input id="scDs" type="number" min="1" max="31" inputmode="numeric"></label></div>`+
		`<div class="gsRow"><label class="gsF">To<select id="scMe">${SC_MON.map((x, j) => `<option value="${j+1}">${x}</option>`).join('')}</select></label><label class="gsF">Day<input id="scDe" type="number" min="1" max="31" inputmode="numeric"></label></div></details>`+
		`<label class="check gsTg">Schedule on<input type="checkbox" id="scEn"><span class="checkmark"></span></label>`+
		`<p class="scSum" id="scSum" aria-live="polite"></p>`+
		`<div class="gsRow gsEnd">${i >= 0 ? '<button type="button" class="btn danger" data-e="del">Delete</button>' : ''}<button type="button" class="btn gsPri" data-e="save">Save</button></div>`;
	if (!s.dataset.w) {
		s.dataset.w = 1;
		s.addEventListener('click', scEditClick);
		s.addEventListener('input', scEditRead);
		s.addEventListener('change', scEditRead);
	}
	const range = scAllYear(d) ? {ms:12, ds:1, me:1, de:6} : d;
	gId('scMs').value = range.ms; gId('scDs').value = range.ds; gId('scMe').value = range.me; gId('scDe').value = range.de;
	gId('scEn').checked = d.en;
	scEditFill();
	s.showModal();
}
function scSetKind(k) {
	const d = sc.draft, was = scKind(d);
	if (k === was) return;
	if (k === 'time') {d.h = 19; d.m = 0;}
	else if (k === 'hourly') {d.h = SC_HOURLY; d.m = 0;}
	else {d.h = k === 'sunrise' ? SC_SUNRISE : SC_SUNSET; if (was === 'time' || was === 'hourly') d.m = 0;}
}
function scEditFill() {
	const d = sc.draft, k = scKind(d);
	gId('scNw').hidden = d.p !== 'new';
	gId('scEdit').querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
	gId('scTw').hidden = k !== 'time';
	gId('scOw').hidden = k !== 'sunrise' && k !== 'sunset';
	gId('scHw').hidden = k !== 'hourly';
	if (k === 'time') gId('scT').value = String(d.h).padStart(2,'0') + ':' + String(d.m).padStart(2,'0');
	if (k === 'hourly') gId('scH').value = d.m;
	if (k === 'sunrise' || k === 'sunset') {
		gId('scO').value = d.m; gsFill(gId('scO'));
		gId('scOl').textContent = d.m ? `${Math.abs(d.m)} minutes ${d.m < 0 ? 'before' : 'after'} ${k}` : `At ${k}`;
	}
	gId('scEdit').querySelectorAll('[data-d]').forEach(b => b.setAttribute('aria-pressed', !!(d.dow >> +b.dataset.d & 1)));
	gId('scEdit').querySelectorAll('[data-q]').forEach(b => b.setAttribute('aria-pressed', d.dow === +b.dataset.q));
	scEditSum();
}
function scEditSum() {
	const d = sc.draft, t = {...d, p: typeof d.p === 'number' ? d.p : 1};
	let s = scSentence(t, d.p === 'off' ? 'Turns the lights off' : d.p === 'new' ? `Turns on ${esc(gId('scN').value.trim() || 'the new preset')}` : '');
	if (!d.dow) s = 'Choose at least one day.';
	const n = d.dow && d.en ? scNext(t, scClock()) : null;
	if (n) s += ` Next: ${scNextText(n)}.`;
	if (d.h >= SC_SUNSET && !scHasLoc()) s += ' Set the controller’s location so this can run.';
	gId('scSum').innerHTML = s;
}
function scEditRead(e) {
	const d = sc.draft, id = e.target.id;
	if (id === 'scP') d.p = /^\d+$/.test(e.target.value) ? +e.target.value : e.target.value;
	if (id === 'scT' && e.target.value) {const [h, m] = e.target.value.split(':').map(Number); d.h = h; d.m = m;}
	if (id === 'scO') d.m = +e.target.value;
	if (id === 'scH') d.m = Math.max(0, Math.min(59, parseInt(e.target.value)||0));
	if (id === 'scEn') d.en = e.target.checked;
	if (['scRe','scMs','scDs','scMe','scDe'].includes(id)) {
		const on = gId('scRe').checked, n = (x, hi) => Math.max(1, Math.min(hi, parseInt(gId(x).value)||1));
		if (id !== 'scRe' && !on) gId('scRe').checked = true;
		Object.assign(d, gId('scRe').checked ? {ms:+gId('scMs').value, ds:n('scDs',31), me:+gId('scMe').value, de:n('scDe',31)} : {ms:1, ds:1, me:12, de:31});
	}
	// keep typed values untouched while typing; redraw the rest
	if (id === 'scN' || (e.type === 'input' && (id === 'scT' || id === 'scH' || id === 'scDs' || id === 'scDe'))) return scEditSum();
	scEditFill();
}
async function scEditClick(e) {
	const d = sc.draft, b = e.target.closest('button');
	if (!b) return;
	if (b.dataset.k) {scSetKind(b.dataset.k); return scEditFill();}
	if (b.dataset.d) {d.dow ^= 1 << +b.dataset.d; return scEditFill();}
	if (b.dataset.q) {d.dow = +b.dataset.q; return scEditFill();}
	if (b.dataset.e === 'del') {
		if (!confirm('Delete this schedule?')) return;
		b.disabled = true;
		try {await scSave(sc.list.filter((_, j) => j !== sc.edit)); gId('scEdit').close(); showToast('Schedule deleted');}
		catch(err) {showToast(esc(err.message), true);}
		b.disabled = false;
		return;
	}
	if (b.dataset.e !== 'save') return;
	if (!d.dow) return showToast('Choose at least one day', true);
	if (d.p === 'new' && !gId('scN').value.trim()) return showToast('Name the new preset', true);
	b.disabled = true;
	try {
		const t = {...d};
		if (t.p === 'off') t.p = await scMakeOff();
		else if (t.p === 'new') t.p = await scMakePreset(gId('scN').value.trim());
		if (!t.p) throw new Error('Choose what happens');
		const list = sc.list.map(x => ({...x}));
		if (sc.edit < 0) list.push(t); else list[sc.edit] = t;
		await scSave(list);
		gId('scEdit').close();
		showToast(sc.edit < 0 ? 'Schedule added' : 'Schedule saved');
	} catch(err) {showToast(esc(err.message), true);}
	b.disabled = false;
}

// Read schedules once the controller has loaded: for the open pane, and for the
// "next" time on the Schedules switch. ESP8266 boards skip the background read to save memory.
function scAfterLoad() {
	if (scOn() || lastinfo.arch !== 'esp8266') setTimeout(() => {if (!sc.ok && !sc.loading) scLoad(!scOn());}, scOn() ? 0 : 1500);
}
function scInit() {
	gId('psMode').addEventListener('click', e => {const b = e.target.closest('[data-m]'); if (b) scMode(b.dataset.m);});
	gId('scPane').addEventListener('click', e => {
		const b = e.target.closest('[data-e],[data-fix],[data-tpl]');
		if (!b || b.tagName === 'INPUT') return;
		if (b.dataset.fix) return scFix(b.dataset.fix);
		if (b.dataset.tpl) return scEdit(-1, scTemplate(b.dataset.tpl));
		switch (b.dataset.e) {
			case 'edit': return scEdit(+b.dataset.i);
			case 'add': return scEdit(-1, scTemplate('sunset'));
			case 'loc': return scLocOpen();
			case 'retry': return scLoad();
			case 'legacy': return window.open(getURL('/settings/time'), '_self');
		}
	});
	gId('scPane').addEventListener('change', e => {if (e.target.dataset.e === 'tgl') scToggle(+e.target.dataset.i, e.target.checked);});
}

// ---------- controller picker ----------
// Home is the controller that served this page. Choosing another controller
// points getURL() at it, so every tab keeps the same interface with that
// controller's data. The choice lasts for this browser tab only.
var gdHome = null, gdHomeName = '', gdHomeIp = '', gdHomeNdc = 0;
var gdRemote = '';   // host[:port] being controlled, '' for Home
var gdGen = 0;       // bumped on every switch so late replies are ignored
var gdBusy = false, gdNext = null; // gdNext: a choice made while a controller was still loading
const gdHostRe = /^(?=.{1,253}(:|$))[a-z\d]([a-z\d-]{0,61}[a-z\d])?(\.[a-z\d]([a-z\d-]{0,61}[a-z\d])?)*(:\d{1,5})?$/i;

function gdK(key) {return gdRemote ? key + '@' + gdRemote : key;}
function gdHomeURL(path) {return (gdHome && gdHome.loc ? gdHome.locproto + '//' + gdHome.locip : '') + path;}
function gdHost(v) {
	v = String(v||'').trim().replace(/^https?:\/\//i,'').replace(/\/+$/,'');
	return gdHostRe.test(v) ? v.toLowerCase() : '';
}
function gdManual() {try {return JSON.parse(localStorage.getItem('gdCtrls')||'[]').filter(gdHost)} catch(e) {return []}}
function gdSetManual(a) {try {localStorage.setItem('gdCtrls', JSON.stringify(a))} catch(e) {showToast('Storage unavailable', true)}}
// Remote controllers serve plain HTTP, which a secure page may not call.
function gdCanSwitch() {return location.protocol !== 'https:';}
function gdVerOK(v) {
	let [a,b] = String(v||'').split('.').map(n=>parseInt(n));
	return a > 0 || b >= 14;
}

// Read /json/info, giving up after a short wait so a dead entry never stalls the list.
async function gdProbe(host, ms=2500) {
	const ac = new AbortController(), t = setTimeout(()=>ac.abort(), ms);
	try {
		const r = await fetch(host ? `http://${host}/json/info` : gdHomeURL('/json/info'), {signal: ac.signal});
		if (!r.ok) throw new Error('HTTP ' + r.status);
		const i = await r.json();
		if (!i || !i.leds || !i.ver) throw new Error('Not a WLED controller');
		return i;
	} catch(e) {
		throw new Error(e.name === 'AbortError' ? 'No answer' : e.message);
	} finally {clearTimeout(t);}
}

function gdUse(host) {
	gdRemote = host;
	if (host) {loc = true; locproto = 'http:'; locip = host;}
	else ({loc, locip, locproto} = gdHome);
	try {host ? sessionStorage.setItem('gdCtrl', host) : sessionStorage.removeItem('gdCtrl');} catch(e) {}
	d.body.classList.toggle('gdRemote', !!host);
	gId('gdBack').hidden = !host;
	gId('gdHostL').textContent = host;
}

async function gdBoot() {
	gdBusy = true;
	let host = '';
	try {host = gdHost(sessionStorage.getItem('gdCtrl'));} catch(e) {}
	if (host && gdCanSwitch()) {
		try {await gdProbe(host); gdUse(host);}
		catch(e) {gdUse(''); showToast(`${esc(host)} is not reachable. Showing Home.`, true);}
	} else gdUse('');
	try {await loadDevice();}
	catch(e) {showToast("Init failed: " + e, true);}
	scAfterLoad();
	gdDone();
}

// Forget everything that belongs to the controller we are leaving.
function gdReset() {
	gdGen++;
	gdSceneReset();
	if (ws) {ws.onclose = ws.onmessage = ws.onerror = null; ws.close(); ws = null;}
	wsRpt = 0;
	clearTimeout(jsonTimeout); jsonTimeout = null;
	reqsLegal = false;
	if (isLv) toggleLiveview();
	if (isInfo) toggleInfo();
	gId('gdAdjust')?.close();
	gId('skinCss')?.remove();
	lastinfo = {}; pJson = {}; eJson = {}; lJson = {}; fxdata = []; palettesData = undefined;
	pmt = 1; pmtLS = 0; currentPreset = -1; pQL = []; gdKey = undefined;
	Object.assign(gs, {live:[],draft:[],base:'[]',hist:[],fut:[],sel:'',bulk:false,pick:new Set(),nk:0,clip:null,applied:false,raw:-1,edit:'',drag:null,hold:0});
	gsIns = null;
	scReset();
	gId('namelabel').textContent = '…';
	gId('leds').textContent = '';
	delete gId('connind').dataset.s;
	gdConn('y');
}

async function gdSwitch(host, row) {
	host = host ? gdHost(host) : '';
	if (gdBusy) {gdNext = host; return;}
	if (host === gdRemote) {if (isNodes) toggleNodes(); return;}
	if (host && !gdCanSwitch()) return showToast('Open GlowDeck at its http:// address to switch controllers', true);
	if (gsDirty() && !confirm('Discard the segment changes you have not applied?')) return;
	gdBusy = true;
	if (row) row.classList.add('busy');
	try {await gdProbe(host);}
	catch(e) {
		if (row) row.classList.remove('busy');
		gdDone();
		return showToast(`Could not reach ${esc(host || gdHomeName || 'Home')}: ${esc(e.message)}`, true);
	}
	await gsStop(); // remove Identify overlays from the controller we are leaving
	gdReset();
	gdUse(host);
	if (isNodes) toggleNodes();
	try {await loadDevice();}
	catch(e) {showToast("Could not load the controller: " + e, true);}
	scAfterLoad();
	if (gId('gdPanel').firstChild) gdSports();
	gdDone();
}
// ---------- Sports tab ----------
// Sports opens on the controller you chose when it runs GlowDeck. A plain WLED
// light has no Sports page, so the tab shows Home's and says how the two relate.
async function gdSports() {
	const panel = gId('gdPanel'), host = gdRemote, gen = ++gdSports.n;
	const home = gdHomeName || 'Home';
	panel.dataset.host = host;
	_C.inert = true;
	if (!host) {gdSportsBar(''); return gdSportsShow(gdHomeURL('/sports?theme='+cfg.theme.base));}
	gdSportsBar(`Checking ${esc(host)}…`, '', 'wait');
	let r = null, h = null;
	try {[r, h] = await Promise.all([gdProbe(host), gdProbe('').catch(()=>null)]);}
	catch(e) {
		if (gen !== gdSports.n) return;
		panel.querySelector('iframe')?.remove();
		return gdSportsBar(`Can’t reach <b>${esc(host)}</b>, so its Sports page can’t open. Check that it has power and Wi-Fi.`,
			`<button type="button" data-a="retry">Retry</button><button type="button" data-a="home">Switch to ${esc(home)}</button>`, 'bad');
	}
	if (gen !== gdSports.n) return;
	const name = esc(r.name && !defaultName(r.name) ? r.name : host), ip = r.ip || host;
	const hg = h && h.glowdeck, rg = r.glowdeck;
	const feeds = hg && (hg.nodes||[]).some(n => n.ip === ip);
	if (rg) {
		let msg = `Sports on <b>${name}</b>`, tone = '';
		if (feeds && (hg.armed || hg.active) && (rg.armed || rg.active)) {
			msg += `. ${esc(home)} also sends its game to this light, so the two will take turns. Stop one of them.`;
			tone = 'bad';
		} else if (hg && hg.version && rg.version && gdVerCmp(rg.version, hg.version) < 0)
			msg += ` · GlowDeck ${esc(rg.version)}. <a href="http://${esc(host)}/gd" target="_blank" rel="noopener">Update</a> for ${esc(hg.version)}`;
		gdSportsBar(msg, `<button type="button" data-a="home">Switch to ${esc(home)}</button>`, tone);
		return gdSportsShow(`http://${host}/sports?theme=${cfg.theme.base}`);
	}
	if (feeds) gdSportsBar(`<b>${name}</b> shows ${esc(home)}’s game. Below is ${esc(home)}’s Sports.`, `<button type="button" data-a="home">Switch to ${esc(home)}</button>`, '');
	else gdSportsBar(`<b>${name}</b> doesn’t run GlowDeck Sports. Below is ${esc(home)}’s Sports.`,
		hg ? `<button type="button" data-a="add">Add to ${esc(home)}’s game lights</button>` : '', '');
	gdSportsShow(gdHomeURL('/sports?theme='+cfg.theme.base));
	gdSports.light = {ip, name: r.name || ''};
}
gdSports.n = 0;

function gdSportsShow(src) {
	const panel = gId('gdPanel');
	let f = panel.querySelector('iframe');
	const url = new URL(src, location.href);
	if (f && f.src === url.href) return;
	f?.remove();
	f = d.createElement('iframe');
	f.title = 'GlowDeck Sports';
	f.dataset.origin = url.origin;
	f.src = url.href;
	f.addEventListener('load', () => f.dataset.ready = 1, {once: true});
	panel.appendChild(f);
}

function gdSportsBar(html, actions, tone) {
	const panel = gId('gdPanel');
	let bar = gId('gdSportsBar');
	if (!html) {bar?.remove(); panel.style.removeProperty('--sb'); return;}
	if (!bar) {
		bar = d.createElement('div');
		bar.id = 'gdSportsBar';
		bar.setAttribute('role', 'status');
		bar.addEventListener('click', gdSportsAct);
		panel.prepend(bar);
		if (window.ResizeObserver) new ResizeObserver(() => bar.isConnected && panel.style.setProperty('--sb', bar.offsetHeight + 'px')).observe(bar);
	}
	bar.className = tone || '';
	bar.innerHTML = `<p>${html}</p>${actions ? `<div>${actions}</div>` : ''}`;
	panel.style.setProperty('--sb', bar.offsetHeight + 'px');
}

function gdSportsAct(e) {
	const a = e.target.closest('button')?.dataset.a;
	if (a === 'retry') gdSports();
	else if (a === 'home') gdSwitch('');
	else if (a === 'add') {
		const f = gId('gdPanel').querySelector('iframe');
		if (!f || !gdSports.light) return;
		const send = () => f.contentWindow.postMessage({gdAddLight: gdSports.light}, f.dataset.origin);
		// The page may still be loading; it keeps the request until its first status.
		if (f.dataset.ready) send(); else f.addEventListener('load', () => {f.dataset.ready = 1; send();}, {once: true});
	}
}

function gdVerCmp(a, b) {
	const p = v => String(v).replace(/^v/,'').split(/[.-]/).map(n => parseInt(n) || 0);
	const x = p(a), y = p(b);
	for (let i = 0; i < 3; i++) if ((x[i]||0) !== (y[i]||0)) return (x[i]||0) - (y[i]||0);
	return 0;
}

function gdDone() {
	gdBusy = false;
	if (gdNext !== null) {const h = gdNext; gdNext = null; gdSwitch(h);}
}

function gdRow(o) {
	const act = o.host === gdRemote;
	const meta = [o.host || 'This controller', o.type, o.ver].filter(Boolean).map(esc).join(' · ');
	const off = o.off ? ' off' : '';
	const pwr = o.ip && o.vid >= 2307130 ? `<button type="button" class="gdNdP${o.on===false?' off':''}" data-ip="${esc(o.ip)}" aria-label="Toggle power for ${esc(o.name)}"><i class="icons">&#xe08f;</i></button>` : '';
	const rm = o.manual ? `<button type="button" class="gdNdX" data-rm="${esc(o.host)}" aria-label="Remove ${esc(o.name)}">✕</button>` : '';
	const dis = o.old || (o.host && !gdCanSwitch()) ? ' disabled' : '';
	return `<div class="gdNd${act?' active':''}${off}"><button type="button" class="gdNdGo" data-host="${esc(o.host)}"${act?' aria-current="true"':''}${dis}><b>${esc(o.name)}</b><span>${meta}</span><em>${act?'Controlling':o.err?esc(o.err):''}</em></button>${pwr}${rm}</div>`;
}

function populateNodes(i, n, man) {
	const seen = new Set([gdHomeIp, gdHome && gdHome.locip].filter(Boolean));
	let home = {host:'', name:gdHomeName || 'Home', type:'Home'};
	let rows = [], found = [];
	if (n && n.nodes) {
		for (let o of n.nodes.slice().sort((a,b)=>(a.name||'').localeCompare(b.name||''))) {
			if (!o.ip || seen.has(o.ip)) continue;
			seen.add(o.ip);
			found.push({host:o.ip, ip:o.ip, name:o.name && !defaultName(o.name) ? o.name : o.ip, type:btype(o.type&0x7F), vid:o.vid, on:!!(o.type&0x80)});
		}
	}
	for (let m of man) if (!seen.has(m.host)) {seen.add(m.host); rows.push(m);}
	let cn = `<div class="gdNdL">Home</div>${gdRow(home)}`;
	if (found.length) cn += `<div class="gdNdL">On this network</div>` + found.map(gdRow).join('');
	if (rows.length) cn += `<div class="gdNdL">Added</div>` + rows.map(gdRow).join('');
	if (!found.length) cn += `<p class="gdNdN">${n && i && i.ndc < 0 ? 'Discovery is off. Turn on the instance list in Home’s Sync settings, or add a controller below.' : n ? 'No other controllers found. Add one by its IP address below.' : 'Could not load the instance list from Home.'}</p>`;
	if (!gdCanSwitch()) cn += `<p class="gdNdN">Switching needs GlowDeck opened at its plain http:// address. Secure pages cannot reach other controllers.</p>`;
	gId('kn').innerHTML = cn;
}

async function loadNodes() {
	const gen = ++loadNodes.n;
	let n = null, hi;
	try {n = await (await fetch(gdHomeURL('/json/nodes'))).json();} catch(e) {}
	hi = {ndc: gdHomeNdc};
	// Check manual entries and the active remote at the same time; each has its own timeout.
	const man = await Promise.all(gdManual().map(async host => {
		try {
			const i = await gdProbe(host, 2000);
			return {host, ip:i.ip, manual:true, name:i.name && !defaultName(i.name) ? i.name : host, type:(i.arch||'').toUpperCase(), ver:i.ver, old:!gdVerOK(i.ver), err:gdVerOK(i.ver)?'':'Needs WLED 0.14+'};
		} catch(e) {return {host, manual:true, name:host, off:true, err:'Not reachable'};}
	}));
	if (gen === loadNodes.n) populateNodes(hi, n, man);
}
loadNodes.n = 0;

async function gdAdd(e) {
	e.preventDefault();
	const f = e.target, inp = f.elements.host, host = gdHost(inp.value);
	if (!host) return showToast('Enter an IP address or host name, for example 192.168.1.42', true);
	if (host === gdHomeIp || (gdHome && host === gdHome.locip)) return showToast('That is the Home controller', true);
	const btn = f.querySelector('button'); btn.disabled = true;
	try {
		const i = await gdProbe(host);
		if (!gdVerOK(i.ver)) throw new Error('needs WLED 0.14 or newer');
		const m = gdManual();
		if (!m.includes(host)) {m.push(host); gdSetManual(m.slice(-20));}
		inp.value = '';
		showToast(`Added ${esc(i.name || host)}`);
		loadNodes();
	} catch(err) {showToast(`Could not add ${esc(host)}: ${esc(err.message)}`, true);}
	btn.disabled = false;
}

function gdNodesInit() {
	gId('kn').addEventListener('click', e => {
		const p = e.target.closest('.gdNdP'), x = e.target.closest('.gdNdX'), g = e.target.closest('.gdNdGo');
		if (p) return rmtTgl(p.dataset.ip, p, e);
		if (x) {gdSetManual(gdManual().filter(h => h !== x.dataset.rm)); return loadNodes();}
		if (g && !g.disabled) {
			gdSwitch(g.dataset.host, g.parentNode);
		}
	});
	gId('gdAdd').addEventListener('submit', gdAdd);
	const nd = gId('nodes');
	nd.tabIndex = -1; nd.inert = true;
	nd.addEventListener('keydown', e => {if (e.key === 'Escape' && isNodes) {toggleNodes(); gId('controller').focus();}});
}

// update the 'sliderdisplay' background div of a slider for a visual indication of slider position
function updateTrail(e)
{
	if (e==null) return;
	if (e.id==='sliderBri') gdBriPct(e.value);
	let sd = e.parentNode.getElementsByClassName('sliderdisplay')[0];
	if (sd && getComputedStyle(sd).getPropertyValue("--bg").trim() !== "none") { // trim() for Safari
		var max = e.hasAttribute('max') ? e.attributes.max.value : 255;
		var perc = Math.round(e.value * 100 / max);
		if (perc < 50) perc += 2;
		var val = `linear-gradient(90deg, var(--bg) ${perc}%, var(--c-6) ${perc}%)`;
		sd.style.backgroundImage = val;
	}
	var b = e.parentNode.parentNode.getElementsByTagName('output')[0];
	if (b) b.innerHTML = e.value;
}

// rangetouch slider function
function toggleBubble(e)
{
	var b = e.target.parentNode.parentNode.getElementsByTagName('output')[0];
	if (b) b.classList.toggle('sliderbubbleshow');
}

// updates segment length upon input of segment values
function updateLen(s)
{
	if (!gId(`seg${s}s`)) return;
	var start = parseInt(gId(`seg${s}s`).value);
	var stop = parseInt(gId(`seg${s}e`).value) + (cfg.comp.seglen?start:0);
	var len = stop - start;
	let sY = gId(`seg${s}sY`);
	let eY = gId(`seg${s}eY`);
	let sX = gId(`seg${s}s`);
	let eX = gId(`seg${s}e`);
	let of = gId(`seg${s}of`);
	let mySH = gId("mkSYH");
	let mySD = gId("mkSYD");
	if (isM) {
		// do we have 1D segment *after* the matrix?
		if (start >= mw*mh && s > 0) {
			if (sY) { sY.value = 0; sY.max = 0; sY.min = 0; }
			if (eY) { eY.value = 1; eY.max = 1; eY.min = 0; }
			sX.min = mw*mh; sX.max = ledCount-1;
			eX.min = mw*mh+1; eX.max = ledCount;
			if (mySH) mySH.classList.add("hide");
			if (mySD) mySD.classList.add("hide");
			if (of) of.classList.remove("hide");
		} else {
			// matrix setup
			if (mySH) mySH.classList.remove("hide");
			if (mySD) mySD.classList.remove("hide");
			if (of) of.classList.add("hide");
			let startY = parseInt(sY.value);
			let stopY = parseInt(eY.value) + (cfg.comp.seglen?startY:0);
			len *= (stopY-startY);
			let tPL = gId(`seg${s}lbtm`);
			if (stop-start>1 && stopY-startY>1) {
				// 2D segment
				if (tPL) tPL.classList.remove('hide'); // unhide transpose checkbox
				let sE = gId('fxlist').querySelector(`.lstI[data-id="${selectedFx}"]`);
				if (sE) {
					let sN = sE.querySelector(".lstIname").innerText;
					let seg = gId(`seg${s}map2D`);
					if (seg) {
						if(sN.indexOf("\u25A6")<0) seg.classList.remove('hide'); // unhide mapping for 1D effects (| in name)
						else seg.classList.add('hide');	// hide mapping otherwise
					}
				}
			} else {
				// 1D segment in 2D set-up
				if (tPL) {
					tPL.classList.add('hide'); // hide transpose checkbox
					gId(`seg${s}tp`).checked = false;	// and uncheck it
				}
			}
		}
	}
	var out = "(delete)";
	if (len > 1) {
		out = `${len} LEDs`;
	} else if (len == 1) {
		out = "1 LED";
	}

	if (gId(`seg${s}grp`) != null)
	{
		var grp = parseInt(gId(`seg${s}grp`).value);
		var spc = parseInt(gId(`seg${s}spc`).value);
		if (grp == 0) grp = 1;
		var virt = Math.ceil(len/(grp + spc));
		if (!isNaN(virt) && (grp > 1 || spc > 0)) out += ` (${virt} virtual)`;
	}
	if (isM && start >= mw*mh) out += " [strip]";

	gId(`seg${s}len`).innerHTML = out;
}

// updates background color of currently selected preset
function updatePA()
{
	let ps;
	ps = gEBCN("pres"); for (let p of ps) p.classList.remove('selected');
	ps = gEBCN("psts"); for (let p of ps) p.classList.remove('selected');
	if (currentPreset > 0) {
		var acv = gId(`p${currentPreset}o`);
		if (acv /*&& !acv.classList.contains('expanded')*/) {
			acv.classList.add('selected');
			/*
			// scroll selected preset into view (on WS refresh)
			acv.scrollIntoView({
				behavior: 'smooth',
				block: 'center'
			});
			*/
		}
		acv = gId(`p${currentPreset}qlb`);
		if (acv) acv.classList.add('selected');
	}
	for (let b of gId('gdQP').children) b.classList.toggle('gdOn', b.dataset.p == currentPreset);
	gdQPShow(gId('gdQP').querySelector('.gdOn'));
}

function updateUI()
{
	gId('buttonPower').setAttribute('aria-pressed',isOn);
	gId('buttonNl').className = (nlA) ? 'active':'';
	gId('buttonSync').className = (syncSend) ? 'active':'';

	updateSelectedFx();
	updateSelectedPalette(selectedPal); // must be after updateSelectedFx() to un-hide color slots for * palettes

	updateTrail(gId('sliderBri'));
	updateTrail(gId('sliderSpeed'));
	updateTrail(gId('sliderIntensity'));

	updateTrail(gId('sliderC1'));
	updateTrail(gId('sliderC2'));
	updateTrail(gId('sliderC3'));

	if (hasRGB) {
		updateTrail(gId('sliderR'));
		updateTrail(gId('sliderG'));
		updateTrail(gId('sliderB'));
	}
	if (hasWhite) updateTrail(gId('sliderW'));

	var ccfg = cfg.comp.colors;
	gId('wwrap').style.display   = (hasWhite) ? "block":"none";               // white channel
	gId('wbal').style.display    = (hasCCT) ? "block":"none";                 // white balance
	gId('hexw').hidden = !hasRGB;
	gId('picker').style.display = hasRGB ? 'block':'none';
	gId('channels').hidden = !hasRGB;
	Array.from(gId('channels').children).forEach((b,i)=>b.setAttribute('aria-pressed', i===Number(ccfg.rgb)));
	gId('hwrap').style.display = gId('swrap').style.display = hasRGB && !ccfg.rgb ? 'block':'none';

	gId('vwrap').style.display   = hasRGB && !ccfg.rgb ? 'block':'none';        // brightness (value) slider
	gId('kwrap').style.display   = (hasRGB && !hasCCT) ? "block":"none";      // Kelvin slider
	gId('rgbwrap').style.display = (hasRGB && ccfg.rgb) ? "block":"none";     // RGB sliders
	gId('qcs-w').hidden = !(hasRGB && ccfg.quick);
	gId('tune').hidden = !(hasRGB || hasWhite || hasCCT);
	gId('wheelCard').hidden = selectedFx===232||!(hasRGB || hasWhite);
	if(selectedFx===232)gId('tune').hidden=true;
	gdThemeRenderCurrent();
	updatePA();
	updatePSliders();
}

function updateSelectedPalette(s)
{
	var parent = gId('pallist');
	var selPaletteInput = parent.querySelector(`input[name="palette"][value="${s}"]`);
	if (selPaletteInput) selPaletteInput.checked = true;

	var selElement = parent.querySelector('.selected');
	if (selElement) selElement.classList.remove('selected');

	var selectedPalette = parent.querySelector(`.lstI[data-id="${s}"]`);
	if (!selectedPalette) return; // palette not yet loaded (custom palette on initial load)
	selectedPalette.classList.add('selected');

	// Display selected palette name on button in simplified UI
	let selectedName = selectedPalette.querySelector(".lstIname").innerText;
 const nativeColors=gdArch(selectedFx)||gdLayered(selectedFx);
 const defaultRow=parent.querySelector('.lstI[data-id="0"] .lstIname');
 if(defaultRow)defaultRow.textContent=nativeColors?'Your colors':'Default';
 if(s===0&&nativeColors)selectedName='Your colors';
	setPick('palpick', selectedName, s===0&&(gdArch(selectedFx)||gdLayered(selectedFx))?
 'background:linear-gradient(90deg,'+[0,2].map(i=>'rgb('+(gdRGB(i)||[0,0,0]).join(',')+')').join(',')+')':selectedPalette.querySelector('.lstIprev')?.getAttribute('style'));
	if (simplifiedUI) {
		gId("palwbtn").innerText = "Palette: " + selectedName;
	}

	// in case of special palettes (* Colors...), force show color selectors (if hidden by effect data)
	let cd = gId('csl').children; // color selectors
	if (s > 1 && s < 6) {
		cd[0].classList.remove('hide'); // * Color 1
		if (s > 2) cd[1].classList.remove('hide'); // * Color 1 & 2
		if (s > 3) cd[2].classList.remove('hide'); // all colors
	} else {
		for (let i of cd) if (i.dataset.hide == '1') i.classList.add('hide');
	}
}

function updateSelectedFx()
{
	var parent = gId('fxlist');
	var selEffectInput = parent.querySelector(`input[name="fx"][value="${selectedFx}"]`);
	if (selEffectInput) selEffectInput.checked = true;

	var selElement = parent.querySelector('.selected');
	if (selElement) {
		selElement.classList.remove('selected');
		selElement.style.bottom = null; // remove element style added in slider handling
	}

	var selectedEffect = parent.querySelector(`.lstI[data-id="${selectedFx}"]`);
	if (selectedEffect) {
		selectedEffect.classList.add('selected');
		setEffectParameters(selectedFx);
		// hide non-0D effects if segment only has 1 pixel (0D)
		parent.querySelectorAll('.lstI').forEach((fx)=>{
			let ds = fx.dataset;
			if (ds.opt) {
				let opts = ds.opt.split(";");
				if (ds.id>0) {
					if (segLmax==0) fx.classList.add('hide'); // none of the segments selected (hide all effects)
					else {
						if ((segLmax==1 && (!opts[3] || opts[3].indexOf("0")<0)) || (!has2D && opts[3] && ((opts[3].indexOf("2")>=0 && opts[3].indexOf("1")<0)))) fx.classList.add('hide');
						else fx.classList.remove('hide');
					}
				}
			}
		});
		var selectedName = selectedEffect.querySelector(".lstIname").innerText;

		// Display selected effect name on button in simplified UI
		let selectedNameOnlyAscii = selectedName.replace(/[^\x00-\x7F]/g, "");
		gId('fxName').textContent = gsFx(selectedFx);
		if (gId('gdAdjust')?.classList.contains('gdModal')) gdFxSheet();
		if (!simplifiedUI) gdRender();
		if (simplifiedUI) {
			gId("fxbtn").innerText = "Effect: " + selectedNameOnlyAscii;
		}

		// hide 2D mapping and/or sound simulation options
		gId("segcont").querySelectorAll(`div[data-map="map2D"]`).forEach((seg)=>{
			if (selectedName.indexOf("\u25A6")<0) seg.classList.remove('hide'); else seg.classList.add('hide');
		});
		gId("segcont").querySelectorAll(`div[data-snd="si"]`).forEach((seg)=>{
			if (selectedName.indexOf("\u266A")<0 && selectedName.indexOf("\u266B")<0) seg.classList.add('hide'); else seg.classList.remove('hide'); // also "♫ "?
		});
	}
}

function displayRover(i,s)
{
	gId('rover').style.transform = (i.live && s.lor == 0 && i.liveseg<0) ? "translateY(0px)":"translateY(100%)";
	var sour = i.lip ? i.lip:""; if (sour.length > 2) sour = " from " + sour;
	gId('lv').innerHTML = `WLED is receiving live ${i.lm} data${sour}`;
	gId('roverstar').style.display = (i.live && s.lor) ? "block":"none";
}

function cmpP(a, b)
{
	if (cfg.comp.idsort || !a[1].n) return (parseInt(a[0]) > parseInt(b[0]));
	// sort playlists first, followed by presets with characters and last presets with special 1st character
	const c = a[1].n.charCodeAt(0);
	const d = b[1].n.charCodeAt(0);
	if ((c>47 && c<58) || (c>64 && c<91) || (c>96 && c<123) || c>255) x = '='; else x = '>';
	if ((d>47 && d<58) || (d>64 && d<91) || (d>96 && d<123) || d>255) y = '='; else y = '>';
	const n = (a[1].playlist ? '<' : x) + a[1].n;
	return n.localeCompare((b[1].playlist ? '<' : y) + b[1].n, undefined, {numeric: true});
}

function makeWS() {
	if (ws || lastinfo.ws < 0) return;
	let url = loc ? getURL('/ws').replace("http","ws") : "ws://"+window.location.hostname+"/ws";
	ws = new WebSocket(url);
	ws.binaryType = "arraybuffer";
	ws.onmessage = (e)=>{
		if (e.data instanceof ArrayBuffer) return; // liveview packet
		var json = JSON.parse(e.data);
		if (json.leds) return; // JSON liveview packet
		clearTimeout(jsonTimeout);
		jsonTimeout = null;
		lastUpdate = new Date();
		clearErrorToast();
		gdConn('l');
		// json object should contain json.info AND json.state (but may not)
		var i = json.info;
		if (i) {
			parseInfo(i);
			if (isInfo) populateInfo(i);
		} else
			i = lastinfo;
		var s = json.state ? json.state : json;
		displayRover(i, s);
		readState(s);
	};
	ws.onclose = (e)=>{
		gdConn('r');
		if (wsRpt++ < 10) setTimeout(makeWS,wsRpt * 200); // retry WS connection
		ws = null;
	}
	ws.onopen = (e)=>{
		//ws.send("{'v':true}"); // unnecessary (https://github.com/wled/WLED/blob/master/wled00/ws.cpp#L18)
		wsRpt = 0;
		reqsLegal = true;
	}
}

function readState(s,command=false)
{
	if (!s) return false;
	if (s.success) return true; // no data to process
	gsFilter(s); // hide GlowDeck identify overlays
	if (gdSound !== s.AudioReactive?.on) { gdSound = s.AudioReactive?.on; if (gId('gdGrid')) gdRender(); }

	isOn = s.on;
	gId('sliderBri').value = s.bri;
	nlA = s.nl.on;
	nlDur = s.nl.dur;
	nlTar = s.nl.tbri;
	nlFade = s.nl.fade;
	syncSend = s.udpn.send;
	if (s.pl<0)	currentPreset = s.ps;
	else currentPreset = s.pl;

	tr = s.transition;
	gId('tt').value = tr/10;
	const bsSel = gId('bs');
	bsSel.value = s.bs || 0; // assign blending style
	if (!bsSel.value) bsSel.value = 0; // fall back to Fade if option does not exist
	if (tr===0) gId('bsp').classList.add('hide')
	else gId('bsp').classList.remove('hide')

	populateSegments(s);
	hasRGB = hasWhite = hasCCT = has2D = false;
	segLmax = 0; // reset max selected segment length
	let i = {};
	// determine light capabilities from selected segments
	for (let seg of (s.seg||[])) {
		let w  = (seg.stop - seg.start);
		let h  = seg.stopY ? (seg.stopY - seg.startY) : 1;
		let lc = seg.lc ?? lastinfo.leds.seglc?.[seg.id] ?? lastinfo.leds.lc;
		if (w*h > segLmax) segLmax = w*h;
		if (seg.sel) {
			if (isEmpty(i) || (i.id == s.mainseg && !i.sel)) i = seg; // get first selected segment (and replace mainseg if it is not selected)
			hasRGB   |= !!(lc & 0x01);
			hasWhite |= !!(lc & 0x02);
			hasCCT   |= !!(lc & 0x04);
			has2D    |= w > 1 && h > 1;
		} else if (isEmpty(i) && seg.id == s.mainseg) i = seg; // assign mainseg if no segments are selected
	}
	if (isEmpty(i)) {
		showToast('No segments!', true);
		updateUI();
		return true;
	} else if (i.id == s.mainseg) {
		// fallback if no segments are selected but we have mainseg
		hasRGB   |= !!((i.lc ?? lastinfo.leds.lc) & 0x01);
		hasWhite |= !!((i.lc ?? lastinfo.leds.lc) & 0x02);
		hasCCT   |= !!((i.lc ?? lastinfo.leds.lc) & 0x04);
		has2D    |= (i.stop - i.start) > 1 && (i.stopY ? (i.stopY - i.startY) : 1) > 1;
	}

	const targets = s.seg.filter(seg=>seg.sel);
	if (gId('gdSegs')?.open) setTimeout(gdSegRender); // after gsSync has the new segments
	gId('segName').textContent = targets.length>1 ? targets.length+' selected' : i.n || 'Segment '+i.id;
	var cd = gId('csl').querySelectorAll("button");
	for (let e = cd.length-1; e >= 0; e--) {
		cd[e].dataset.r = i.col[e][0];
		cd[e].dataset.g = i.col[e][1];
		cd[e].dataset.b = i.col[e][2];
		cd[e].dataset.w = hasWhite || !hasRGB ? i.col[e][3] || 0 : 0;
		setCSL(cd[e]);
	}
	selectSlot(csel);
	if (i.cct != null && i.cct>=0) gId("sliderA").value = i.cct;

	gId('sliderSpeed').value = i.sx;
	gId('sliderIntensity').value = i.ix;
	gId('sliderC1').value  = i.c1 ? i.c1 : 0;
	gId('sliderC2').value  = i.c2 ? i.c2 : 0;
	gId('sliderC3').value  = i.c3 ? i.c3 : 0;
	gId('checkO1').checked = !(!i.o1);
	gId('checkO2').checked = !(!i.o2);
	gId('checkO3').checked = !(!i.o3);

	if (s.error && s.error != 0) {
		var errstr = "";
		switch (s.error) {
			case  1:
				errstr = "Denied!";
				break;
			case  3:
				errstr = "Buffer locked!";
				break;
			case  7:
				errstr = "No RAM for buffer!";
				break;
			case  8:
				errstr = "Effect RAM depleted!";
				break;
			case  9:
				errstr = "JSON parsing error!";
				break;
			case 10:
				errstr = "Could not mount filesystem!";
				break;
			case 11:
				errstr = "Not enough space to save preset!";
				break;
			case 12:
				errstr = "Preset not found.";
				break;
			case 13:
				errstr = "Missing ir.json.";
				break;
			case 19:
				errstr = "A filesystem error has occured.";
				break;
// error code from WLEDMM - not supported yet
//			case 33:
//				errstr = "Low Memory (generic RAM).";
//		  break;
//			case 34:
//				errstr = "Low Memory (effect data).";
//		  break;
//			case 35:
//				errstr = "Low Memory (WS data).";
//		  break;
//			case 36:
//				errstr = "Low Memory (oappend buffer).";
//		  break;
//			case 37:
//				errstr = "no memory for LEDs buffer.";
//		  break;
			case 90:
				errstr = "Unexpected Restart.";
		  break;
			case 91:
				errstr = "Brownout Restart.";
		  break;
			case 100:
				errstr = "Please reboot WLED to activate changed settings.";
		  break;
			case 101:
				errstr = "Please switch your device off and back on.";
		  break;
		}
		showToast(((s.error<100) ? 'Error ': 'Note ') + s.error + ": " + errstr, true);  // show "please restart" as a note, all others as errors
	}

	selectedPal = i.pal;
	selectedFx = i.fx;
	redrawPalPrev(); // if any color changed (random palette did at least)
	updateUI();
	return true;
}

// control HTML elements for Slider and Color Control (original ported form WLED-SR)
// Technical notes
// ===============
// If an effect name is followed by an @, slider and color control is effective.
// If not effective then:
//      - For AC effects (id<128) 2 sliders and 3 colors and the palette will be shown
//      - For SR effects (id>128) 5 sliders and 3 colors and the palette will be shown
// If effective (@)
//      - a ; separates slider controls (left) from color controls (middle) and palette control (right)
//      - if left, middle or right is empty no controls are shown
//      - a , separates slider controls (max 5) or color controls (max 3). Palette has only one value
//      - a ! means that the default is used.
//             - For sliders: Effect speeds, Effect intensity, Custom 1, Custom 2, Custom 3
//             - For colors: Fx color, Background color, Custom
//             - For palette: prompt for color palette OR palette ID if numeric (will hide palette selection)
//
// Note: If palette is on and no colors are specified 1,2 and 3 is shown in each color circle.
//       If a color is specified, the 1,2 or 3 is replaced by that specification.
// Note: Effects can override default pattern behaviour
//       - FadeToBlack can override the background setting
//       - Defining SEGCOL(<i>) can override a specific palette using these values (e.g. Color Gradient)
function setEffectParameters(idx)
{
	if (!(Array.isArray(fxdata) && fxdata.length>idx)) return;
	var controlDefined = fxdata[idx].length;
	var effectPar = fxdata[idx];
	var effectPars = (effectPar == '')?[]:effectPar.split(";");
	var slOnOff = (effectPars.length==0 || effectPars[0]=='')?[]:effectPars[0].split(",");
	var coOnOff = (effectPars.length<2  || effectPars[1]=='')?[]:effectPars[1].split(",");
	var paOnOff = (effectPars.length<3  || effectPars[2]=='')?[]:effectPars[2].split(",");

	// set html slider items on/off
	d.querySelectorAll("#sliders .sliderwrap").forEach((slider, i)=>{
		let text = slider.getAttribute("title");
		if ((!controlDefined && i<((idx<128)?2:nSliders)) || (slOnOff.length>i && slOnOff[i]!="")) {
			if (slOnOff.length>i && slOnOff[i]!="!") text = slOnOff[i];
			// restore overwritten default tooltips
			if (i<2 && slOnOff[i]==="!") text = i==0 ? "Effect speed" : "Effect intensity";
			slider.setAttribute("title", text);
			slider.querySelector('input').setAttribute('aria-label',text);
			slider.parentElement.dataset.label=text;
			slider.parentElement.classList.remove('hide');
		} else
			slider.parentElement.classList.add('hide');
	});

	gId('fxopt').classList.toggle('gdLayerOptions',gdLayered(idx));
	if (slOnOff.length > 5) { // up to 3 checkboxes
		gId('fxopt').classList.remove('fade');
		d.querySelectorAll("#sliders .ochkl").forEach((check, i)=>{
			let text = check.getAttribute("title");
			if (5+i<slOnOff.length && slOnOff[5+i]!=='') {
				if (slOnOff.length>5+i && slOnOff[5+i]!="!") text = slOnOff[5+i];
				check.setAttribute("title", text);
				check.querySelector('input').setAttribute('aria-label',text);
				if(gdLayered(idx)){
				 let label=check.querySelector('.gdLayerOptionName');
				 if(!label){label=d.createElement('span');label.className='gdLayerOptionName';check.append(label)}
				 label.textContent=text;
				}
				check.classList.remove('hide');
			} else
				check.classList.add('hide');
		});
	} else gId('fxopt').classList.add('fade');

	// Name only the color slots defined by the active effect.
	var cslCnt = 0, oCsel = csel;
	d.querySelectorAll("#csl button").forEach((e,i)=>{
		var btn = gId("csl" + i);
		const used = !controlDefined || !!coOnOff[i];
		btn.classList.toggle('hide', !used);
		btn.dataset.hide = used ? 0 : 1;
		// Short default labels fit three buttons on a phone; the title keeps the full name.
		const own = coOnOff[i] && !/^[!123]$/.test(coOnOff[i]) ? coOnOff[i] : '';
		btn.dataset.name = own || ['Main','BG','Accent'][i];
		btn.textContent = '';
		btn.title = (own || ['Main','Background','Accent'][i]) + ' color';
		if (used) {
			if (!cslCnt || oCsel===i) selectSlot(i);
			cslCnt++;
		}
		btn.setAttribute('aria-label', btn.title);
	});

	// set palette on/off
	var palw = gId("palw"); // wrapper
	var pall = gId("pall");	// label
	var text = 'Palette';
	// if not controlDefined or palette has a value
	if (hasRGB && ((!controlDefined) || (paOnOff.length>0 && paOnOff[0]!="" && isNaN(paOnOff[0])))) {
		palw.style.display = "inline-block";
		if (paOnOff.length>0 && paOnOff[0].indexOf("=")>0) {
			// embeded default values
			var dPos = paOnOff[0].indexOf("=");
			var v = Math.max(0,Math.min(255,parseInt(paOnOff[0].substr(dPos+1))));
			paOnOff[0] = paOnOff[0].substring(0,dPos);
		}
		if (paOnOff.length>0 && paOnOff[0] != "!") text = paOnOff[0];
	} else {
		// disable palette list
		text = 'This effect doesn\'t use a palette';
		palw.style.display = "none";
		// Close palette dialog if not available
		if (palw.lastElementChild.tagName == "DIALOG") {
			palw.lastElementChild.close();
		}
	}
	pall.textContent = text;
	gId('paletteRow').hidden = palw.style.display==='none';
	if (gId('gdAdjust')?.classList.contains('gdModal')) gdFxSheet(); // sliders for a newly chosen effect
	// not all color selectors shown, hide palettes created from color selectors
	// NOTE: this will disallow user to select "* Color ..." palettes which may be undesirable in some cases or for some users
	//for (let e of (gId('pallist').querySelectorAll('.lstI')||[])) {
	//	let fltr = "* C";
	//	if (cslCnt==1 && csel==0) fltr = "* Colors";
	//	else if (cslCnt==2) fltr = "* Colors Only";
	//	if (cslCnt < 3 && e.querySelector('.lstIname').innerText.indexOf(fltr)>=0) e.classList.add('hide'); else e.classList.remove('hide');
	//}
}

var jsonTimeout;
var reqsLegal = false;
async function requestJson(command=null, retry=0) {
	const gen = gdGen;
	return new Promise((resolve, reject) => {
		gdConn('y');
		if (command && !reqsLegal) {resolve(); return;}
		if (!jsonTimeout) jsonTimeout = setTimeout(()=>{if (ws) ws.close(); ws=null; showErrorToast()}, 3000);

		var useWs = (ws && ws.readyState === WebSocket.OPEN);
		var req = null;
		if (command) {
			command.v = true;
			command.time = Math.floor(Date.now() / 1000);
			var t = gId('tt');
			if (t && t.validity.valid && command.transition==null) {
				var tn = parseInt(t.value*10);
				if (tn != tr) command.transition = tn;
			}
			req = JSON.stringify(command);
			if (req.length > 1340) useWs = false;
			if (req.length > 500 && lastinfo && lastinfo.arch == "esp8266") useWs = false;
		}

		if (useWs) {
			ws.send(req?req:'{"v":true}');
			resolve();
			return;
		}

		fetch(getURL('/json/si'), {
			method: command ? 'post' : 'get',
			headers: {"Content-Type": "application/json; charset=UTF-8"},
			body: req
		})
		.then(res => {
			clearTimeout(jsonTimeout);
			jsonTimeout = null;
			return res.ok ? res.json() : Promise.reject();
		})
		.then(json => {
			if (gen !== gdGen) {resolve(); return;} // reply from the previous controller
			lastUpdate = new Date();
			clearErrorToast(3000);
			gdConn('g');
			if (!json) { showToast('Empty response', true); resolve(); return; }
			if (json.success) {resolve(); return;}
			if (json.info) {
				parseInfo(json.info);
				if (isInfo) populateInfo(json.info);
				if (simplifiedUI) simplifyUI();
			}
			var s = json.state ? json.state : json;
			readState(s);

			reqsLegal = true;
			resolve();
		})
		.catch((e)=>{
			if (gen !== gdGen) resolve();
			else if (retry<10) {
				setTimeout(() => requestJson(command,retry+1).then(resolve).catch(reject), retry*50);
			} else {
				showToast(e, true);
				resolve();
			}
		});
	});
}

function togglePower()
{
	isOn = !isOn;
	var obj = {"on": isOn};
	if (isOn && lastinfo && lastinfo.live && lastinfo.liveseg>=0) {
		obj.live = false;
		obj.seg = [];
		obj.seg[0] = {"id": lastinfo.liveseg, "frz": false};
	}
	if (cfg.comp.on >0 &&  isOn) obj = {"ps": cfg.comp.on }; // don't use setPreset()
	if (cfg.comp.off>0 && !isOn) obj = {"ps": cfg.comp.off}; // don't use setPreset()
	requestJson(obj);
}

function toggleNl()
{
	nlA = !nlA;
	if (nlA)
	{
		showToast(`Timer active. Your light will turn ${nlTar > 0 ? "on":"off"} ${nlMode ? "over":"after"} ${nlDur} minutes.`);
	} else {
		showToast('Timer deactivated.');
	}
	var obj = {"nl": {"on": nlA}};
	requestJson(obj);
}

function toggleSync()
{
	syncSend = !syncSend;
	if (syncSend) showToast('Other lights in the network will now sync to this one.');
	else showToast('This light and other lights in the network will no longer sync.');
	var obj = {"udpn": {"send": syncSend}};
	//if (syncTglRecv) obj.udpn.recv = syncSend;
	requestJson(obj);
}

function toggleLiveview()
{
	if (isInfo && isM) toggleInfo();
	if (isNodes && isM) toggleNodes();
	isLv = !isLv;
	let wsOn = ws && ws.readyState === WebSocket.OPEN;

	var lvID = "liveview";
	if (isM && wsOn) {
		lvID += "2D";
		if (isLv) gId('klv2D').innerHTML = `<iframe id="${lvID}" src="about:blank"></iframe>`;
		gId('mlv2D').style.transform = (isLv) ? "translateY(0px)":"translateY(100%)";
	}

	gId(lvID).style.display = (isLv) ? "block":"none";
	gId(lvID).src = (isLv) ? getURL("/" + lvID + ((wsOn) ? "?ws":"")):"about:blank";
	gId('buttonSr').classList.toggle("active");
	gId('gdLvTgl').setAttribute('aria-pressed', isLv);
	if (!isLv && wsOn) ws.send('{"lv":false}');
	size();
}

function toggleInfo()
{
	if (isNodes) toggleNodes();
	if (isLv && isM) toggleLiveview();
	isInfo = !isInfo;
	if (isInfo) requestJson();
	gId('info').style.transform = (isInfo) ? "translateY(0px)":"translateY(100%)";
	gId('buttonI').className = (isInfo) ? "active":"";
}

function toggleNodes()
{
	if (isInfo) toggleInfo();
	if (isLv && isM) toggleLiveview();
	isNodes = !isNodes;
	if (isNodes) loadNodes();
	gId('nodes').style.transform = (isNodes) ? "translateY(0px)":"translateY(100%)";
	gId('nodes').inert = !isNodes;
	if (isNodes) gId('nodes').focus({preventScroll:true});
	gId('buttonNodes').className = (isNodes) ? "active":"";
}

function makeSeg()
{
	var ns = 0, ct = isM ? mw : ledCount;
	var lu = lowestUnused;
	let li = lastinfo;
	if (lu > 0) {
		let xend = parseInt(gId(`seg${lu -1}e`).value,10) + (cfg.comp.seglen?parseInt(gId(`seg${lu -1}s`).value,10):0);
		if (isM) {
			ns = 0;
		} else {
			if (xend < ledCount) ns = xend;
			ct -= cfg.comp.seglen?ns:0;
		}
	}
	gId('segutil').scrollIntoView({
		behavior: 'smooth',
		block: 'start',
	});
	var cn = `<div class="seg lstI expanded">`+
		`<div class="segin">`+
			`<input class="ptxt show" type="text" id="seg${lu}t" autocomplete="off" maxlength=32 value="" placeholder="New segment ${lu}"/>`+
			`<table class="segt">`+
				`<tr>`+
					`<td width="38%">${isM?'Start X':'Start LED'}</td>`+
					`<td width="38%">${isM?(cfg.comp.seglen?"Width":"Stop X"):(cfg.comp.seglen?"LED count":"Stop LED")}</td>`+
				`</tr>`+
				`<tr>`+
					`<td><input class="segn" id="seg${lu}s" type="number" min="0" max="${isM?mw-1:ledCount-1}" value="${ns}" oninput="updateLen(${lu})" onkeydown="segEnter(${lu})"></td>`+
					`<td><input class="segn" id="seg${lu}e" type="number" min="0" max="${ct}" value="${ct}" oninput="updateLen(${lu})" onkeydown="segEnter(${lu})"></td>`+
					`<td><button class="btn btn-xs" onclick="setSeg(${lu});"><i class="icons bth-icon" id="segc${lu}">&#xe390;</i></button></td>`+
				`</tr>`+
				`<tr id="mkSYH" class="${isM?"":"hide"}"><td>Start Y</td><td>${cfg.comp.seglen?'Height':'Stop Y'}</td></tr>`+
				`<tr id="mkSYD" class="${isM?"":"hide"}">`+
					`<td><input class="segn" id="seg${lu}sY" type="number" min="0" max="${mh-1}" value="0" oninput="updateLen(${lu})" onkeydown="segEnter(${lu})"></td>`+
					`<td><input class="segn" id="seg${lu}eY" type="number" min="0" max="${mh}" value="${isM?mh:1}" oninput="updateLen(${lu})" onkeydown="segEnter(${lu})"></td>`+
				`</tr>`+
			`</table>`+
			`<div class="h" id="seg${lu}len">${ledCount - ns} LEDs</div>`+
			`<div class="c"><button class="btn btn-p" onclick="resetUtil()">Cancel</button></div>`+
		`</div>`+
	`</div>`;
	gId('segutil').innerHTML = cn;
}

function resetUtil(off=false)
{
	gId('segutil').innerHTML = `<div class="seg btn btn-s${off?' off':''}" style="padding:0;margin-bottom:12px;">`
	+ '<label class="check schkl"><input type="checkbox" id="selall" onchange="selSegAll(this)"><span class="checkmark" title="Select all"></span></label>'
	+ `<div class="segname" ${off?'':'onclick="makeSeg()"'}><i class="icons btn-icon">&#xe18a;</i>Add segment</div>`
	+ '<div class="pop hide" onclick="event.stopPropagation();">'
	+ `<i class="icons g-icon" title="Select group" onclick="this.nextElementSibling.classList.toggle('hide');">&#xE34B;</i>`
	+ '<div class="pop-c hide"><span style="color:var(--c-f);" onclick="selGrp(0);">&#x278A;</span><span style="color:var(--c-r);" onclick="selGrp(1);">&#x278B;</span><span style="color:var(--c-g);" onclick="selGrp(2);">&#x278C;</span><span style="color:var(--c-l);" onclick="selGrp(3);">&#x278D;</span></div>'
	+ '</div></div>';
	gId('selall').checked = true;
	for (var i = 0; i <= lSeg; i++) {
		if (!gId(`seg${i}`)) continue;
		if (!gId(`seg${i}sel`).checked) gId('selall').checked = false; // uncheck if at least one is unselected.
	}
	if (lSeg>2) d.querySelectorAll("#Segments .pop").forEach((e)=>{e.classList.remove("hide");});
}

function makePlSel(p, el)
{
	var plSelContent = "";
	delete pJson["0"];	// remove filler preset
	Object.entries(pJson).sort(cmpP).forEach((a)=>{
		var n = a[1].n ? esc(a[1].n) : "Preset " + a[0];
		if (isPlaylist(a[1])) n += ' &#9654;'; // mark playlist
		if (cfg.comp.idsort) n = a[0] + ' ' + n;
		// skip endless playlists and itself
		if (!isPlaylist(a[1]) || (a[1].playlist.repeat > 0 && a[0]!=p)) plSelContent += `<option value="${a[0]}" ${a[0]==el?"selected":""}>${n}</option>`;
	});
	return plSelContent;
}

function refreshPlE(p)
{
	var plEDiv = gId(`ple${p}`);
	if (!plEDiv) return;
	var content = "<div class=\"first c\">Playlist entries</div>";
	plJson[p].ps.forEach((e,i)=>{content += makePlEntry(p,i);});

	content += `<div class="hrz"></div>`;
	plEDiv.innerHTML = content;
	var dels = plEDiv.getElementsByClassName("btn-pl-del");
	if (dels.length < 2) dels[0].style.display = "none";

	d.querySelectorAll(`#seg${p+100} .sel`).forEach((i)=>{
		if (i.dataset.val) {
			if (parseInt(i.dataset.val) > 0) i.value = i.dataset.val;
			else plJson[p].ps[i.dataset.index] = parseInt(i.value);
		}
	});
}

// p: preset ID, i: playlist item index
function addPl(p,i)
{
	const pl = plJson[p];
	pl.ps.splice(i+1,0,1);
	pl.dur.splice(i+1,0,pl.dur[i]);
	pl.transition.splice(i+1,0,pl.transition[i]);
	refreshPlE(p);
}

function delPl(p,i)
{
	const pl = plJson[p];
	if (pl.ps.length < 2) return;
	pl.ps.splice(i,1);
	pl.dur.splice(i,1);
	pl.transition.splice(i,1);
	refreshPlE(p);
}

function plePs(p,i,field)
{
	plJson[p].ps[i] = parseInt(field.value);
}

function pleDur(p,i,field)
{
	if (field.validity.valid)
		plJson[p].dur[i] = Math.floor(field.value*10);
}

function pleTr(p,i,field)
{
	const du = gId(`pl${p}du${i}`);
	const dv = parseFloat(du.value); // duaration value in seconds
	const max = parseFloat(field.max);
	let val = parseFloat(field.value);
	if (isNaN(val)) return;
	val = Math.min(val, max, dv > 0 ? dv : max); // limit to max or duration, whichever is smaller
	field.value = val;
	if (field.validity.valid)
		plJson[p].transition[i] = Math.floor(field.value*10);
}

function plR(p)
{
	var pl = plJson[p];
	pl.r = gId(`pl${p}rtgl`).checked;
	if (gId(`pl${p}rptgl`).checked) { // infinite
		pl.repeat = 0;
		delete pl.end;
		gId(`pl${p}o1`).style.display = "none";
	} else {
		pl.repeat = parseInt(gId(`pl${p}rp`).value);
		pl.end = parseInt(gId(`pl${p}selEnd`).value);
		gId(`pl${p}o1`).style.display = "block";
	}
}

function plM(p)
{
	const man = gId(`pl${p}manual`).checked;
	plJson[p].dur.forEach((e,i)=>{
		const d = gId(`pl${p}du${i}`);
		plJson[p].dur[i] = e = man ? 0 : 100;
		d.value = e/10; // 10s default 
		d.readOnly = man;
	});
}

function makeP(i,pl)
{
	var content = "";
	const bps = lastinfo.leds.bootps;
	if (pl) {
		if (i===0) plJson[0] = {
			ps: [1],
			dur: [100],
			transition: [tr],
			repeat: 0,
			r: false,
			end: 0
		};
		const rep = plJson[i].repeat ? plJson[i].repeat : 0;
		const man = plJson[i].dur == 0;
		content =
`<div id="ple${i}" style="margin-top:10px;"></div><label class="check revchkl">Shuffle
	<input type="checkbox" id="pl${i}rtgl" onchange="plR(${i})" ${plJson[i].r||rep<0?"checked":""}>
	<span class="checkmark"></span>
</label>
<label class="check revchkl">Manual advance
	<input type="checkbox" id="pl${i}manual" onchange="plM(${i})" ${man?"checked":""}>
	<span class="checkmark"></span>
</label>
<label class="check revchkl">Repeat indefinitely
	<input type="checkbox" id="pl${i}rptgl" onchange="plR(${i})" ${rep>0?"":"checked"}>
	<span class="checkmark"></span>
</label>
<div id="pl${i}o1" style="display:${rep>0?"block":"none"}">
<div class="c">Repeat <input type="number" id="pl${i}rp" oninput="plR(${i})" max=127 min=0 value=${rep>0?rep:1}> times</div>
<div class="sel">End preset:<br>
<div class="sel-p"><select class="sel-ple" id="pl${i}selEnd" onchange="plR(${i})" data-val=${plJson[i].end?plJson[i].end:0}>
<option value="0">None</option>
<option value="255" ${plJson[i].end && plJson[i].end==255?"selected":""}>Restore preset</option>
${makePlSel(i, plJson[i].end?plJson[i].end:0)}
</select></div></div>
</div>
<div class="c"><button class="btn btn-p" onclick="testPl(${i}, this)"><i class='icons btn-icon'>&#xe139;</i>Test</button></div>`;
	} else {
		content =
`<label class="check revchkl">
	<span class="lstIname">Include brightness</span>
	<input type="checkbox" id="p${i}ibtgl" checked>
	<span class="checkmark"></span>
</label>
<label class="check revchkl">
	<span class="lstIname">Save segment bounds</span>
	<input type="checkbox" id="p${i}sbtgl" checked>
	<span class="checkmark"></span>
</label>
<label class="check revchkl">
	<span class="lstIname">Checked segments only</span>
	<input type="checkbox" id="p${i}sbchk">
	<span class="checkmark"></span>
</label>`;
		if (Array.isArray(lastinfo.maps) && lastinfo.maps.length>1) {
			content += `<div class="lbl-l">Ledmap:&nbsp;<div class="sel-p"><select class="sel-p" id="p${i}lmp"><option value="">Unchanged</option>`;
			for (const k of lastinfo.maps) content += `<option value="${k.id}"${(i>0 && pJson[i].ledmap==k.id)?" selected":""}>${k.id==0?'Default':(k.n?esc(k.n):'ledmap'+k.id+'.json')}</option>`;
			content += "</select></div></div>";
		}
	}

	return `<input type="text" class="ptxt ${i==0?'show':''}" id="p${i}txt" autocomplete="off" maxlength=32 value="${(i>0)?pName(i):""}" placeholder="Enter name..."/>
<div class="c">Quick load label: <input type="text" class="stxt" maxlength=2 value="${qlName(i)}" id="p${i}ql" autocomplete="off"/></div>
<div class="h">(leave empty for no Quick load button)</div>
<div ${pl&&i==0?"style='display:none'":""}>
<label class="check revchkl">
	<span class="lstIname">${pl?"Show playlist editor":(i>0)?"Overwrite with state":"Use current state"}</span>
	<input type="checkbox" id="p${i}cstgl" onchange="tglCs(${i})" ${(i==0||pl)?"checked":""}>
	<span class="checkmark"></span>
</label>
</div>
<div class="po2" id="p${i}o2">API command<br><textarea class="apitxt" id="p${i}api"></textarea></div>
<div class="po1" id="p${i}o1">${content}</div>
<label class="check revchkl">
	<span class="lstIname">Apply at boot</span>
	<input type="checkbox" id="p${i}bps" ${i==bps?"checked":""}>
	<span class="checkmark"></span>
</label>
<div class="c m6">Save to ID <input id="p${i}id" type="number" oninput="checkUsed(${i})" max=250 min=1 value=${(i>0)?i:getLowestUnusedP()}></div>
<div class="c">
	<button class="btn btn-p" onclick="saveP(${i},${pl})"><i class="icons btn-icon">&#xe390;</i>Save</button>
	${(i>0)?'<button class="btn btn-p" id="p'+i+'del" onclick="delP('+i+')"><i class="icons btn-icon">&#xe037;</i>Delete':'<button class="btn btn-p" onclick="resetPUtil()">Cancel'}</button>
</div>
<div class="pwarn ${(i>0)?"bp":""} c" id="p${i}warn"></div>
${(i>0)? ('<div class="h">ID ' +i+ '</div>'):""}`;
}

function makePUtil()
{
	let p = gId('putil');
	p.classList.remove('staybot');
	p.classList.add('pres');
	p.innerHTML = `<div class="presin expanded">${makeP(0)}</div>`;
	let pTx = gId('p0txt');
	pTx.focus();
	pTx.value = eJson.find((o)=>{return o.id==selectedFx}).name;
	pTx.select();
	p.scrollIntoView({
		behavior: 'smooth',
		block: 'center'
	});
	gId('psFind').classList.remove('staytop');
}

function makePlEntry(p,i)
{
	const man = gId(`pl${p}manual`).checked;
	return `<div class="plentry">
	<div class="hrz"></div>
	<table>
	<tr>
		<td width="80%" colspan=2>
			<div class="sel-p"><select class="sel-pl" onchange="plePs(${p},${i},this)" data-val="${plJson[p].ps[i]}" data-index="${i}">
			${makePlSel(p, plJson[p].ps[i])}
			</select></div>
		</td>
		<td class="c"><button class="btn btn-pl-add" onclick="addPl(${p},${i})"><i class="icons btn-icon">&#xe18a;</i></button></td>
	</tr>
	<tr>
		<td class="c">Duration <i style="font-size:70%;">(0=inf.)</i></td>
		<td class="c">Transition</td>
		<td class="c">#${i+1}</td>
	</tr>
	<tr>
		<td class="c" width="40%"><input class="segn" type="number" style="width:7ch" placeholder="Duration" max=4294967 min=0.0 step=0.1 oninput="pleDur(${p},${i},this)" value="${plJson[p].dur[i]/10.0}" id="pl${p}du${i}" ${man?"readonly":""}>s</td>
		<td class="c" width="40%"><input class="segn" type="number" style="width:4ch" placeholder="Transition" max=65.5 min=0.0 step=0.1 oninput="pleTr(${p},${i},this)" onfocus="pleTr(${p},${i},this)" value="${plJson[p].transition[i]/10.0}" id="pl${p}tr${i}">s</td>
		<td class="c"><button class="btn btn-pl-del" onclick="delPl(${p},${i})"><i class="icons btn-icon">&#xe037;</i></button></div></td>
	</tr>
	</table>
</div>`;
}

function makePlUtil()
{
	if (pNum < 2) {
		showToast("You need at least 2 presets to make a playlist!"); //return;
	}
	let p = gId('putil');
	p.classList.remove('staybot');
	p.classList.add('pres');
	p.innerHTML = `<div class="presin expanded" id="seg100">${makeP(0,true)}</div></div>`;
	refreshPlE(0);
	gId('p0txt').focus();
	p.scrollIntoView({
		behavior: 'smooth',
		block: 'center'
	});
	gId('psFind').classList.remove('staytop');
}

function resetPUtil()
{
	gId('psFind').classList.add('staytop');
	let p = gId('putil');
	p.classList.add('staybot');
	p.classList.remove('pres');
	p.innerHTML = `<button class="btn btn-s gdPri" onclick="makePUtil()" style="float:left;"><i class="icons btn-icon">&#xe18a;</i>Preset</button>`
	+ `<button class="btn btn-s" onclick="makePlUtil()" style="float:right;"><i class="icons btn-icon">&#xe18a;</i>Playlist</button>`;
}

function tglCs(i)
{
	var pss = gId(`p${i}cstgl`).checked;
	gId(`p${i}o1`).style.display = pss? "block" : "none";
	gId(`p${i}o2`).style.display = !pss? "block" : "none";
}

function tglSegn(s)
{
	let t = gId(s<100?`seg${s}t`:`p${s-100}txt`);
	if (t) {
		t.classList.toggle('show');
		t.focus();
		t.select();
	}
	event.preventDefault();
	event.stopPropagation();
}

function selSegAll(o)
{
	var obj = {"seg":[]};
	for (let i=0; i<=lSeg; i++) if (gId(`seg${i}`)) obj.seg.push({"id":i,"sel":o.checked});
	requestJson(obj);
}

function selSegEx(s)
{
	var obj = {"seg":[]};
	for (let i=0; i<=lSeg; i++) if (gId(`seg${i}`)) obj.seg.push({"id":i,"sel":(i==s)});
	obj.mainseg = s;
	requestJson(obj);
}

function selSeg(s)
{
	var sel = gId(`seg${s}sel`).checked;
	var obj = {"seg": {"id": s, "sel": sel}};
	requestJson(obj);
}

function selGrp(g)
{
	event.preventDefault();
	event.stopPropagation();
	var obj = {"seg":[]};
	for (let i=0; i<=lSeg; i++) if (gId(`seg${i}`)) obj.seg.push({"id":i,"sel":false});
	gId(`segcont`).querySelectorAll(`div[data-set="${g}"]`).forEach((s)=>{
		let i = parseInt(s.id.substring(3));
		obj.seg[i] = {"id":i,"sel":true};
	});
	if (obj.seg.length) requestJson(obj);
}

function rptSeg(s)
{
	//TODO: 2D support
	var name = gId(`seg${s}t`).value;
	var start = parseInt(gId(`seg${s}s`).value);
	var stop = parseInt(gId(`seg${s}e`).value);
	if (stop == 0) {return;}
	var rev = gId(`seg${s}rev`).checked;
	var mi = gId(`seg${s}mi`).checked;
	var sel = gId(`seg${s}sel`).checked;
	var pwr = gId(`seg${s}pwr`).classList.contains('act');
	var obj = {"seg": {"id": s, "n": name, "start": start, "stop": (cfg.comp.seglen?start:0)+stop, "rev": rev, "mi": mi, "on": pwr, "bri": parseInt(gId(`seg${s}bri`).value), "sel": sel}};
	if (gId(`seg${s}grp`)) {
		var grp = parseInt(gId(`seg${s}grp`).value);
		var spc = parseInt(gId(`seg${s}spc`).value);
		var ofs = parseInt(gId(`seg${s}of` ).value);
		obj.seg.grp = grp;
		obj.seg.spc = spc;
		obj.seg.of  = ofs;
	}
	obj.seg.rpt = true;
	expand(s);
	requestJson(obj);
}

function setSeg(s)
{
	var name = gId(`seg${s}t`).value;
	let sX = gId(`seg${s}s`);
	let eX = gId(`seg${s}e`);
	var start = parseInt(sX.value);
	var stop = parseInt(eX.value) + (cfg.comp.seglen?start:0);
	if (start<sX.min || start>sX.max) {sX.value=sX.min; return;} // prevent out of bounds
	if (stop<eX.min || stop-(cfg.comp.seglen?start:0)>eX.max) {eX.value=eX.max; return;} // prevent out of bounds
	if ((cfg.comp.seglen && stop == 0) || (!cfg.comp.seglen && stop <= start)) {delSeg(s); return;}
	var obj = {"seg": {"id": s, "n": name, "start": start, "stop": stop}};
	if (isM && start<mw*mh) {
		let sY = gId(`seg${s}sY`);
		let eY = gId(`seg${s}eY`);
		var startY = parseInt(sY.value);
		var stopY = parseInt(eY.value) + (cfg.comp.seglen?startY:0);
		if (startY<sY.min || startY>sY.max) {sY.value=sY.min; return;} // prevent out of bounds
		if (stopY<eY.min || stopY>eY.max) {eY.value=eY.max; return;} // prevent out of bounds
		obj.seg.startY = startY;
		obj.seg.stopY = stopY;
	}
	let g = gId(`seg${s}grp`);
	if (g) { // advanced options, not present in new segment dialog (makeSeg())
		let grp = parseInt(g.value);
		let spc = parseInt(gId(`seg${s}spc`).value);
		let ofs = parseInt(gId(`seg${s}of` ).value);
		obj.seg.grp = grp;
		obj.seg.spc = spc;
		obj.seg.of  = ofs;
		if (isM && gId(`seg${s}tp`)) obj.seg.tp = gId(`seg${s}tp`).checked;
	}
	resetUtil(); // close add segment dialog just in case
	requestJson(obj);
}

function delSeg(s)
{
	if (segCount < 2) {
		showToast("You need to have multiple segments to delete one!");
		return;
	}
	segCount--;
	var obj = {"seg": {"id": s, "stop": 0}};
	requestJson(obj);
}

function setRev(s)
{
	var rev = gId(`seg${s}rev`).checked;
	var obj = {"seg": {"id": s, "rev": rev}};
	requestJson(obj);
}

function setRevY(s)
{
	var rev = gId(`seg${s}rY`).checked;
	var obj = {"seg": {"id": s, "rY": rev}};
	requestJson(obj);
}

function setMi(s)
{
	var mi = gId(`seg${s}mi`).checked;
	var obj = {"seg": {"id": s, "mi": mi}};
	requestJson(obj);
}

function setMiY(s)
{
	var mi = gId(`seg${s}mY`).checked;
	var obj = {"seg": {"id": s, "mY": mi}};
	requestJson(obj);
}

function setM12(s)
{
	var value = gId(`seg${s}m12`).selectedIndex;
	var obj = {"seg": {"id": s, "m12": value}};
	requestJson(obj);
}

function setSi(s)
{
	var value = gId(`seg${s}si`).selectedIndex;
	var obj = {"seg": {"id": s, "si": value}};
	requestJson(obj);
}

function setBm(s)
{
	var value = gId(`seg${s}bm`).value;
	var obj = {"seg": {"id": s, "bm": value}};
	requestJson(obj);
}

function setTp(s)
{
	var tp = gId(`seg${s}tp`).checked;
	var obj = {"seg": {"id": s, "tp": tp}};
	requestJson(obj);
}

function setGrp(s, g)
{
	event.preventDefault();
	event.stopPropagation();
	var obj = {"seg": {"id": s, "set": g}};
	requestJson(obj);
}

function setSegPwr(s)
{
	var pwr = gId(`seg${s}pwr`).classList.contains('act');
	var obj = {"seg": {"id": s, "on": !pwr}};
	requestJson(obj);
}

function setSegBri(s)
{
	var obj = {"seg": {"id": s, "bri": parseInt(gId(`seg${s}bri`).value)}};
	requestJson(obj);
}

function tglFreeze(s=null)
{
	var obj = {"seg": {"frz": "t"}}; // toggle
	if (s!==null) {
		obj.seg.id = s;
		// if live segment, enter live override (which also unfreezes)
		if (lastinfo && s==lastinfo.liveseg && lastinfo.live) obj = {"lor":1};
	}
	requestJson(obj);
}

function setFX(ind = null)
{
	if (ind === null) {
		ind = parseInt(d.querySelector('#fxlist input[name="fx"]:checked').value);
	} else {
		d.querySelector(`#fxlist input[name="fx"][value="${ind}"]`).checked = true;
	}

	closePicks();
	// Close effect dialog in simplified UI
	if (simplifiedUI) {
		gId("fx").lastElementChild.close();
	}

	const target=+ind;
 var obj = {seg:gdSceneTargetSegs().map(g=>({id:g.id,...gdEffectChange(g,target)}))}; // retain color source, even with slider defaults
	requestJson(obj);
}

function setPalette(paletteId = null)
{
	if (paletteId === null) {
		paletteId = parseInt(d.querySelector('#pallist input[name="palette"]:checked').value);
	} else {
		d.querySelector(`#pallist input[name="palette"][value="${paletteId}"]`).checked = true;
	}

	closePicks();
	// Close palette dialog in simplified UI
	if (simplifiedUI) {
		gId("palw").lastElementChild.close();
	}

	var obj = {"seg": {"pal": paletteId}};
	requestJson(obj);
}

function setBri()
{
	var obj = {"bri": parseInt(gId('sliderBri').value)};
	requestJson(obj);
}

function setSpeed()
{
	var obj = {"seg": {"sx": parseInt(gId('sliderSpeed').value)}};
	requestJson(obj);
}

function setIntensity()
{
	var obj = {"seg": {"ix": parseInt(gId('sliderIntensity').value)}};
	requestJson(obj);
}

function setCustom(i=1)
{
	if (i<1 || i>3) return;
	var obj = {"seg": {}};
	var val = parseInt(gId(`sliderC${i}`).value);
	if      (i===3) obj.seg.c3 = val;
	else if (i===2) obj.seg.c2 = val;
	else            obj.seg.c1 = val;
	requestJson(obj);
}

function setOption(i=1, v=false)
{
	if (i<1 || i>3) return;
	var obj = {"seg": {}};
	if      (i===3) obj.seg.o3 = !(!v); //make sure it is bool
	else if (i===2) obj.seg.o2 = !(!v); //make sure it is bool
	else            obj.seg.o1 = !(!v); //make sure it is bool
	requestJson(obj);
}

function setLor(i)
{
	var obj = {"lor": i};
	requestJson(obj);
}

function setPreset(i)
{
	var obj = {"ps":i};
	if (!isPlaylist(i) && pJson && pJson[i] && (!pJson[i].win || pJson[i].win.indexOf("Please") <= 0)) {
		// we will send the complete preset content as to avoid delay introduced by
		// async nature of applyPreset() and having to read the preset from file system.
		obj = {"pd":i}; // use "pd" instead of "ps" to indicate that we are sending the preset content directly
		Object.assign(obj, pJson[i]);
		delete obj.ql; // no need for quick load
		delete obj.n;  // no need for name
	}
	if (isPlaylist(i)) obj.on = true; // force on
	showToast("Loading " + pName(i));
	requestJson(obj);
	// The preset may bring its own scene. Read it for the names and previews.
	if (gdSceneSupported()) setTimeout(()=>gdSceneFetch().catch(()=>{}), 600);
}

async function saveP(i,pl)
{
 if(!pl&&gId(`p${i}cstgl`).checked){try{await gdSaveLiveForPreset()}catch(e){showToast(e.message,true);return}}
	pI = parseInt(gId(`p${i}id`).value);
	if (!pI || pI < 1) pI = (i>0) ? i : getLowestUnusedP();
	if (pI > 250) {alert("Preset ID must be 250 or less."); return;}
	pN = gId(`p${i}txt`).value;
	if (pN == "") pN = (pl?"Playlist ":"Preset ") + pI;
	var obj = {};
	if (!gId(`p${i}cstgl`).checked) {
		var raw = gId(`p${i}api`).value;
		try {
			obj = JSON.parse(raw);
		} catch (e) {
			obj.win = raw;
			if (raw.length < 2) {
				gId(`p${i}warn`).innerHTML = "&#9888; Please enter your API command first";
				return;
			} else if (raw.indexOf('{') > -1) {
				gId(`p${i}warn`).innerHTML = "&#9888; Syntax error in custom JSON API command";
				return;
			} else if (raw.indexOf("Please") == 0) {
				gId(`p${i}warn`).innerHTML = "&#9888; Please refresh the page before modifying this preset";
				return;
			}
		}
		obj.o = true;
	} else {
		if (pl) {
			plJson[i].ps.forEach((_,idx) => {
				const trField = gId(`pl${i}tr${idx}`);
				if (trField) pleTr(i, idx, trField); // make sure transition time is not longer than duration
			});
			obj.playlist = plJson[i];
			obj.on = true;
			obj.o = true;
		} else {
			obj.ib = gId(`p${i}ibtgl`).checked;
			obj.sb = gId(`p${i}sbtgl`).checked;
			obj.sc = gId(`p${i}sbchk`).checked;
			if (gId(`p${i}lmp`) && gId(`p${i}lmp`).value!=="") obj.ledmap = parseInt(gId(`p${i}lmp`).value);
		}
	}
	if (gId(`p${i}bps`).checked) obj.bootps = pI;
	obj.psave = pI;
	obj.n = pN;
	var pQN = gId(`p${i}ql`).value;
	if (pQN.length > 0) obj.ql = pQN;

	showToast("Saving " + esc(pN) +" (" + pI + ")");
	requestJson(obj);
	if (obj.o) {
		pJson[pI] = obj;
		delete pJson[pI].psave;
		delete pJson[pI].o;
		delete pJson[pI].v;
		delete pJson[pI].time;
	} else {
		pJson[pI] = {"n":pN, "win":"Please refresh the page to see this newly saved command."};
		if (obj.win) pJson[pI].win = obj.win;
		if (obj.ql)  pJson[pI].ql = obj.ql;
	}
	populatePresets();
	resetPUtil();
	setTimeout(()=>{loadPresets();}, 750); // force reloading of presets
}

function testPl(i,bt) {
	if (bt.dataset.test == 1) {
		bt.dataset.test = 0;
		bt.innerHTML = "<i class='icons btn-icon'>&#xe139;</i>Test";
		stopPl();
		return;
	}
	bt.dataset.test = 1;
	bt.innerHTML = "<i class='icons btn-icon'>&#xe38f;</i>Stop";
	var obj = {};
	obj.playlist = plJson[i];
	obj.on = true;
	requestJson(obj);
}

function stopPl() {
	requestJson({playlist:{}})
}

function delP(i) {
	var bt = gId(`p${i}del`);
	if (bt.dataset.cnf == 1) {
		var obj = {"pdel": i};
		requestJson(obj);
		delete pJson[i];
		populatePresets();
		gId('putil').classList.add('staybot');
	} else {
		bt.style.color = "var(--c-r)";
		bt.innerHTML = "<i class='icons btn-icon'>&#xe037;</i>Delete!";
		bt.dataset.cnf = 1;
	}
}

function selectSlot(b)
{
	csel = b;
	var cd = gId('csl').children;
	for (let i of cd) i.setAttribute('aria-pressed',i===cd[b]);
	setPicker(rgbStr(cd[b].dataset));
	// force slider update on initial load (picker "color:change" not fired if black)
	if (cpick.color.value == 0) updatePSliders();
	gId('sliderW').value = parseInt(cd[b].dataset.w);
	updateTrail(gId('sliderW'));
	redrawPalPrev();
}

// set the color from a hex string. Used by quick color selectors
var lasth = 0;
function pC(col)
{
	if (col == "rnd") {
		col = {h: 0, s: 0, v: 100};
		col.s = Math.floor((Math.random() * 50) + 50);
		do {
			col.h = Math.floor(Math.random() * 360);
		} while (Math.abs(col.h - lasth) < 50);
		lasth = col.h;
	}
	setPicker(col);
	setColor(0);
}

function updatePSliders() {
	// update RGB sliders
	var col = cpick.color.rgb;
	gId('sliderR').value = col.r;
	gId('sliderG').value = col.g;
	gId('sliderB').value = col.b;

	// update hex field
	var str = cpick.color.hexString.substring(1);
	var w = hasWhite ? parseInt(gId("csl").children[csel].dataset.w) : 0;
	if (w > 0) str += w.toString(16).padStart(2,'0');
	if(d.activeElement!==gId('hexc')) gId('hexc').value = str.toUpperCase();
	gId('hexc').size = str.length;
	gId('hexw').style.setProperty('--swatch', cpick.color.hexString);

	// update HSV sliders
	var c;
	let h = cpick.color.hue;
	let s = cpick.color.saturation;
	let v = cpick.color.value;

	gId("sliderH").value = h;
	gId("sliderS").value = s;
	gId('sliderV').value = v;

	c = iro.Color.hsvToRgb({"h":h,"s":100,"v":100});
	gId("sliderS").nextElementSibling.style.backgroundImage = 'linear-gradient(90deg, #aaa -15%, rgb('+c.r+','+c.g+','+c.b+'))';

	c = iro.Color.hsvToRgb({"h":h,"s":s,"v":100});
	gId('sliderV').nextElementSibling.style.backgroundImage = 'linear-gradient(90deg, #000 -15%, rgb('+c.r+','+c.g+','+c.b+'))';

	// update Kelvin slider
	gId('sliderK').value = cpick.color.kelvin;
	gdReadouts();
}

function gdReadouts() {
	const units = {sliderH:'°',sliderS:'%',sliderV:'%',sliderK:' K'};
	for (const range of gId('tune').querySelectorAll('input')) {
		range.parentElement.parentElement.dataset.value = Math.round(range.value)+(units[range.id]||'');
	}
}

function segEnter(s) {
	if(event.keyCode == 13) setSeg(s);
}

function fromHex()
{
	const input = gId('hexc');
	let str = input.value.trim().replace(/^#/,'');
	if(!/^(?:[a-f0-9]{3}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(str)) {
		showToast('Enter a hex color like FF8800');
		input.select();
		return;
	}
	if(str.length===3)str = str.replace(/./g,'$&$&');
	gId('hexw').classList.remove('editing');
	input.blur();
	let w = hasWhite ? parseInt(str.slice(6),16)||0 : 0;
	gId('csl').children[csel].dataset.w = w;
	gId('sliderW').value = w;
	updateTrail(gId('sliderW'));
	setPicker('#'+str.slice(0,6));
	updatePSliders();
	setColor(2);
}

function setPicker(rgb) {
	var c = new iro.Color(rgb);
	if (c.value > 0) cpick.color.set(c);
	else cpick.color.setChannel('hsv', 'v', 0);
	updateTrail(gId('sliderR'));
	updateTrail(gId('sliderG'));
	updateTrail(gId('sliderB'));
}

function fromH()
{
	cpick.color.setChannel('hsv', 'h', gId('sliderH').value);
}

function fromS()
{
	cpick.color.setChannel('hsv', 's', gId('sliderS').value);
}

function fromV()
{
	cpick.color.setChannel('hsv', 'v', gId('sliderV').value);
}

function fromK()
{
	cpick.color.set({ kelvin: gId('sliderK').value });
}

function fromRgb()
{
	var r = gId('sliderR').value;
	var g = gId('sliderG').value;
	var b = gId('sliderB').value;
	setPicker(`rgb(${r},${g},${b})`);
	let cd = gId('csl').children[csel]; // color slots
	cd.dataset.r = r;
	cd.dataset.g = g;
	cd.dataset.b = b;
	setCSL(cd);
}

function fromW()
{
	let w = gId('sliderW');
	let cd = gId('csl').children[csel]; // color slots
	cd.dataset.w = w.value;
	setCSL(cd);
	updateTrail(w);
}

// sr 0: from RGB sliders, 1: from picker, 2: from hex
function setColor(sr)
{
	var cd = gId('csl').children[csel]; // color slots
	let cdd = cd.dataset;
	let w = parseInt(cdd.w), r = parseInt(cdd.r), g = parseInt(cdd.g), b = parseInt(cdd.b);
	if (sr == 1 && isRgbBlack(cdd)) cpick.color.setChannel('hsv', 'v', 100);
	if (sr != 2 && hasWhite) w = parseInt(gId('sliderW').value);
	var col = cpick.color.rgb;
	cdd.r = r = hasRGB ? col.r : w;
	cdd.g = g = hasRGB ? col.g : w;
	cdd.b = b = hasRGB ? col.b : w;
	cdd.w = w;
	setCSL(cd);
	var obj = {"seg": {"col": [[],[],[]]}};
	obj.seg.col[csel] = [r, g, b, w];
	requestJson(obj);
}

function setBalance(b)
{
	var obj = {"seg": {"cct": parseInt(b)}};
	requestJson(obj);
}

function rmtTgl(ip,i,e=window.event) {
	e.preventDefault();
	e.stopPropagation();
	fetch(`http://${ip}/win&T=2`, {
		method: 'get'
	})
	.then((r)=>{
		return r.text();
	})
	.then((t)=>{
		let c = (new window.DOMParser()).parseFromString(t, "text/xml");
		// perhaps just i.classList.toggle("off"); would be enough
		if (c.getElementsByTagName('ac')[0].textContent === "0") {
			i.classList.add("off");
		} else {
			i.classList.remove("off");
		}
	});
}

var hc = 0;
setInterval(()=>{
	if (!isInfo) return;
	hc+=18;
	if (hc>300) hc=0;
	if (hc>200)hc=306;
	if (hc==144) hc+=36;
	if (hc==108) hc+=18;
	gId('heart').style.color = `hsl(${hc}, 100%, 50%)`;
}, 910);


var cnfr = false;
function cnfReset()
{
	if (!cnfr) {
		var bt = gId('resetbtn');
		bt.style.color = "var(--c-r)";
		bt.innerHTML = "Confirm restart";
		cnfr = true; return;
	}
	window.location.href = getURL("/reset");
}

var cnfrS = false;
function rSegs()
{
	var bt = gId('rsbtn');
	if (!cnfrS) {
		bt.style.color = "var(--c-r)";
		bt.innerHTML = "Confirm reset";
		cnfrS = true; return;
	}
	cnfrS = false;
	bt.style.color = "var(--c-f)";
	bt.innerHTML = "Reset segments";
	requestJson({"rSeg": true}); // send reset segment request, calls makeAutoSegments() in firmware
}

function loadPalettesData() {
	return new Promise((resolve) => {
		if (palettesData) return resolve(); // already loaded
		var lsPalData = localStorage.getItem(gdK("wledPalx"));
		if (lsPalData) {
			try {
				var d = JSON.parse(lsPalData);
				if (d && d.vid == lastinfo.vid && d.pcount == lastinfo.palcount) {
					palettesData = d.p;
					redrawPalPrev();
					return resolve();
				}
			} catch (e) {}
		}

		palettesData = {};
		getPalettesData(0, () => {
			localStorage.setItem(gdK("wledPalx"), JSON.stringify({
				p: palettesData,
				vid: lastinfo.vid,
				pcount: lastinfo.palcount // total palette count, refresh cache if it changes
			}));
			redrawPalPrev();
			setTimeout(resolve, 99); // delay optional
		});
	});
}

function getPalettesData(page, callback, retry=0) {
	fetch(getURL(`/json/palx?page=${page}`), {method: 'get'})
	.then(res => res.ok ? res.json() : Promise.reject())
	.then(json => {
		palettesData = Object.assign({}, palettesData, json.p);
		if (page < json.m) setTimeout(()=>{ getPalettesData(page + 1, callback); }, 75);
		else callback();
	})
	.catch((error)=>{
		if (retry<5) {
			setTimeout(()=>{getPalettesData(page,callback,retry+1);}, 100);
		} else {
			showToast(error, true);
			callback();
		}
	});
}

/*
function hideModes(txt)
{
	for (let e of (gId('fxlist').querySelectorAll('.lstI')||[])) {
		let iT = e.querySelector('.lstIname').innerText;
		let f = false;
		if (txt==="2D") f = iT.indexOf("\u25A6") >= 0 && iT.indexOf("\u22EE") < 0; // 2D && !1D
		else f = iT.indexOf(txt) >= 0;
		if (f) e.classList.add('hide'); //else e.classList.remove('hide');
	}
}
*/
function search(field, listId = null) {
	field.nextElementSibling.style.display = (field.value !== '') ? 'block' : 'none';
	if (!listId) return;

	const search = field.value !== '';

	// restore default preset sorting if no search term is entered
	if (!search) {
		if (listId === 'pcont') { populatePresets(); return; }
		if (listId === 'pallist') {
			let id = parseInt(d.querySelector('#pallist input[name="palette"]:checked').value); // preserve selected palette
			populatePalettes();
			updateSelectedPalette(id);
			return;
		}
	}

	// clear filter if searching in fxlist
	if (listId === 'fxlist' && search) {
		gId("filters").querySelectorAll("input[type=checkbox]").forEach((e) => { e.checked = false; });
	}

	// do not search if filter is active
	if (gId("filters").querySelectorAll("input[type=checkbox]:checked").length) return;

	// filter list items but leave (Default & Solid) always visible
	const listItems = gId(listId).querySelectorAll('.lstI');
	listItems.forEach((listItem, i) => {
		if (listId !== 'pcont' && i === 0) return;
		const listItemName = listItem.querySelector('.lstIname').innerText.toUpperCase();
		const searchIndex = listItemName.indexOf(field.value.toUpperCase());
		if (searchIndex < 0) {
			listItem.dataset.searchIndex = Number.MAX_SAFE_INTEGER;
		} else {
			listItem.dataset.searchIndex = searchIndex;
		}
		listItem.style.display = (searchIndex < 0) && !listItem.classList.contains("selected") ? 'none' : '';
	});

	// sort list items by search index and name
	const sortedListItems = Array.from(listItems).sort((a, b) => {
		const aSearchIndex = parseInt(a.dataset.searchIndex);
		const bSearchIndex = parseInt(b.dataset.searchIndex);

		if (aSearchIndex !== bSearchIndex) {
			return aSearchIndex - bSearchIndex;
		}

		const aName = a.querySelector('.lstIname').innerText.toUpperCase();
		const bName = b.querySelector('.lstIname').innerText.toUpperCase();

		return aName.localeCompare(bName);
	});
	sortedListItems.forEach(item => {
		gId(listId).append(item);
	});

	// scroll to first search result
	const firstVisibleItem = sortedListItems.find(item => item.style.display !== 'none' && !item.classList.contains('sticky') && !item.classList.contains('selected'));
	if (firstVisibleItem && search) {
		firstVisibleItem.scrollIntoView({ behavior: "instant", block: "center" });
	}
}

function clean(clearButton) {
	clearButton.style.display = 'none';
	const inputField = clearButton.previousElementSibling;
	inputField.value = '';
	search(inputField, clearButton.parentElement.nextElementSibling.id);
}

function initFilters() {
	gId("filters").querySelectorAll("input[type=checkbox]").forEach((e) => { e.checked = false; });
}

function filterFocus(e) {
	const f = gId("filters");
	const c = !!f.querySelectorAll("input[type=checkbox]:checked").length;
	const h = f.offsetHeight;
	const sti = parseInt(getComputedStyle(d.documentElement).getPropertyValue('--sti'));
	if (e.type === "focus") {
		// compute sticky top (with delay for transition)
		if (!h) setTimeout(() => {
			sCol('--sti', (sti+f.offsetHeight) + "px"); // has an unpleasant consequence on palette offset
		}, 255);
		f.classList.remove('fade');	// immediately show (still has transition)
	}
	if (e.type === "blur") {
		setTimeout(() => {
			if (e.target === d.activeElement && d.hasFocus()) return;
			// do not hide if filter is active
			if (!c) {
				// compute sticky top
				sCol('--sti', (sti-h) + "px"); // has an unpleasant consequence on palette offset
				f.classList.add('fade');
			}
		}, 255);	// wait with hiding
	}
}

function filterFx() {
	const inputField = gId('fxFind').children[0];
	inputField.value = '';
	inputField.focus();
	clean(inputField.nextElementSibling);
	gId("fxlist").querySelectorAll('.lstI').forEach((listItem, i) => {
		const listItemName = listItem.querySelector('.lstIname').innerText;
		let hide = false;
		gId("filters").querySelectorAll("input[type=checkbox]").forEach((e) => { if (e.checked && !listItemName.includes(e.dataset.flt)) hide = i > 0 /*true*/; });
		listItem.style.display = hide && !listItem.classList.contains("selected") ? 'none' : '';
	});
}

function preventBlur(e) {
	if (e.target === gId("fxFind").children[0] || e.target === gId("filters")) return;
	e.preventDefault();
}

// make sure "dur" and "transition" are arrays with at least the length of "ps"
function formatArr(pl) {
	var l = pl.ps.length;
	if (!Array.isArray(pl.dur)) {
		var v = pl.dur;
		if (isNaN(v)) v = 100;
		pl.dur = [v];
	}
	var l2 = pl.dur.length;
	if (l2 < l)
	{
		for (var i = 0; i < l - l2; i++)
			pl.dur.push(pl.dur[l2-1]);
	}

	if (!Array.isArray(pl.transition)) {
		var v = pl.transition;
		if (isNaN(v)) v = tr;
		pl.transition = [v];
	}
	var l2 = pl.transition.length;
	if (l2 < l)
	{
		for (var i = 0; i < l - l2; i++)
			pl.transition.push(pl.transition[l2-1]);
	}
}

function expand(i)
{
	var seg = i<100 ? gId('seg' +i) : gId(`p${i-100}o`);
	let ps = gId("pcont").children; // preset wrapper
	if (i>100) for (let p of ps) { p.classList.remove('selected'); if (p!==seg) p.classList.remove('expanded'); } // collapse all other presets & remove selected

	seg.classList.toggle('expanded');

	// presets
	if (i >= 100) {
		var p = i-100;
		if (seg.classList.contains('expanded')) {
			if (isPlaylist(p)) {
				plJson[p] = pJson[p].playlist;
				// make sure all keys are present in plJson[p]
				formatArr(plJson[p]);
				if (isNaN(plJson[p].repeat)) plJson[p].repeat = 0;
				if (!plJson[p].r) plJson[p].r = false;
				if (isNaN(plJson[p].end)) plJson[p].end = 0;
				gId('seg' +i).innerHTML = makeP(p,true);
				refreshPlE(p);
			} else {
				gId('seg' +i).innerHTML = makeP(p);
			}
			var papi = papiVal(p);
			gId(`p${p}api`).value = papi;
			if (papi.indexOf("Please") == 0) gId(`p${p}cstgl`).checked = false;
			tglCs(p);
			gId('putil').classList.remove('staybot');
		} else {
			updatePA();
			gId('seg' +i).innerHTML = "";
			gId('putil').classList.add('staybot');
		}
	}

	seg.scrollIntoView({
		behavior: 'smooth',
		block: 'center'
	});
}

// sliding UI
const _C = d.querySelector('.container'), N = 4;

let iSlide = 0, x0 = null, scrollS = 0, locked = false;

function unify(e) {	return e.changedTouches ? e.changedTouches[0] : e; }


function lock(e) {
	locked = false;
	if(pcMode || simplifiedUI || e.target.closest('.noslide, input, button, select, #gsView, #gsCards')) return;
	x0 = unify(e).clientX;
	scrollS = gEBCN('tabcontent')[iSlide].scrollTop;
	locked = true;
}

function move(e) {
	if(!locked) return;
	locked = false;
	const delta = x0 - unify(e).clientX;
	const to = iSlide + Math.sign(delta);
	if(to>=0 && to<=N && Math.abs(delta)>wW*.15 && gEBCN('tabcontent')[iSlide].scrollTop===scrollS)
		openTab(to);
}

function size() {
	wW = window.innerWidth;
	pcMode = wW>=1200 && pcModeA && !simplifiedUI;
	if(!gdCompactOK()) d.body.classList.remove('gdCompact');
	d.body.classList.toggle('gdWide',pcMode);
	d.body.classList.toggle('simple',simplifiedUI);
	_C.style.setProperty('--n',pcMode || simplifiedUI ? 1 : N);
	_C.style.setProperty('--i',pcMode || simplifiedUI ? 0 : iSlide);
	const h = gId('top').offsetHeight + gId('devBanner').offsetHeight;
	sCol('--th',h+'px');
	sCol('--bh',wW>=900 || simplifiedUI ? '0px':gId('bot').offsetHeight+'px');
	if(cpick) {
		const width = gId('wheelCard').clientWidth;
		const wheel = Math.min(width-(pcMode || wW<800 ? 42 : 68), wW<800 ? 274 : 320, Math.max(215,window.innerHeight*.355));
		if(wheel>0 && Math.round(wheel)!==lastw) cpick.resize(lastw=Math.round(wheel));
	}
	updateTablinks(gId('gdPanel').firstChild?4:iSlide);
}

// Shrink the controller card to one row as soon as the open tab's content starts moving under it,
// and restore it at the top. The card shrinks from the bottom and the content follows, so nothing
// is hidden behind the card before it collapses. Only when the tab still scrolls with the smaller
// card: otherwise the scroll position would drop back to the top and the card flip back and forth.
function gdCompactOK() {
	return !simplifiedUI && !gId('gdPanel').firstChild;
}
function gdCompact(e) {
	const t = e && e.target, b = d.body.classList;
	const tab = t && t.classList && t.classList.contains('tabcontent') ? t : gEBCN('tabcontent')[iSlide];
	if(!tab) return;
	const was = b.contains('gdCompact');
	// Height the card gives up: it shrinks to the compact row (62 px on phones, 76 px wider).
	const shrink = gId('top').offsetHeight - (wW<800 ? 62 : 76);
	// Wide layout: the panels scroll separately; stay compact while any of them is scrolled.
	const down = pcMode ? [...gEBCN('tabcontent')].some(x=>x.scrollTop>0) : tab.scrollTop>0;
	const on = gdCompactOK() && (was ? down : tab.scrollTop>4 && tab.scrollHeight-tab.clientHeight>shrink+16);
	if(on===was) return;
	b.toggle('gdCompact',on);
	size();
}

function togglePcMode() {
	pcModeA = !pcModeA;
	localStorage.setItem('gdWide',pcModeA);
	size();
	gdThemeRow();
}

function mergeDeep(target, ...sources)
{
	if (!sources.length) return target;
	const source = sources.shift();

	if (isObj(target) && isObj(source)) {
		for (const key in source) {
			if (isObj(source[key])) {
				if (!target[key]) Object.assign(target, { [key]: {} });
				mergeDeep(target[key], source[key]);
			} else {
				Object.assign(target, { [key]: source[key] });
			}
		}
	}
	return mergeDeep(target, ...sources);
}

function tooltip(cont=null)
{
	d.querySelectorAll((cont?cont+" ":"")+"[title]").forEach((element)=>{
		element.addEventListener("pointerover", ()=>{
			// save title
			element.setAttribute("data-title", element.getAttribute("title"));
			const tooltip = d.createElement("span");
			tooltip.className = "tooltip";
			tooltip.textContent = element.getAttribute("title");

			// prevent default title popup
			element.removeAttribute("title");

			let { top, left, width } = element.getBoundingClientRect();

			d.body.appendChild(tooltip);

			const { offsetHeight, offsetWidth } = tooltip;

			const offset = element.classList.contains("sliderwrap") ? 4 : 10;
			top -= offsetHeight + offset;
			left += (width - offsetWidth) / 2;

			tooltip.style.top = top + "px";
			tooltip.style.left = left + "px";
			tooltip.classList.add("visible");
		});

		element.addEventListener("pointerout", ()=>{
			d.querySelectorAll('.tooltip').forEach((tooltip)=>{
				tooltip.classList.remove("visible");
				d.body.removeChild(tooltip);
			});
			// restore title
			element.setAttribute("title", element.getAttribute("data-title"));
		});
	});
};

// AI: below section was generated by an AI
// Effect and palette pickers: a button shows the current choice and opens a searchable sheet.
// The original search field and list are moved into the sheet, not copied, so selection,
// search and filters keep working through their existing IDs.
var pickers = [];
function makePicker(id, wrap, els, title) {
	const btn = d.createElement('button'), dlg = d.createElement('dialog'), head = d.createElement('div'), x = d.createElement('button');
	btn.id = id; btn.type = 'button'; btn.className = 'btn pick';
	btn.setAttribute('aria-haspopup', 'dialog');
	btn.innerHTML = '<span class="pickn">Loading…</span><span class="pickp"></span>';
	dlg.className = 'sheet'; dlg.setAttribute('aria-label', title);
	head.className = 'sheeth'; head.textContent = title;
	x.type = 'button'; x.className = 'btn btn-xs'; x.setAttribute('aria-label', 'Close');
	x.innerHTML = '<i class="icons rot45">&#xe18a;</i>';
	head.append(x);
	dlg.append(head, ...els);
	wrap.append(btn);
	d.body.append(dlg);
	btn.onclick = () => {
		dlg.showModal();
		const sel = dlg.querySelector('.lstI.selected');
		if (sel) {
			sel.scrollIntoView({block: 'center'});
			sel.querySelector('input')?.focus({preventScroll: true}); // avoid opening the phone keyboard
		}
	};
	x.onclick = () => dlg.close();
	dlg.onclick = (e) => { // tap on the backdrop closes the sheet
		const r = dlg.getBoundingClientRect();
		if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
	};
	dlg.onclose = () => { // reset any search so the next opening shows the full list
		const c = dlg.querySelector('.clear-icon');
		if (c && c.previousElementSibling.value) clean(c);
		btn.focus({preventScroll: true});
	};
	pickers.push([wrap, els, btn, dlg]);
}
function initPickers() {
	gdInit();
	gsInit();
	gdNavInit();
	gdNodesInit();
	scInit();
	makePicker('palpick', gId('palw'), [...gId('palw').children], 'Palettes');
}
// put the lists back in place, used before switching to the simple UI
function dropPickers() {
	for (const [wrap, els, btn, dlg] of pickers) {
		wrap.append(...els);
		btn.remove();
		dlg.remove();
	}
	pickers = [];
}
function setPick(id, name, preview = '') {
	const b = gId(id);
	if (!b) return;
	b.firstChild.textContent = name;
	b.lastChild.style.cssText = preview || '';
}
function closePicks() {
	for (const p of pickers) if (p[3].open) p[3].close();
}
// AI: end

// Transforms the default UI into the simple UI
function simplifyUI() {
	// Create dropdown dialog
	function createDropdown(id, buttonText, dialogElements = null) {
		// Create dropdown dialog
		const dialog = d.createElement("dialog");
		// Move every dialogElement to the dropdown dialog or if none are given, move all children of the element with the given id
		if (dialogElements) {
			dialogElements.forEach((e) => {
				dialog.appendChild(e);
			});
		} else {
			while (gId(id).firstChild) {
				dialog.appendChild(gId(id).firstChild);
			}
		}

		// Create button for the dropdown
		const btn = d.createElement("button");
		btn.id = id + "btn";
		btn.classList.add("btn");
		btn.innerText = buttonText;
		function toggleDialog(e) {
			if (e.target != btn && e.target != dialog) return;
			if (dialog.open) {
				dialog.close();
				return;
			}
			// Prevent autofocus on dialog open
			dialog.inert = true;
			dialog.showModal();
			dialog.inert = false;
			clean(dialog.firstElementChild.children[1]);
			dialog.scrollTop = 0;
		};
		btn.addEventListener("click", toggleDialog);
		dialog.addEventListener("click", toggleDialog);

		// Add the dialog and button to the element with the given id
		gId(id).append(btn);
		gId(id).append(dialog);
	}

	// Check if the UI was already simplified
	if (gId("Colors").classList.contains("simplified")) return;
	gdSimple();
	dropPickers(); // the simple UI builds its own dialogs from the same lists

	// Disable PC Mode as it does not exist in simple UI
	if (pcMode) size();
	_C.style.width = '100%'
	_C.style.setProperty('--n', 1);

	gId("Colors").classList.add("simplified");
	// Keep the device's compact selectors below the color card.
	gId("Colors").append(gId("segcont"));
	gId("Colors").append(gId("pql"));

	// Create dropdown for palette list
	createDropdown("palw", "Change palette");
	createDropdown("fx", "Change effect", [gId("fxFind"), gId("fxlist")]);

	// Hide palette label
	gId("pall").style.display = "none";
	gId("Colors").append(gId("palw"),gId("fx"),gId("sliders"));
	// Hide effect label
	gId("modeLabel").style.display = "none";

	// Hide buttons in top bar
	gId("buttonNl").style.display = "none";
	gId("buttonSync").style.display = "none";
	gId("buttonSr").style.display = "none";


	// Hide bottom bar
	gId("bot").style.display = "none";
    gId("gdJump").style.display = "block";
	d.documentElement.style.setProperty('--bh', '0px');

	// Hide other tabs
	gId("Effects").style.display = "none";
	gId("Segments").style.display = "none";
	gId("Presets").style.display = "none";

	// Hide filter options
	gId("filters").style.display = "none";

	// Hide buttons for pixel art and custom palettes (add / delete)
	gId("btns").style.display = "none";
	size();
}

size();

window.addEventListener('resize', size, true);
_C.addEventListener('scroll', gdCompact, {capture:true, passive:true});
window.addEventListener('hashchange', handleLocationHash);


_C.addEventListener('touchstart', lock, false);


_C.addEventListener('touchend', move, false);

// AI: GlowDeck library. Previews are illustrative and never send device commands.
function gdList(key) {
 try {return JSON.parse(localStorage.getItem(gdK('gd'+key))||'[]')} catch {return []}
}
function gdStore(key,a) {
 try {localStorage.setItem(gdK('gd'+key),JSON.stringify(a))} catch {showToast('Storage unavailable')}
}
function gdInit(){
 let sheet=d.createElement('dialog');
 sheet.id='gdAdjust';sheet.className='sheet';
 sheet.innerHTML='<div class="sheeth"><span id="gdAdjustT"></span><span class="gdSheetBtns"><button class="btn gdChange" type="button">Change effect</button><button class="btn" type="button" onclick="this.closest(\'dialog\').close()">Done</button></span></div>';
 sheet.setAttribute('aria-labelledby','gdAdjustT');
 let none=d.createElement('p');none.className='gdNoSet';none.hidden=true;
 sheet.append(gId('sliders'),none);d.body.append(sheet);
 // On Effects it docks over the bottom of the list, which keeps scrolling and tapping. Opened
 // from Colors it is a modal sheet: the current effect's controls without leaving the tab.
 sheet.addEventListener('close',()=>{sheet.classList.remove('gdModal');gdDock()});
 sheet.querySelector('.gdChange').onclick=gdChangeFx;
 gdBackdropClose(sheet);
 d.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet.open)sheet.close()});
 gId('fx').classList.add('library');
 gId('gdCats').onclick=e=>{const b=e.target.closest('[data-c]');if(b)gdPick(b.dataset.c)};
 gId('gdGrid').addEventListener('click',e=>{
  const more=e.target.closest('.gdMore'),arrow=e.target.closest('.gdArrow');
  if(more)gdPick(more.dataset.c);
  if(e.target.closest('[data-ar]'))requestJson({AudioReactive:{on:true}});
  if(arrow){const row=arrow.closest('.gdSec').querySelector('.gdRow');row.scrollBy({left:arrow.dataset.d*row.clientWidth*.85,behavior:gdMotion.matches?'auto':'smooth'})}
 });
 gdRender();
}
// AI: quick preset row under brightness (quick-load presets, otherwise the first 12)
function gdQP(ids){
 let r=gId('gdQP'),more=ids.length>12;ids=ids.slice(0,12);
 r.innerHTML=ids.map(i=>`<button data-p="${i}" onclick="setPreset(${i})">${gdPresetSwatch(i)}${pName(i)}</button>`).join('')+
  (more?'<button class="gdQPmore" onclick="openTab(3)">All presets</button>':'');
 r.hidden=!ids.length;updatePA();size();
 gdQPInit();requestAnimationFrame(gdQPEdges);
}
// The row scrolls sideways: faded edges show there is more, arrows scroll it where there is a
// mouse, and a vertical wheel over it scrolls it until it reaches an end.
function gdQPEdges(){
 const r=gId('gdQP'),w=gId('gdQPw');
 if(!r||!w)return;
 const max=r.scrollWidth-r.clientWidth;
 w.toggleAttribute('data-l',max>2&&r.scrollLeft>2);
 w.toggleAttribute('data-r',max>2&&r.scrollLeft<max-2);
}
function gdQPInit(){
 const r=gId('gdQP'),w=gId('gdQPw');
 if(!w||w.dataset.init)return;
 w.dataset.init=1;
 r.addEventListener('scroll',gdQPEdges,{passive:true});
 if(window.ResizeObserver)new ResizeObserver(gdQPEdges).observe(r);
 const smooth=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 w.querySelectorAll('.gdQPa').forEach(a=>a.onclick=()=>r.scrollBy({left:a.dataset.d*r.clientWidth*.8,behavior:smooth()}));
 r.addEventListener('wheel',e=>{
  const max=r.scrollWidth-r.clientWidth;
  if(max<=0||e.ctrlKey||Math.abs(e.deltaY)<=Math.abs(e.deltaX))return;
  if((e.deltaY<0&&r.scrollLeft<=0)||(e.deltaY>0&&r.scrollLeft>=max-1))return;
  e.preventDefault();
  r.scrollLeft+=e.deltaY*(e.deltaMode===1?32:1);
 },{passive:false});
}
// Keep the loaded preset's chip in view.
function gdQPShow(b){
 const r=gId('gdQP');
 if(!b||r.scrollWidth<=r.clientWidth)return;
 const a=b.offsetLeft-r.offsetLeft,left=r.scrollLeft;
 if(a<left||a+b.offsetWidth>left+r.clientWidth)r.scrollTo({left:a-(r.clientWidth-b.offsetWidth)/2});
}
function gdDock(){
 let s=gId('gdAdjust');gId('Effects').style.paddingBottom=s&&s.open&&!s.classList.contains('gdModal')?s.offsetHeight+'px':'';
}
// A tap on a modal sheet's backdrop closes it.
function gdBackdropClose(dlg){
 dlg.addEventListener('click',e=>{
  if(e.target!==dlg)return;
  const r=dlg.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close();
 });
}
// Colors → Effect: the playing effect's name and only the sliders and options it uses.
function gdOpenFx(){
 if(selectedFx===232)return gdSceneOpen();
 const sheet=gId('gdAdjust');
 if(!sheet)return openTab(1);
 if(sheet.open)sheet.close();
 gdFxSheet();
 sheet.classList.add('gdModal');
 sheet.showModal();
 sheet.querySelector('.gdChange').focus({preventScroll:true});
}
function gdFxSheet(){
 const sheet=gId('gdAdjust');
 if(!sheet)return;
 const name=gsFx(selectedFx),used=gId('sliders').querySelectorAll('.slider:not(.hide),#fxopt:not(.fade) .ochkl:not(.hide)').length;
 gId('gdAdjustT').textContent=name;
 const none=sheet.querySelector('.gdNoSet');
 none.hidden=!!used;
 none.textContent=name+' has no settings to adjust.';
}
// From the sheet to the full library, scrolled to the playing effect.
function gdChangeFx(){
 gId('gdAdjust').close();
 gId('gdSearch').value='';gdCat='';gdRender();
 openTab(1);
 requestAnimationFrame(()=>gId('gdGrid').querySelector(`[data-fx="${selectedFx}"]`)?.scrollIntoView({block:'center',inline:'center'}));
}
// Colors → Segments: which segments the Colors and Effects controls change, and their power.
// Layout changes stay on the Segments tab.
function gdSegSheet(){
 let dlg=gId('gdSegs');
 if(!dlg){
  dlg=d.createElement('dialog');
  dlg.id='gdSegs';dlg.className='sheet';dlg.setAttribute('aria-labelledby','gdSegsT');
  dlg.innerHTML='<div class="sheeth"><span id="gdSegsT">Segments</span><button class="btn btn-xs" type="button" aria-label="Close"><i class="icons rot45">&#xe18a;</i></button></div>'+
   '<p class="gdSegHelp">Colors and effects change the ticked segments.</p><div id="gdSegList"></div>'+
   '<div class="gdSegFoot"><button class="btn" type="button" data-a="all">Select all</button><button class="btn" type="button" data-a="edit">Edit segments</button></div>';
  d.body.append(dlg);
  dlg.querySelector('.sheeth .btn').onclick=()=>dlg.close();
  dlg.querySelector('[data-a=all]').onclick=()=>gdSegPick(gdSegLive().map(g=>g.id));
  dlg.querySelector('[data-a=edit]').onclick=()=>{dlg.close();openTab(2)};
  gdBackdropClose(dlg);
 }
 gdSegRender();
 dlg.showModal();
}
// Colors → Save as preset: name what is showing now and save it without leaving the tab.
// With a preset loaded it can also update that preset.
function gdFreeP(){for(let i=1;i<=250;i++)if(!pJson[i])return i;return 0}
function gdSaveSheet(){
 let dlg=gId('gdSave');
 if(!dlg){
  dlg=d.createElement('dialog');
  dlg.id='gdSave';dlg.className='sheet';dlg.setAttribute('aria-labelledby','gdSaveT');
  dlg.innerHTML='<form id="gdSaveF" novalidate><div class="sheeth"><span id="gdSaveT">Save preset</span><button class="btn btn-xs" type="button" data-x aria-label="Close"><i class="icons rot45">&#xe18a;</i></button></div>'+
   '<div id="gdSaveLook"></div>'+
   '<div id="gdSaveMode" role="radiogroup" aria-label="Save as"><label><input type="radio" name="gdSaveMode" value="new" checked><span>New preset</span></label><label><input type="radio" name="gdSaveMode" value="update"><span>Update <b></b></span></label></div>'+
   '<label class="gdSaveLbl" for="gdSaveN">Name</label><input id="gdSaveN" type="text" maxlength="32" autocomplete="off" enterkeyhint="done">'+
   '<p id="gdSaveWarn" role="status"></p>'+
   '<label class="gdSaveOpt" id="gdSaveQLw"><input type="checkbox" id="gdSaveQL"><span>Show in the quick presets row</span></label>'+
   '<details class="gdSaveMore"><summary>More options</summary>'+
   '<label class="gdSaveOpt"><input type="checkbox" id="gdSaveBri" checked><span>Include brightness</span></label>'+
   '<label class="gdSaveOpt"><input type="checkbox" id="gdSaveSb" checked><span>Save segment layout</span></label>'+
   '<label class="gdSaveOpt"><input type="checkbox" id="gdSaveBoot"><span>Apply when the controller starts</span></label></details>'+
   '<div class="gdSegFoot"><button class="btn" type="button" data-x>Cancel</button><button class="btn gdSaveGo" type="submit">Save</button></div></form>';
  d.body.append(dlg);
  dlg.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>dlg.close());
  dlg.querySelectorAll('[name=gdSaveMode]').forEach(r=>r.onchange=()=>gdSaveMode(true));
  gId('gdSaveN').oninput=gdSaveCheck;
  gId('gdSaveF').onsubmit=e=>{e.preventDefault();gdSavePreset()};
  gdBackdropClose(dlg);
 }
 const cur=gdSaveCur();
 gId('gdSaveMode').hidden=!cur;
 dlg.querySelector('[value=new]').checked=true;
 if(cur)dlg.querySelector('#gdSaveMode b').textContent=pName(cur);
 gId('gdSaveLook').innerHTML=gdSegsLook(gdSegLive())||'';
 gdSaveMode(true);
 dlg.showModal();
 const n=gId('gdSaveN');n.focus();n.select();
}
// The loaded preset, if it is a plain preset that can be updated.
function gdSaveCur(){return currentPreset>0&&isObj(pJson[currentPreset])&&!isPlaylist(currentPreset)?currentPreset:0}
function gdSaveUpd(){return !!gId('gdSave')?.querySelector('[value=update]:checked')&&gdSaveCur()}
function gdSaveMode(reset){
 const id=gdSaveUpd(),n=gId('gdSaveN');
 if(reset){
  if(id)n.value=pName(id);
  else{
   // The effect's name, numbered if a preset already has it.
   const base=(selectedFx===232&&gdSceneAt(+gId('sliderC3').value)?.name)||gsFx(selectedFx)||'Preset',names=new Set(Object.values(pJson).map(p=>(p?.n||'').toLowerCase()));
   let name=base,k=2;
   while(names.has(name.toLowerCase()))name=base+' '+k++;
   n.value=name;
  }
  // The quick row shows quick-load presets once any are set; otherwise it shows all presets.
  gId('gdSaveQLw').hidden=!pQL.length;
  gId('gdSaveQL').checked=id?!!pJson[id].ql:true;
  gId('gdSaveBoot').checked=!!id&&lastinfo.leds?.bootps==id;
 }
 gdSaveCheck();
}
function gdSaveCheck(){
 const id=gdSaveUpd(),name=gId('gdSaveN').value.trim(),w=gId('gdSaveWarn'),go=gId('gdSave').querySelector('.gdSaveGo');
 const same=!id&&name&&Object.entries(pJson).find(([k,p])=>+k>0&&(p?.n||'').toLowerCase()===name.toLowerCase());
 let msg='';
 if(!id&&!gdFreeP())msg='All 250 preset slots are in use. Update a preset or delete one on the Presets tab.';
 else if(same)msg='You already have a preset named “'+name+'”. This saves another one.';
 w.textContent=msg;w.hidden=!msg;
 go.textContent=id?'Update':'Save';
 go.disabled=!id&&!gdFreeP();
}
async function gdSavePreset(){
 const upd=gdSaveUpd(),id=upd||gdFreeP(),n=gId('gdSaveN');
 if(!id)return;
 const name=n.value.trim()||'Preset '+id;
 const go=gId('gdSave').querySelector('.gdSaveGo');if(go.disabled)return;
 go.disabled=true;
 try{await gdSaveLiveForPreset()}catch(e){gId('gdSaveWarn').hidden=false;gId('gdSaveWarn').textContent=e.message;go.disabled=false;return}
 go.disabled=false;
 const obj={psave:id,n:name,ib:gId('gdSaveBri').checked,sb:gId('gdSaveSb').checked};
 if(!gId('gdSaveQLw').hidden&&gId('gdSaveQL').checked)obj.ql=upd&&pJson[id].ql||Array.from(name).slice(0,2).join('');
 if(gId('gdSaveBoot').checked)obj.bootps=id;
 else if(lastinfo.leds?.bootps==id)obj.bootps=0;
 requestJson(obj);
 // Show it right away; the reload below replaces this with what the controller saved.
 pJson[id]={n:name,...(obj.ql?{ql:obj.ql}:{}),on:isOn,bri:gId('sliderBri').value,seg:gdSegLive().map(s=>({...s}))};
 gId('gdSave').close();
 showToast((upd?'Updated “':'Saved “')+esc(name)+'”');
 populatePresets();
 setTimeout(loadPresets,750);
}
function gdSegLive(){return (gs.live||[]).filter(g=>g.stop>g.start)}
function gdSegPick(ids){
 const segs=gdSegLive();
 if(!ids.length){showToast('Keep at least one segment selected');gdSegRender();return}
 requestJson({mainseg:ids[0],seg:segs.map(g=>({id:g.id,sel:ids.includes(g.id)}))});
}
function gdSegRender(){
 const dlg=gId('gdSegs');
 if(!dlg)return;
 const list=gId('gdSegList'),segs=gdSegLive();
 list.replaceChildren();
 for(const g of segs){
  const row=d.createElement('div'),label=d.createElement('label'),box=d.createElement('input'),sw=d.createElement('span'),text=d.createElement('span'),pw=d.createElement('button');
  row.className='gdSegRow';
  box.type='checkbox';box.checked=!!g.sel;
  box.onchange=()=>gdSegPick([...list.querySelectorAll('input')].map((b,i)=>b.checked?segs[i].id:-1).filter(i=>i>=0));
  const c=g.col?.[0]||[0,0,0];
  sw.className='gdSegSw';sw.style.background=`rgb(${c[0]},${c[1]},${c[2]})`;
  const name=g.n||'Segment '+g.id;
  text.innerHTML='<b></b><small></small>';
  text.firstChild.textContent=name;
  text.lastChild.textContent='LEDs '+g.start+'–'+(g.stop-1)+' · '+gsFx(g.fx);
  label.append(box,sw,text);
  pw.type='button';pw.className='gdSegPw'+(g.on?' act':'');
  pw.setAttribute('aria-pressed',!!g.on);pw.setAttribute('aria-label','Power '+name);
  pw.innerHTML='<i class="icons">&#xe08f;</i>';
  pw.onclick=()=>requestJson({seg:{id:g.id,on:!g.on}});
  row.append(label,pw);
  list.append(row);
 }
 if(!segs.length)list.textContent='No segments on this controller.';
}
function gdSimple(){
 gId('fx').classList.remove('library');
 gId('Effects').append(gId('sliders'));
 gId('gdAdjust')?.remove();
}
let gdKey,gdCat='',gdSound;
// Effect families. An effect goes in the first family that matches its flags or name; sections
// are shown in GD_SECTIONS order.
const GD_CATS=[
 ['layered','Layered',n=>/^Layered /i.test(n)],
 ['architectural','Architectural',n=>/^Architectural /i.test(n)],
 ['audio','Sound reactive',(n,f)=>/[vf]/.test(f)],
 ['matrix','Matrix',(n,f)=>f.includes('2')&&!f.includes('1')],
 ['rainbow','Rainbow & palette',n=>/rainbow|colorloop|pride|palette|colorwaves|colorful|bpm|gradient/i.test(n)],
 ['sparkle','Sparkle',n=>/twinkl|spark|glitter|star|fairy|shimmer|popcorn|firework|ripple|dissolve/i.test(n)],
 ['nature','Fire & nature',n=>/fire|lake|ocean|aurora|pacifica|meteor|sunrise|rain|lightning|candle|drip|cloud|plasma|flow|noise|perlin|lava/i.test(n)],
 ['flash','Flash & signal',n=>/blink|strobe|heartbeat|police|traffic|morse|halloween|tv sim/i.test(n)],
 ['motion','Motion',n=>/chase|scan|wipe|run|sweep|comet|wave|railway|ball|sinelon|juggle|tetrix|loading|percent|dots|stream|lighthouse|android|pacman|icu|spots|hourglass|spray|balance|washing|saw|theater|chunchun|oscillate|phased|sine|shadows|bounc/i.test(n)],
 ['ambient','Calm',n=>/fade|breathe|solid|blend|slow|smooth|random colors|dynamic/i.test(n)],
 ['other','More',()=>true]];
const GD_SECTIONS=['rainbow','architectural','layered','nature','sparkle','motion','flash','ambient','audio','matrix','other'];
const GD_ICON={
 audio:'<svg viewBox="0 0 24 24"><path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/></svg>',
 pal:'<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1-.8-1.3-.8-2.2 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3Z"/><path d="M7.5 11.5h.01M10 7.5h.01M15 7.5h.01" stroke-width="3"/></svg>',
 d2:'<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4zM4 12h16M12 4v16"/></svg>',
 prev:'<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>',
 next:'<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>'};
// What an effect uses, from WLED's effect metadata (sliders;colors;palette;flags;defaults).
// No metadata means WLED's defaults: two sliders, three colors and the palette.
function gdCaps(id){
 if(id==0)return {cols:1,pal:false,audio:'',d2:false};
 const fd=Array.isArray(fxdata)&&fxdata[id]||'',o=fd?fd.split(';'):[],flags=o[3]||'',pa=(o[2]||'').split(',')[0];
 return {cols:fd?(o[1]||'').split(',').filter(Boolean).length:3,pal:!fd||(pa!==''&&isNaN(pa)),
  audio:flags.includes('f')?'frequency':flags.includes('v')?'volume':'',d2:isM&&flags.includes('2')};
}
function gdFamily(name,flags){return GD_CATS.find(c=>c[2](name,flags))[0]}
function gdCaption(c){
 return [c.audio&&'Reacts to sound ('+c.audio+')',c.pal&&'Uses a palette',c.cols&&'Uses '+c.cols+' color'+(c.cols>1?'s':''),c.d2&&'2D'].filter(Boolean);
}
function gdBadges(c){
 const b=[];
 if(c.audio)b.push('<span class="gdB gdBa">'+GD_ICON.audio+'</span>');
 if(c.pal)b.push('<span class="gdB">'+GD_ICON.pal+'</span>');
 if(c.cols)b.push('<span class="gdB gdBc">'+'<i></i>'.repeat(c.cols)+'</span>');
 if(c.d2)b.push('<span class="gdB">'+GD_ICON.d2+'</span>');
 return '<span class="gdBadges" aria-hidden="true">'+b.join('')+'</span>';
}
function gdPick(c){gdCat=c;gId('gdSearch').value='';gdRender();gId('gdCats').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'});gId('Effects').scrollTop=0}
function gdRender(){
 gId('gdSceneLaunch').hidden=!gdSceneSupported();
 const importLaunch=gId('gdSceneImportLaunch');if(importLaunch)importLaunch.hidden=!gdSceneSupported();
 const holidays=gId('gdHolidayLaunch');if(holidays)holidays.hidden=!gdHolidaySupported();
 if(gdSceneSupported())gdSceneCatalog();
 let grid=gId('gdGrid'),q=gId('gdSearch').value.trim().toLowerCase();
 let fav=gdList('fav'),recent=gdList('recent');
 let rows=Array.from(gId('fxlist').querySelectorAll('.lstI[data-id]:not(.hide)'));
 let key=JSON.stringify([gdCat,q,fav,recent,gdSound,isM,rows.map(r=>r.dataset.id)]);
 if(key!==gdKey){
 gdKey=key;gdObserver.disconnect();gdVisible.clear();grid.replaceChildren();
 // Every listed effect once, with its family and capabilities.
 let all=[];
 for(let r of rows){
  let id=+r.dataset.id,name=r.querySelector('.lstIname').textContent.replace(/[🎨•⋮▦♪♫]/gu,'').trim();
  if(!name||name==='-'||name.includes('RSVD')||name.startsWith('Legacy alias:'))continue;
  let caps=gdCaps(id);
  all.push({id,name,caps,cat:gdFamily(name,(r.dataset.opt||'').split(';')[3]||'')});
 }
 let byId=new Map(all.map(e=>[e.id,e]));
 let favs=fav.map(i=>byId.get(i)).filter(Boolean),recents=recent.map(i=>byId.get(i)).filter(Boolean);
 let count=c=>all.filter(e=>e.cat===c).length;
 // Category chips: All, the lists you made, then every family with effects in it.
 let chips=[['','All'],['fav','Favorites'],['recent','Recent'],...GD_SECTIONS.filter(count).map(c=>GD_CATS.find(x=>x[0]===c))];
 if(gdCat&&!chips.some(c=>c[0]===gdCat))gdCat='';
 gId('gdCats').innerHTML=chips.map(c=>`<button type="button" data-c="${c[0]}" aria-pressed="${c[0]===(q?'':gdCat)}">${c[0]==='fav'?'♥ ':''}${c[1]}</button>`).join('');
 if(q)gId('gdCats').scrollLeft=0;
 const tile=e=>{
  let saved=fav.includes(e.id),t=d.createElement('div'),play=d.createElement('button'),heart=d.createElement('button'),strip=d.createElement('canvas'),label=d.createElement('span');
  t.className='gdTile';t.dataset.fx=e.id;
  label.className='gdName';label.textContent=e.name+(e.id==77?' · Mirrors source':'');
  strip.width=200;strip.height=40;strip.fx=e.id;
  play.append(strip,label);
  play.insertAdjacentHTML('beforeend',gdBadges(e.caps));
  play.setAttribute('aria-label',[e.name,...gdCaption(e.caps)].join('. '));
  play.title=gdCaption(e.caps).join(' · ');
  play.onclick=()=>{
   if(e.id===232)return gdSceneOpen();
   let sheet=gId('gdAdjust');
   if(e.id!==selectedFx)setFX(e.id);
   gdStore('recent',[e.id,...gdList('recent').filter(x=>x!==e.id)].slice(0,10));
   gdRender();
   if(e.id&&(!fxdata[e.id]||fxdata[e.id].split(";")[0])){gId('gdAdjustT').textContent=e.name;if(!sheet.open)sheet.show();gdDock()}else if(sheet.open)sheet.close();
  };
  heart.textContent=saved?'♥':'♡';
  heart.setAttribute('aria-label','Favorite '+e.name);
  heart.setAttribute('aria-pressed',saved);
  heart.onclick=()=>{gdStore('fav',saved?gdList('fav').filter(x=>x!==e.id):[e.id,...gdList('fav')]);gdRender()};
  t.append(play,heart);
  return t;
 };
 const paint=root=>root.querySelectorAll('canvas').forEach(c=>{c.look=gdLook(c.fx);gdPaint(c,.35);gdObserver.observe(c)});
 grid.classList.toggle('gdFlat',!!(gdCat||q));
 if(gdCat||q){
  // One list: search results across everything, or one chip's effects.
  // A search covers every effect; clearing it returns to the chosen chip.
  let list=q?all.filter(e=>e.name.toLowerCase().includes(q)):gdCat==='fav'?favs:gdCat==='recent'?recents:all.filter(e=>e.cat===gdCat);
  if(!q&&gdCat==='audio'&&gdSound===false)grid.insertAdjacentHTML('beforeend','<p class="gdNote gdArOff">Audio Reactive is off, so these effects move to simulated sound.'+'<button type="button" class="gdNoteBtn" data-ar>Turn on</button></p>');
  for(let e of list)grid.append(tile(e));
  if(!list.length)grid.insertAdjacentHTML('beforeend','<p class="gdNote">'+(q?'No effects match “'+esc(q)+'”':gdCat==='fav'?'Tap a heart to save an effect.':gdCat==='recent'?'Choose an effect to see it here.':'No available effects')+'</p>');
 }else{
  // Browse: a row per family, side-scrolling on phones, with arrows where there is a mouse.
  const section=(id,title,list,more)=>{
   if(!list.length)return;
   let sec=d.createElement('section'),row=d.createElement('div');
   sec.className='gdSec';sec.dataset.sec=id;
   sec.setAttribute('aria-labelledby','gdSec-'+id);
   sec.innerHTML=`<div class="gdSecH"><h2 id="gdSec-${id}"></h2><small>${list.length}</small><span class="gdSecNav"><button type="button" class="gdArrow" data-d="-1" aria-label="Scroll ${esc(title)} back">${GD_ICON.prev}</button><button type="button" class="gdArrow" data-d="1" aria-label="Scroll ${esc(title)} forward">${GD_ICON.next}</button></span>${more?`<button type="button" class="gdMore" data-c="${id}">See all</button>`:''}</div>`;
   sec.querySelector('h2').textContent=title;
   if(id==='audio'&&gdSound===false)sec.insertAdjacentHTML('beforeend','<p class="gdNote gdArOff">Audio Reactive is off, so these move to simulated sound.'+'<button type="button" class="gdNoteBtn" data-ar>Turn on</button></p>');
   row.className='gdRow';
   for(let e of list)row.append(tile(e));
   sec.append(row);grid.append(sec);
  };
  section('fav','Favorites',favs,true);
  section('recent','Recent',recents,true);
  for(let c of GD_SECTIONS)section(c,GD_CATS.find(x=>x[0]===c)[1],all.filter(e=>e.cat===c),true);
  if(!all.length)grid.textContent='No available effects';
 }
 paint(grid);
 }
 for(let t of grid.querySelectorAll('.gdTile'))t.classList.toggle('playing',+t.dataset.fx===selectedFx);
}

// AI: small strip simulations keyed to the pinned WLED FX IDs. No effect commands.
// One of 20 dots of an effect at time t: [hue or 174 for "the effect's color", brightness 0-1],
// or null when there is no simulation for the effect.
function gdDot(id,i,t){
 const {sin,cos,abs,floor,max}=Math;
 let a=t%1,p=floor(a*20),h=t*120,j=floor(t),s=sin(t*3),r=floor(t*6);
 let x=i/20,z=(20+i-p)%20,d=abs(i-9.5),u=sin(i*52.3),v=sin(i*31+floor(t*9)*13),c=174,b=1;
 switch(id){
   case 0:break;
   case 1:case 23:case 24:case 25:case 26:
    if(id==24||id==26)c=h;
    b=id==25?a<.55&&a%.24<.11:a<(id==1||id==26 ? .5:.12);break;
   case 2:case 12:b=(1-cos(t*4))/2;if(id==12)c+=b*95;break;
   case 3:case 4:case 6:case 36:case 55:
    if(id==55)c=120*(j-(x>=a));
    else{b=j%2?(id==6||id==36?x<1-a:x>=a):x<a;if(id==4||id==36)c=floor(t/2)*137}
    break;
   case 5:case 56:case 219:c=id==5?j*137:id==56?t*80:t*24;break;
   case 7:case 117:c=180+170*sin(i*77+(id==7?floor(t+u):t));break;
   case 8:c=h;break;
   case 9:c=h+360*x;break;
   case 10:case 11:case 40:case 60:case 92:case 93:case 94:
    b=0;
    for(let k=0;k<9;k++){
     let q=9.5*(1+sin((t-k*.04)*(id<90?3.5:2.5)));
     if(abs(i-q)<.95||[11,60,93].includes(id)&&abs(19-i-q)<.95){
      b=1-k/9;if(id==94)c=45*i;break
     }
     if(id<12)break
    }break;
   case 13:case 14:b=(i-r)%4==0;if(id==14)c=r*9;break;
   case 15:case 16:case 52:case 108:
    b=id==16?z%7/7:.5+.5*sin(i-t*(id==108?4:8));if(id==52)c=x>.5?330:180;break;
   case 17:case 20:case 21:case 22:case 49:case 51:case 74:case 80:case 81:case 106:case 222:
    b=id==20?v>.9:id==21?v<.9:id==22?v>.6:max(0,sin(i*id+t*(2+u)))**(id==81?16:4);
    if(id==74||id==80)c=i*id;if(id==222)c=i%2*120;break;
   case 18:case 19:b=v*.05+u<s;if(id==19)c=i*63;break;
   case 27:b=z<6+4*s;break;
   case 28:case 29:case 30:case 33:case 37:case 54:
    if(id==33){c=z<6?h+p*18+(z<3?0:18):350;b=z<6?1:.28}
    else if(id==30){c=z<3?350:h+p*18;b=z<3?1:z<6?0:.65}
    else{b=z<6||id==54;c=z<3?180:z<6?(id==37?56:315):55;if(id==29)c+=j*137}break;
   case 35:c=i%3*55;b=i%3==j%3;break;
   case 41:case 76:b=max(0,1-(20-z)/(id==41?5:12));break;
   case 45:case 66:case 88:case 102:
    c=26+15*(id==88?s:v);b=id==66?max(0,1-x+.28*v):.7+.3*(id==88?sin(r):id==102?sin(r+i):v);break;
   case 46:case 47:b=id==46?1-abs(x-a):1-z/20;break;
   case 63:case 67:c=h+i*(id==63?16+9*s:8+5*s);b=.2+.8*sin(i*.43+t*4+u*.2)**2;break;
   case 78:b=(i%2?.5:-.5)*s+.5;break;
   case 79:case 99:case 148:
    b=max(0,1-abs(abs(i-5-j*7%10)-a*(id==148?8:13))/2)*(1-a)+.08;
    if(id==99)c=b>.09?j*137:h;break;
   case 83:case 84:c=i%(id==83?2:3)*120;break;
   case 91:case 95:b=abs(i-18*abs(id==91?s:sin(5*t))*(1-a))<1;break;
   case 98:b=x<.6;break;
   case 100:c=353;b=a<.12||a>.23&&a<.36;break;
   case 31:case 32:b=z<3&&r%2?1:.28;c=id==31?206:j*137;break;
   case 34:c=[5,42,122,230][(i+r)%4];break;
   case 38:case 75:case 101:case 218:
    c=(id==38?145:id==218?310:201)+36*sin(x*8+t);
    b=.52+.25*sin(x*7+t*id/37)+.22*cos(x*13-t*2);break;
   case 39:case 61:case 131:case 138:case 140:
    c=155*sin(floor((i+r)/(id==39?3:1))*id);
    b=id==39?1:.6+.4*sin((i+r)*id/4);break;
   case 42:case 43:case 89:
    c=j*117;b=max(0,1-abs(i-4-j*7%12-(id==43?p:0)-a*u*(id==89?13:7))/2)*(1-a);break;
   case 90:c=j*115;b=a<.5?abs(i-30*a)<1:abs(i-15-(a-.5)*u*14+30*(a-.5)**2)<1;break;
   case 151:c=z==0?50:z>14?z*50:30;b=z==0||z>14&&z%2||x>a&&i%3==0;break;
   case 44:b=i<j%18||i==19-floor(a*(19-j%18));c=80*floor(i/3);break;
   case 48:case 50:case 59:case 62:case 64:case 111:case 130:case 147:
    b=0;
    for(let n=0;n<(id==64?8:id==50?2:4);n++){
     let m=id==59?(a+n*.27)%1:.5+.5*sin(t*(id==50?3:1+n*.7)+n*3+id);
     if(abs(x-m)<(id==62?.12:.05)){b=1;c=n*72+id}
    }break;
   case 57:b=a<.3&&i<15&&i>4&&r%2;c=50;break;
   case 58:case 82:b=a>.1&&abs(abs(i-9-floor(s*(id==58?5:2)))-3)<1;c=id*7;break;
   case 65:case 68:case 110:case 179:
    c=h+(id==110?d*40:id==179?abs(i-15)*32:i*14);b=id==68?.6+.4*s:1;break;
   case 69:case 70:case 71:case 72:case 73:case 97:case 107:case 133:case 135:case 145:
    c=id*16+95*sin(x*(id%8+5)+s*2)+67*cos(t+i*.4);b=.6+.4*sin(c/27);break;
   case 85:case 86:b=i%5<2&&(id==85||s>u);break;
   case 87:case 103:c=id==87?h+i*18:200;b=v>.93?1:.45;break;
   case 96:b=i==19-floor(a*a*20);c=210;break;
   case 104:c=10+45*a;b=max(0,a-d/12);break;
   case 105:case 109:case 113:case 184:
    b=.5+.5*sin(i*(id%5+1)+s*6+(id==109?u:0));c=i*13;break;
   case 112:b=abs(sin(x*9+t)+cos(i+t*3))<.55;break;
   case 115:c=h+60*sin(i+t);break;
   case 116:c=215+70*sin(r);b=.5+.3*sin(r*3);break;
   case 128:case 134:case 141:case 144:case 155:case 163:case 185:
    c=r*34+i*id;b=abs(i-10-8*sin(r*id))<id%4+1;break;
   case 129:case 137:case 159:c=(d*id+h);b=.55+.45*sin(d*id+r);break;
   case 132:case 136:case 143:case 156:case 157:case 158:
    b=(id<150?x:d/10)<.55+.4*sin(t*8+id);c=id==143?25:i*12+id;break;
   case 161:c=42;b=.6+.4*sin(i+t*6);break;
   case 221:b='10101000111011101110001010100000'[r%32]=='1';break;
   // 1D particle system (PS) effects
   case 202:{let q=19*(1-a*a);b=abs(i-q)<1.2?1:i<2&&a>.85?1-(a-.85)*6:0;c=205;break}
   case 203:b=0;for(let n=0;n<3;n++)if(abs(i-19*abs(sin(t*(1.6+n*.4)+n*2)))<.9){b=1;c=n*120+30;break}break;
   case 204:b=max(0,sin(i*.5+t*3)*sin(i*.21-t*2));c=i*18+t*40;break;
   case 205:if(a<.5){b=abs(i-a*36)<1;c=40}else{b=max(0,1-abs(i-18)/((a-.5)*30+1))*(1-a)*2;c=j*97+i*9}break;
   case 206:b=v>.7?1:.12+.1*sin(i+t*9);c=j*60+i*5;break;
   case 207:b=i<floor(a*20)||abs(i-(19-(t*30)%20))<.5;c=i%2?30:200;break;
   case 208:b=max(0,1-abs(i-(a*40+u*6)%20)/3)*(1-x*.7);c=x*200;break;
   case 209:{let m=10+8*sin(t*1.5);b=abs(i-m)<5?1-abs(i-m)/5:0;c=x*300;break}
   case 210:b=(i+floor(t*10))%6<3;c=i*20+t*30;break;
   case 211:{let m=(j*7)%20;b=max(0,1-abs(i-m)/(a*8+1))*(1-a);c=j*53+abs(i-m)*20;break}
   case 212:b=max(0,sin(t*6+i*2.3))*(.5+.5*u);c=i*18;break;
   case 213:b=max(0,1-x*1.3+.3*sin(i*3+t*12)*u);c=10+40*(1-x);break;
   case 214:b=.2+.8*max(0,sin(i*.9-t*12))*abs(s);c=i*15+h;break;
   case 215:b=max(0,1-abs(d-a*10)/1.5);c=h+d*20;break;
   case 216:b=0;for(let n=0;n<5;n++)if(abs(i-n*4-2-1.5*sin(t*5+n))<.8){b=1;c=n*72;break}break;
   case 223:case 224:case 225:case 226:case 227:case 228:case 229:case 230:case 231:case 233:case 234:case 235:case 236:return [174,1]; // rendered by gdArchRGB below
   default:return null
 }
 return [c,Number(b)];
}
// Original GlowDeck architectural sampling: integer math mirrors ArchitecturalFX.h.
// Time is seconds in the UI; parameters match WLED sx/ix/c1/c2/c3.
function gdArch(id){return id>=223&&id<=227}
function gdArchSample(id,i,n,t,k={}){
 const floor=Math.floor,clamp=(v,max)=>Math.max(0,Math.min(max,floor(v)));
 const sx=clamp(k.sx??88,255),ix=clamp(k.ix??48,255),c1=clamp(k.c1??56,255),c3=clamp(k.c3??0,31);
 const ms=floor(t*1000)>>>0,width=(1+floor(ix*31/255))*256,period=width+floor(c1*31/255)*256;
 const motion=floor(ms*sx*32/1000)>>>0,drift=floor(ms*c3/100)%256;
 const pos=id===226?floor(Math.abs(2*i-(n-1))/2):i,q=pos*256;
 const phase=(q+period-(id===223?0:motion%period))%period;
 const color=(floor(phase*255/period)+drift+floor(q/period)*73)%256;
 const tri=p=>p<128?p*2:(255-p)*2;
 let level=0;
 if(id===223)level=phase<width?128+floor(tri(floor(phase*256/width))/2):0;
 else if(id===224)level=phase<width?255:0;
 else if(id===225)level=phase<width?1+floor(phase*254/width):0;
 else if(id===226)level=phase<width?255-floor(phase*254/width):0;
 else if(id===227)level=floor((2*tri(floor(phase*256/period))+tri(floor(((q+floor(motion/2))%(2*period))*128/period)))/3);
 return [color,level];
}
function gdArchRGB(id,i,n,t,k={}){
 const [color,level]=gdArchSample(id,i,n,t,k.arch),main=k.c1||[55,180,255],accent=k.accent?.some(x=>x>0)?k.accent:main;
 const bg=k.bg||[0,0,0],background=(k.arch?.c2??48)/255;
 const fg=k.pal?k.pal(color/255):main.map((x,j)=>x+(accent[j]-x)*color/255);
 return fg.map((x,j)=>Math.round(bg[j]*background+(x-bg[j]*background)*level/255));
}
// Layered compositor: same scene table, clocks, masks and integer blend math
// as LayeredFX.h. Prepare once per frame rather than allocating per pixel.
function gdLayered(id){return (id>=228&&id<=231)||(id>=233&&id<=236)}
function gdLayerPreset(id,k={}){
 const cl=(v,m)=>Math.max(0,Math.min(m,Math.floor(v))),f=Math.floor;
 const sx=cl(k.sx??80,255),ix=cl(k.ix??80,255),color=cl(k.c1??50,255),pulse=cl(k.c2??22,255),secondary=cl(k.c3??13,31);
 const w=1+f(ix*31/255),half=f((w+1)/2),longer=w*2,longGap=Math.min(longer,63),gap=w+2,narrow=1+f(w/3),density=4+w;
 const first=sx*24,second=secondary*200,detail=secondary*48,slowColor=f(color/2),slowPulse=f(pulse/2);
 // pattern, direction, blend, color source, width, gap, motion, color/pulse rates,
 // pulse min/max, opacity, spatial/color/pulse offsets, density
 let layers,background=32;
 switch(id){
  case 228:layers=[
   [1,0,0,3,w,half,first,color,pulse,140,255,210,0,0,32,0],
   [3,1,1,3,half,gap,second,slowColor,slowPulse,100,255,180,64,128,160,0],
   [5,0,2,2,1,gap,detail,0,slowPulse,120,255,190,81,0,64,density]];break;
  case 229:layers=[
   [4,0,0,0,w,half,f(first/4),0,slowPulse,190,255,255,0,0,96,0],
   [3,2,2,3,half,gap,second,color,pulse,105,255,215,0,45,32,0],
   [2,0,3,2,longer,w,detail,0,slowPulse,90,255,100,128,0,200,0]];break;
  case 230:background=48;layers=[
   [2,0,0,3,longer,half,first,color,slowPulse,150,255,235,0,0,64,0],
   [2,1,2,3,w,longGap,second,slowColor,pulse,100,255,190,76,128,140,0],
   [4,0,1,2,narrow,gap,detail,0,slowPulse,120,255,105,140,0,32,0]];break;
  case 231:layers=[
   [1,2,0,3,w,gap,first,color,pulse,90,255,205,0,25,20,0],
   [3,3,1,2,half,w,second,0,slowPulse,135,255,230,100,0,80,0],
   [5,2,2,0,1,half,detail,0,pulse,130,255,215,170,0,180,density*2]];break;
  case 233:background=80;layers=[
   [4,0,0,3,longer,half,f(first/8),slowColor,slowPulse,205,255,245,0,0,32,0],
   [2,1,2,3,longer,longGap,f(second/4),slowColor,slowPulse,135,255,125,96,96,128,0],
   [4,0,3,2,half,gap,detail,0,slowPulse,100,255,75,64,0,192,0]];break;
  case 234:background=20;layers=[
   [2,2,0,3,longer,longGap,first,color,slowPulse,160,255,240,0,0,40,0],
   [3,2,1,2,half,longGap,second,0,pulse,130,255,205,0,0,0,0],
   [4,3,2,3,w,gap,detail,slowColor,slowPulse,120,255,140,110,120,128,0]];break;
  case 235:background=12;layers=[
   [1,0,0,3,w,w,first,color,pulse,190,255,255,0,0,32,0],
   [1,1,2,3,half,longGap,second,color,slowPulse,155,255,190,128,128,160,0],
   [3,0,1,2,narrow,gap,detail,0,slowPulse,160,255,175,32,0,40,0]];break;
  case 236:background=54;layers=[
   [2,1,0,3,longer,longGap,f(first/3),slowColor,slowPulse,135,255,155,0,0,90,0],
   [3,0,2,3,narrow,longGap,second,color,slowPulse,140,255,230,128,96,0,0],
   [5,0,1,2,1,half,detail,0,slowPulse,150,255,230,44,0,72,3+f(w/3)]];break;
  default:return {background:0,layers:[]};
 }
 if(k.o1)layers[1][11]=0;
 if(k.o2)layers[2][11]=0;
 if(k.o3)layers[1][1]^=1;
 return {background,layers};
}
function gdLayerTri(p){return p<128?p*2:(255-p)*2}
function gdLayerMul(a,b){return Math.floor(a*b/255)}
function gdLayerLerp(a,b,f){return Math.floor((a*(255-f)+b*f)/255)}
function gdLayerPrepare(id,t,k={}){
 return gdLayerPrepareScene(gdLayerPreset(id,k),t);
}
function gdLayerFrame(l,travel,color,pulse){
 const width=l[4]*256,period=(l[4]+l[5])*256;
 return {l,width,period,shift:(travel+Math.floor(l[12]*period/256))%period,
  hue:(l[13]+color)%256,
  envelope:l[8]?gdLayerLerp(l[9],l[10],gdLayerTri((l[14]+pulse)%256)):l[10],
  sparkleTick:Math.floor(travel/256)>>>0,sparkleGlow:l[6]?gdLayerTri(travel%256):255};
}
function gdLayerPrepareScene(scene,t){
 const ms=Math.floor(t*1000)>>>0;
 return {background:scene.background,layers:scene.layers.map(l=>gdLayerFrame(l,Math.floor(ms*l[6]/1000),Math.floor(ms*l[7]/1000),Math.floor(ms*l[8]/1000)))};
}
// Timeline v2 mirrors SceneFX.h exactly. Integrate linearly changing rates
// instead of multiplying elapsed time by the current speed (phase jumps).
const GD_TIMELINE_MAX=8,GD_TIMELINE_MIN=10,GD_TIMELINE_DURATION=1200,GD_TIMELINE_BYTES=277;
const gdTimelineSort=(a,b)=>a.tick-b.tick||a.layer-b.layer;
function gdTimelineTime(t,elapsed){
 const duration=t.duration*100;
 if(t.mode===2)return Math.min(elapsed,duration);
 if(t.mode===1){const v=elapsed%(duration*2);return v>duration?duration*2-v:v}
 return elapsed%duration;
}
function gdTimelineBase(scene,i){
 const l=scene.layers[i];
 return {tick:0,layer:i,pattern:l[0],direction:l[1],opacity:l[11],motion:l[6],color:l[7],pulse:l[8],from:scene.from[i].slice(),to:scene.to[i].slice()};
}
function gdSceneFrame(scene,t,local=false){
 const timeline=scene.timeline;
 if(!timeline)return gdLayerPrepareScene(scene,t);
 const elapsed=Math.max(0,Math.round(t*1000)),ms=local?Math.min(elapsed,timeline.duration*100):gdTimelineTime(timeline,elapsed);
 const frame={background:scene.background,layers:[],from:[],to:[]};
 const lerp=(a,b,dt,span)=>Math.floor((a*(span-dt)+b*dt)/span);
 const area=(a,b,dt,span)=>a*dt+Math.trunc((b-a)*dt*dt/(2*span));
 for(let i=0;i<scene.layers.length;i++){
  const l=scene.layers[i].slice();let prev=gdTimelineBase(scene,i),current=prev,travel=0,color=0,pulse=0,between=false;
  for(const next of timeline.keys){
   if(next.layer!==i)continue;
   const left=prev.tick*100,right=next.tick*100,span=right-left,dt=ms<right?ms-left:span;
   travel+=area(prev.motion,next.motion,dt,span);
   color+=area(prev.color,next.color,dt,span);pulse+=area(prev.pulse,next.pulse,dt,span);
   if(ms<right){
    current={...prev};
    for(const key of ['motion','color','pulse','opacity'])current[key]=lerp(prev[key],next[key],dt,span);
    for(const key of ['from','to'])current[key]=prev[key].map((x,j)=>lerp(x,next[key][j],dt,span));
    between=true;break;
   }
   prev=next;current=prev;
  }
  if(!between){const dt=ms-prev.tick*100;travel+=prev.motion*dt;color+=prev.color*dt;pulse+=prev.pulse*dt}
  l[0]=current.pattern;l[1]=current.direction;l[6]=current.motion;l[7]=current.color;l[8]=current.pulse;l[11]=current.opacity;
  frame.from.push(current.from);frame.to.push(current.to);
  frame.layers.push(gdLayerFrame(l,Math.floor(travel/1000),Math.floor(color/1000),Math.floor(pulse/1000)));
 }
 return frame;
}
function gdLayerCoord(d,i,n){
 if(d===1)return n-1-i;
 if(d===2||d===3){const dist=Math.floor(Math.abs(2*i-(n-1))/2);return d===2?dist:Math.floor((n-1)/2)-dist;}
 return i;
}
function gdLayerHash(x){x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return (x^(x>>>16))>>>0}
function gdLayerSample(f,i,n){
 const l=f.l;if(!n||i>=n||i<0||!l[11])return [0,0];
 const pos=gdLayerCoord(l[1],i,n),q=pos*256,phase=(q+f.period-f.shift)%f.period;
 const color=(f.hue+Math.floor(phase*255/f.period)+Math.floor(q/f.period)*73)%256;
 let shape=0;
 switch(l[0]){
  case 0:shape=255;break;
  case 1:shape=phase<f.width?255:0;break;
  case 2:shape=gdLayerTri(Math.floor(phase*256/f.period));break;
  case 3:shape=phase<f.width?1+Math.floor(phase*254/f.width):0;break;
  case 4:shape=phase<f.width?gdLayerTri(Math.floor(phase*256/f.width)):0;break;
  case 5:shape=(gdLayerHash(pos^Math.imul(f.sparkleTick,0x9e3779b9)^(l[12]<<16))&255)<l[15]?f.sparkleGlow:0;break;
 }
 return [color,gdLayerMul(shape,gdLayerMul(l[11],f.envelope))];
}
function gdLayerBlend(b,t,a,mode){
 if(mode===0)return gdLayerLerp(b,t,a);
 const x=gdLayerMul(t,a);
 return mode===1?Math.min(255,b+x):mode===2?b+gdLayerMul(255-b,x):Math.max(b,x);
}
function gdLayerRGB(frame,i,n,k={}){
 if(!n||i>=n||i<0||!frame.layers.length)return [0,0,0];
 const main=k.c1||[55,180,255],accent=k.accent?.some(x=>x>0)?k.accent:main,bg=k.bg||[0,0,0];
 let out=bg.map(x=>gdLayerMul(x,frame.background));
 for(const f of frame.layers){
  const [index,alpha]=gdLayerSample(f,i,n);if(!alpha)continue;
  const source=f.l[3];
  const fg=source===0?main:source===1?bg:source===2?accent:k.pal?k.pal(index/255).map(Math.floor):main.map((x,j)=>gdLayerLerp(x,accent[j],index));
  out=out.map((b,j)=>gdLayerBlend(b,fg[j],alpha,f.l[2]));
 }
 return out;
}
// Custom scene v1 wire format: WWRRGGBB little endian, canonical 129 bytes.
// Reuse the native preset compositor's clock, sample and blend functions.
function gdSceneColor(n){return [(n>>>16)&255,(n>>>8)&255,n&255,n>>>24]}
function gdScenePacked(c){return ((c[3]<<24)|(c[0]<<16)|(c[1]<<8)|c[2])>>>0}
function gdSceneDisplay(c){return c.slice(0,3).map(x=>Math.min(255,x+c[3]))}
function gdSceneRGBA(scene,frame,i,n){
 let out=scene.base.slice();
 for(let k=0;k<frame.layers.length;k++){
  const f=frame.layers[k],[h,a]=gdLayerSample(f,i,n);
  if(!a)continue;
  const from=(frame.from||scene.from)[k],to=(frame.to||scene.to)[k];
  const fg=f.l[3]===3?from.map((x,j)=>gdLayerLerp(x,to[j],h)):from;
  out=out.map((b,j)=>gdLayerBlend(b,fg[j],a,f.l[2]));
 }
 return out;
}
function gdSceneCRC(hex){let x=0xffffffff;for(const b of hex.match(/../g)){x^=parseInt(b,16);for(let j=0;j<8;j++)x=(x>>>1)^((x&1)?0xedb88320:0)}return (~x)>>>0}
function gdSceneEncode(s){
 const buf=new Uint8Array(s?.timeline?GD_TIMELINE_BYTES:129),v=new DataView(buf.buffer);
 if(!s)return '00'.repeat(129);
 if(!/^[A-Za-z0-9 _-]{1,23}$/.test(s.name)||!s.name.trim()||s.layers.length<1||s.layers.length>4)throw Error('Use a name of 1–23 letters, numbers, spaces, dashes or underscores.');
 const integer=(x,max,min=0)=>{if(!Number.isInteger(x)||x<min||x>max)throw Error('Layer setting out of range');return x};
 const color=(c)=>{if(!Array.isArray(c)||c.length!==4)throw Error('Invalid color');c.forEach(x=>integer(x,255));return gdScenePacked(c)};
 for(let i=0;i<s.name.length;i++)buf[i]=s.name.charCodeAt(i);
 v.setUint32(24,color(s.base),true);buf[28]=s.layers.length;
 s.layers.forEach((l,i)=>{
  if(l.length!==16||![0,3].includes(l[3])||l[9]>l[10])throw Error('Invalid layer or pulse range');
  const bounds=[5,3,3,3,64,63,65535,255,255,255,255,255,255,255,255,255];
  l.forEach((x,j)=>integer(x,bounds[j],j===4?1:0));
  const p=29+i*25;buf.set(l.slice(0,6),p);v.setUint16(p+6,l[6],true);buf.set(l.slice(7),p+8);
  v.setUint32(p+17,color(s.from[i]),true);v.setUint32(p+21,color(s.to[i]),true);
 });
 if(s.timeline){
  const t=s.timeline;
  integer(t.duration,GD_TIMELINE_DURATION,GD_TIMELINE_MIN);integer(t.mode,2);
  if(!Array.isArray(t.keys)||t.keys.length>GD_TIMELINE_MAX)throw Error('Too many keyframes');
  v.setUint16(129,t.duration,true);buf[131]=t.mode;buf[132]=t.keys.length;
  t.keys.forEach((k,i)=>{
   integer(k.tick,t.duration,1);integer(k.layer,s.layers.length-1);integer(k.pattern,5);integer(k.direction,3);
   integer(k.opacity,255);integer(k.motion,65535);integer(k.color,255);integer(k.pulse,255);
   if(i&&gdTimelineSort(t.keys[i-1],k)>=0)throw Error('Keyframes must be unique and sorted');
   const p=133+i*18;
   v.setUint16(p,k.tick,true);buf[p+2]=k.layer;buf[p+3]=k.pattern;buf[p+4]=k.direction;buf[p+5]=k.opacity;
   v.setUint16(p+6,k.motion,true);buf[p+8]=k.color;buf[p+9]=k.pulse;
   v.setUint32(p+10,color(k.from),true);v.setUint32(p+14,color(k.to),true);
  });
 }
 return Array.from(buf,x=>x.toString(16).padStart(2,'0')).join('');
}
function gdSceneDecode(hex){
 if(typeof hex!=='string'||![258,GD_TIMELINE_BYTES*2].includes(hex.length)||!/^[0-9a-f]+$/.test(hex))throw Error('Invalid scene data');
 const b=Uint8Array.from(hex.match(/../g),x=>parseInt(x,16)),v=new DataView(b.buffer);
 if(!b[28]){if(b.length!==129||b.some(Boolean))throw Error('Invalid empty scene');return null}
 if(b[28]>4)throw Error('Invalid layer count');
 const zero=b.slice(0,24).indexOf(0);if(zero<1)throw Error('Invalid scene name');
 const s={name:String.fromCharCode(...b.slice(0,zero)),base:gdSceneColor(v.getUint32(24,true)),background:255,layers:[],from:[],to:[]};
 for(let i=0;i<b[28];i++){
  const p=29+i*25;s.layers.push([...b.slice(p,p+6),v.getUint16(p+6,true),...b.slice(p+8,p+17)]);
  s.from.push(gdSceneColor(v.getUint32(p+17,true)));s.to.push(gdSceneColor(v.getUint32(p+21,true)));
 }
 if(b.length===GD_TIMELINE_BYTES){
  if(b[132]>GD_TIMELINE_MAX)throw Error('Too many keyframes');
  s.timeline={duration:v.getUint16(129,true),mode:b[131],keys:[]};
  for(let i=0;i<b[132];i++){
   const p=133+i*18;
   s.timeline.keys.push({tick:v.getUint16(p,true),layer:b[p+2],pattern:b[p+3],direction:b[p+4],opacity:b[p+5],motion:v.getUint16(p+6,true),color:b[p+8],pulse:b[p+9],from:gdSceneColor(v.getUint32(p+10,true)),to:gdSceneColor(v.getUint32(p+14,true))});
  }
 }
 if(gdSceneEncode(s)!==hex)throw Error('Noncanonical scene data');
 return s;
}

// Browser-only scene suggestions. One hue family per layer; gradient endpoints
// usually stay in the same family to avoid muddy opposite-hue RGB interpolation.
// Result is ordinary scene v1 data, with no new ESP32 runtime or per-scene storage cost.
const GD_SCENE_HARMONIES={
 complementary:[0,180],split:[0,150,210],analogous:[0,30,-30],triadic:[0,120,240],monochromatic:[0]
};
const GD_SCENE_HARMONY_NAMES={complementary:'Complementary',split:'Split complementary',analogous:'Analogous',triadic:'Triadic',monochromatic:'Monochromatic'};
function gdSceneHsl(h,s,l){
 h=((h%360)+360)%360/60;
 const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h%2-1)),m=l-c/2;
 const rgb=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x];
 return [...rgb.map(v=>Math.max(0,Math.min(255,Math.round((v+m)*255)))),0];
}
function gdSceneRandomize(scene,scheme='auto',colorsOnly=false,rng=Math.random){
 const pick=a=>a[Math.floor(rng()*a.length)],integer=(a,b)=>a+Math.floor(rng()*(b-a+1));
 const between=(a,b)=>a+rng()*(b-a);
 const keys=Object.keys(GD_SCENE_HARMONIES);
 const mode=keys.includes(scheme)?scheme:pick(keys),offsets=GD_SCENE_HARMONIES[mode],hue=integer(0,359);
 // Never mutate the source draft: an undo can restore the entire previous scene.
 const out=JSON.parse(JSON.stringify(scene));
 if(!colorsOnly){
  out.layers=[];out.from=[];out.to=[];out.background=255;delete out.timeline;
  const count=pick([2,3,3,4]),direction=integer(0,3);
  for(let i=0;i<count;i++){
   const pattern=i===0?pick([1,2,4]):i===1?pick([1,2,3,4]):pick([3,4,5,5]);
   const sparkle=pattern===5;
   const width=sparkle?1:integer(i===0?8:3,i===0?32:18),gap=integer(3,18);
   // Motion is Q8 pixels/sec. Keep random suggestions in a moderate speed
   // range and avoid rapid global pulses or dense, high-speed flashing.
   const rate=integer(sparkle?2:3,sparkle?7:18)*256;
   const source=i===0||i===1&&rng()<.7?3:0;
   out.layers.push([pattern,i===0?direction:i===1?direction^1:integer(0,3),
    i===0?0:pick([0,2,3]),source,width,gap,rate,source===3?integer(4,36):0,
    pick([0,integer(6,28)]),integer(175,225),255,
    i===0?integer(205,255):i===1?integer(125,195):integer(85,165),
    integer(0,255),integer(0,255),integer(0,255),sparkle?integer(6,20):0]);
  }
 }
 // Choose a dim secondary/split hue for the background, so even a two-layer
 // suggestion can use all three hues. Preserve explicitly configured white
 // channels in Colors only mode; full suggestions introduce no RGBW white.
 out.base=gdSceneHsl(hue+offsets[offsets.length-1],between(.45,.72),between(.035,.075));
 if(colorsOnly)out.base[3]=scene.base[3];
 for(let i=0;i<out.layers.length;i++){
  const h=hue+offsets[i%offsets.length],highlight=i>=2;
  const sat=between(highlight ? .48 : .68,highlight ? .78 : .92);
  const light=between(highlight ? .62 : .43,highlight ? .78 : .59);
  const a=gdSceneHsl(h,sat,light);
  const b=gdSceneHsl(h+integer(-9,9),Math.max(.4,sat-.10),Math.min(.88,light+between(.12,.22)));
  if(colorsOnly){a[3]=scene.from[i][3];b[3]=scene.to[i][3]}
  out.from[i]=a;out.to[i]=b;
 }
 if(colorsOnly&&out.timeline)for(const k of out.timeline.keys){
  const h=hue+offsets[(k.layer+Math.floor(k.tick/10))%offsets.length];
  const a=gdSceneHsl(h,between(.62,.84),between(.43,.65)),b=gdSceneHsl(h+integer(-12,12),between(.48,.7),between(.62,.82));
  a[3]=k.from[3];b[3]=k.to[3];k.from=a;k.to=b;
 }
 return {scene:out,harmony:mode};
}

// Curated first-party holiday library. Everything here is ordinary scene
// data or native effect state; no new firmware IDs, palette files or buffers.
// Colors are RGB, with white zero by default for RGB/RGBW interoperability.
const GD_HOLIDAY_CATALOG=[
 {holiday:'Christmas',native:['Holly and Gold',233,'Deep evergreen pools with soft cranberry and champagne accents.',0x16ba55,0x300509,0xffcf83,[34,112,8,12,5]],scene:['Candy Cane Parade','Red and icy white ribbons turn into a warm green sparkle finale.',0x080906,0xd90f28,0xfffae5,0x12bf50,0xffd38a,18,0,1,2]},
 {holiday:'Halloween',native:['Pumpkin Glow',233,'Slow amber pools against deep purple with a warm orange glint.',0xff7210,0x19002c,0xffbc39,[29,124,5,16,4]],scene:['Haunted Night','Violet waves, amber comets and drifting ember-like highlights.',0x080015,0x6f20d8,0x25104e,0xff7a15,0xffc149,24,1,2,1]},
 {holiday:'Thanksgiving',native:['Harvest Ember',233,'Copper, golden maple and soft amber for a calm autumn roofline.',0xd65b18,0x200d04,0xffcd65,[22,128,6,12,4]],scene:['Autumn Cascade','Copper and honey light slowly sweeps through crimson accents.',0x100503,0xb4381a,0xffb742,0xe76b22,0xffe1a0,26,1,4,1]},
 {holiday:'New Year',native:['Midnight Gold',236,'Champagne trails and sparse cool-white highlights on midnight blue.',0xd7a746,0x060e38,0xffedd0,[60,88,8,18,9]],scene:['Midnight Finale','Navy and gold build into a bright silver celebration, then settle.',0x03091f,0x2649b1,0xeab649,0xffd879,0xf4f9ff,20,0,2,2]},
 {holiday:'Valentine’s Day',native:['Rose Quartz',233,'Warm rose, blush and soft berry light with no harsh flashing.',0xf57291,0x380e24,0xffd5da,[22,144,4,12,5]],scene:['Hearts Aglow','Blush and ruby gradients breathe into a soft champagne shimmer.',0x200410,0xe93868,0xffb8cc,0xa80d3e,0xfff0da,24,1,2,0]},
 {holiday:'St. Patrick’s Day',native:['Emerald and Gold',235,'Rich emerald chase with darker green and golden highlights.',0x04c965,0x031c0b,0xf4cd51,[48,98,8,14,7]],scene:['Celtic Shimmer','Emerald pools meet mint and golden comets in a gentle sweep.',0x02180e,0x09863b,0x66eeb0,0xf5bf3f,0xffe9a5,20,1,4,2]},
 {holiday:'Independence Day',native:['Liberty Sweep',234,'Red and white center-out waves over deep blue, with bright accent trails.',0xd9273e,0x10154b,0xf5f8ff,[54,96,6,12,9]],scene:['Stars and Stripes','Red and white bands give way to blue, with cool-white stars.',0x0a1238,0xe62f40,0xf6f7ff,0x2846ee,0xf7faff,18,0,1,2]},
 {holiday:'Easter',native:['Spring Pastels',235,'Lavender, mint and soft peach with a slow colorful ribbon.',0xcba4fc,0x173638,0xffc9ab,[28,105,11,9,5]],scene:['Easter Dawn','Pastel mint and lavender roll through gentle coral and buttery gold.',0x101e26,0x91e5cc,0xba9bf6,0xffb5bc,0xffe8ab,24,1,2,1]},
 {holiday:'Hanukkah',native:['Blue and Silver',236,'Royal blue drift with silver-white comets and gentle shimmer.',0x2c64e8,0x071232,0xeef6ff,[38,105,5,10,6]],scene:['Festival Lights','Sapphire and icy-white waves with luminous silver accent points.',0x07132b,0x1749cc,0xdcefff,0x62a9fa,0xfff8e8,20,1,4,2]}
];
function gdHolidayColor(hex){return [(hex>>>16)&255,(hex>>>8)&255,hex&255,0]}
function gdHolidayNative(theme){
 const [name,fx,description,main,bg,accent,ctrl]=theme.native;
 const [sx,ix,c1,c2,c3]=ctrl;
 return {name,description,state:{fx,fxdef:false,pal:0,col:[main,bg,accent].map(v=>gdHolidayColor(v).slice(0,3)),sx,ix,c1,c2,c3,o1:false,o2:false,o3:false},colors:[main,accent,bg]};
}
// A theme has explicit native roles and four interchangeable animation colors.
function gdColorTheme(index){
 const t=GD_HOLIDAY_CATALOG[index];
 if(!t)throw Error('Choose a color theme');
 const [, , ,main,bg,accent]=t.native;
 return {name:t.holiday,col:[main,bg,accent].map(gdHolidayColor),colors:t.scene.slice(3,7).map(gdHolidayColor)};
}
function gdThemeRecolor(scene,theme){
 const out=JSON.parse(JSON.stringify(scene)),mapped=new Map();
 const map=c=>{
  const rgb=c.slice(0,3),key=rgb.join(',');
  if(!rgb.some(Boolean))return c.slice();
  if(!mapped.has(key))mapped.set(key,theme.colors[mapped.size%theme.colors.length]);
  return [...mapped.get(key).slice(0,3),c[3]||0];
 };
 // Equal source colors always map to equal target colors, even across keys.
 // This preserves the original endpoints and loop seams.
 out.base=[...theme.col[1].slice(0,3),scene.base[3]||0];
 for(let i=0;i<out.layers.length;i++){out.from[i]=map(scene.from[i]);out.to[i]=map(scene.to[i])}
 if(out.timeline)for(const k of out.timeline.keys){k.from=map(k.from);k.to=map(k.to)}
 return out;
}
function gdSceneScale(scene,motion,intensity){
 const out=JSON.parse(JSON.stringify(scene)),scale=(v,p,max)=>Math.min(max,Math.round(v*p/100));
 for(const l of out.layers){l[6]=scale(l[6],motion,65535);l[7]=scale(l[7],motion,255);l[8]=scale(l[8],motion,255);l[11]=scale(l[11],intensity,255)}
 if(out.timeline)for(const k of out.timeline.keys){k.motion=scale(k.motion,motion,65535);k.color=scale(k.color,motion,255);k.pulse=scale(k.pulse,motion,255);k.opacity=scale(k.opacity,intensity,255)}
 return out;
}
function gdThemeOptions(){return '<option value="">Choose a color theme</option>'+GD_HOLIDAY_CATALOG.map((t,i)=>'<option value="'+i+'">'+t.holiday+'</option>').join('')}
function gdHolidayScene(theme){
 const [name,description,bg,a,b,c,d,duration,mode,pattern,direction]=theme.scene;
 // Different holidays use bands, broad waves or pools and an independent
 // comet/highlight layer. White is warm/cool RGB rather than forced RGBW.
 const lively=theme.holiday==='Christmas'||theme.holiday==='Independence Day'||theme.holiday==='New Year';
 const soft=theme.holiday==='Valentine’s Day'||theme.holiday==='Easter'||theme.holiday==='Thanksgiving';
 const baseWidth=pattern===1?5:soft?24:18;
 const scene={name,base:gdHolidayColor(bg),background:255,
  layers:[
   [pattern,direction,0,3,baseWidth,pattern===1?5:12,(lively?7:2)*256,lively?12:5,soft?8:12,205,255,235,0,0,40,0],
   [3,direction^1,2,3,lively?7:12,lively?12:20,(lively?11:4)*256,8,10,185,255,150,90,128,155,0],
   [5,direction,2,0,1,7,(lively?5:2)*256,0,8,200,255,lively?150:95,66,0,80,soft?7:12]
  ],from:[a,c,d].map(gdHolidayColor),to:[b,d,d].map(gdHolidayColor),
  timeline:{duration:duration*10,mode,keys:[]}};
 // Loop templates fade to the same dim background at both endpoints, so
 // a spatial clock reset is hidden instead of producing a visible jump.
 if(mode===0)for(const l of scene.layers)l[11]=0;
 const add=(fraction,layer,props)=>{
  const k={...gdTimelineBase(scene,layer),tick:Math.round(duration*10*fraction),...props};
  if(typeof k.from==='number')k.from=gdHolidayColor(k.from);
  if(typeof k.to==='number')k.to=gdHolidayColor(k.to);
  scene.timeline.keys.push(k);
 };
 // Intentional color and motion choreography, with the highlights rising
 // toward the middle and settling. End states return to their base values.
 add(.28,0,{from:b,to:a,motion:(lively?9:3)*256,opacity:220});
 add(.42,1,{from:d,to:c,motion:(lively?12:5)*256,opacity:210});
 add(.50,2,{from:d,opacity:lively?205:140,motion:(lively?6:3)*256});
 add(.72,0,{from:pattern===1?c:a,to:b,opacity:235,motion:(lively?6:2)*256});
 add(1,0,{});add(1,1,{});add(1,2,{});
 scene.timeline.keys.sort(gdTimelineSort);
 return {name,description,scene,colors:[a,b,c,d]};
}

// Portable scene JSON v1 is independent of the controller's binary record
// version, selected slot, segment IDs and device configuration. All parsed
// values are converted to ordinary scene data, never executed as API commands.
const GD_PORTABLE_FORMAT='glowdeck-scene',GD_PORTABLE_LIMIT=65536;
const GD_PORTABLE_PATTERNS=['solid','bands','wave','comet','pools','sparkle'];
const GD_PORTABLE_DIRECTIONS=['forward','reverse','center-out','ends-in'];
const GD_PORTABLE_BLENDS=['over','add','screen','lighten'];
const GD_PORTABLE_MODES=['loop','ping-pong','once'];
const GD_PORTABLE_FIELDS=['pattern','direction','colorA','colorB','whiteA','whiteB','speed','opacity','colorCycle','pulseRate'];
function gdPortableObject(value,path,fields){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error(path+' must be an object.');
 for(const key of Object.keys(value))if(!fields.includes(key))throw Error(path+' has an unknown field: '+key);
 return value;
}
function gdPortableNumber(value,min,max,path,integer=true){
 if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||integer&&!Number.isInteger(value))
  throw Error(path+' must be '+(integer?'an integer':'a number')+' from '+min+' to '+max+'.');
 return value;
}
function gdPortableEnum(value,values,path){
 const index=values.indexOf(value);
 if(index<0)throw Error(path+' must be one of: '+values.join(', ')+'.');
 return index;
}
function gdPortableColor(value,white,path){
 if(typeof value!=='string'||!/^#[0-9a-fA-F]{6}$/.test(value))throw Error(path+' must be #RRGGBB.');
 return [...[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)),white];
}
function gdPortableTime(value,min,max,path){
 const v=gdPortableNumber(value,min,max,path,false)*10;
 if(Math.abs(v-Math.round(v))>1e-7)throw Error(path+' must have at most one decimal place.');
 return Math.round(v);
}
function gdPortableTarget(record,base,path){
 // Partial keyframes inherit the preceding key on the SAME layer, in time order.
 const out={...base,from:base.from.slice(),to:base.to.slice()};
 if('pattern' in record)out.pattern=gdPortableEnum(record.pattern,GD_PORTABLE_PATTERNS,path+'.pattern');
 if('direction' in record)out.direction=gdPortableEnum(record.direction,GD_PORTABLE_DIRECTIONS,path+'.direction');
 if('speed' in record)out.motion=Math.round(gdPortableNumber(record.speed,0,65535/256,path+'.speed',false)*256);
 for(const [key,field] of [['opacity','opacity'],['colorCycle','color'],['pulseRate','pulse']])
  if(key in record)out[field]=gdPortableNumber(record[key],0,255,path+'.'+key);
 for(const [c,w,field] of [['colorA','whiteA','from'],['colorB','whiteB','to']]){
  if(c in record)out[field]=gdPortableColor(record[c],out[field][3],path+'.'+c);
  if(w in record)out[field][3]=gdPortableNumber(record[w],0,255,path+'.'+w);
 }
 return out;
}
function gdSceneFromPortable(obj){
 gdPortableObject(obj,'Scene',['format','version','name','background','backgroundWhite','layers','timeline']);
 if(obj.format!==GD_PORTABLE_FORMAT||obj.version!==1)throw Error('Expected format "glowdeck-scene", version 1.');
 if(typeof obj.name!=='string'||!/^[A-Za-z0-9 _-]{1,23}$/.test(obj.name)||!obj.name.trim())throw Error('Name must be 1–23 letters, numbers, spaces, dashes or underscores.');
 if(!Array.isArray(obj.layers)||obj.layers.length<1||obj.layers.length>4)throw Error('Use 1–4 layers.');
 const scene={name:obj.name,base:gdPortableColor(obj.background??'#000000',gdPortableNumber(obj.backgroundWhite??0,0,255,'backgroundWhite'),'background'),background:255,layers:[],from:[],to:[]};
 obj.layers.forEach((layer,i)=>{
  const path='Layer '+(i+1);
  gdPortableObject(layer,path,[...GD_PORTABLE_FIELDS,'blend','source','width','gap','pulseMin','pulseMax','positionOffset','colorOffset','pulseOffset','sparkleDensity']);
  if(!('colorA' in layer))throw Error(path+'.colorA is required.');
  const target=gdPortableTarget(layer,{pattern:0,direction:0,opacity:255,motion:1024,color:0,pulse:0,from:[255,255,255,0],to:[255,255,255,0]},path);
  if(!('colorB' in layer))target.to=target.from.slice();
  if('whiteB' in layer)target.to[3]=gdPortableNumber(layer.whiteB,0,255,path+'.whiteB');
  const num=(key,lo,hi,otherwise)=>gdPortableNumber(key in layer?layer[key]:otherwise,lo,hi,path+'.'+key);
  const source=gdPortableEnum(layer.source??('colorB' in layer?'gradient':'solid'),['solid','gradient'],path+'.source')===1?3:0;
  const low=num('pulseMin',0,255,255),high=num('pulseMax',0,255,255);
  if(low>high)throw Error(path+'.pulseMin cannot exceed pulseMax.');
  scene.layers.push([target.pattern,target.direction,gdPortableEnum(layer.blend??'over',GD_PORTABLE_BLENDS,path+'.blend'),source,
   num('width',1,64,8),num('gap',0,63,8),target.motion,target.color,target.pulse,low,high,target.opacity,
   num('positionOffset',0,255,0),num('colorOffset',0,255,0),num('pulseOffset',0,255,0),num('sparkleDensity',0,255,18)]);
  scene.from.push(target.from);scene.to.push(target.to);
 });
 if('timeline' in obj){
  const t=gdPortableObject(obj.timeline,'Timeline',['duration','mode','keyframes']);
  const duration=gdPortableTime(t.duration,1,120,'Timeline.duration');
  if(!Array.isArray(t.keyframes)||t.keyframes.length>GD_TIMELINE_MAX)throw Error('Use 0–8 keyframes total.');
  const entries=t.keyframes.map((key,i)=>{
   const path='Keyframe '+(i+1);gdPortableObject(key,path,[...GD_PORTABLE_FIELDS,'time','layer']);
   return {key,path,tick:gdPortableTime(key.time,.1,duration/10,path+'.time'),layer:gdPortableNumber(key.layer,1,scene.layers.length,path+'.layer')-1};
  }).sort(gdTimelineSort);
  const last=scene.layers.map((_,i)=>gdTimelineBase(scene,i));
  scene.timeline={duration,mode:gdPortableEnum(t.mode??'loop',GD_PORTABLE_MODES,'Timeline.mode'),keys:[]};
  entries.forEach(({key,path,tick,layer})=>{
   if(last[layer].tick===tick)throw Error(path+' duplicates another key at the same time and layer.');
   const value={...gdPortableTarget(key,last[layer],path),tick,layer};last[layer]=value;scene.timeline.keys.push(value);
  });
 }
 return gdSceneDecode(gdSceneEncode(scene)); // native codec is the final authority.
}
function gdSceneToPortable(scene){
 // Validate and canonicalize before exporting, including an unsaved draft.
 scene=gdSceneDecode(gdSceneEncode(scene));
 if(!scene)throw Error('No scene to export.');
 const hex=c=>'#'+c.slice(0,3).map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
 const target=k=>({pattern:GD_PORTABLE_PATTERNS[k.pattern],direction:GD_PORTABLE_DIRECTIONS[k.direction],
  colorA:hex(k.from),colorB:hex(k.to),whiteA:k.from[3],whiteB:k.to[3],
  speed:k.motion/256,opacity:k.opacity,colorCycle:k.color,pulseRate:k.pulse});
 const out={format:GD_PORTABLE_FORMAT,version:1,name:scene.name,background:hex(scene.base),backgroundWhite:scene.base[3],
  layers:scene.layers.map((l,i)=>({...target(gdTimelineBase(scene,i)),source:l[3]===3?'gradient':'solid',blend:GD_PORTABLE_BLENDS[l[2]],
   width:l[4],gap:l[5],pulseMin:l[9],pulseMax:l[10],positionOffset:l[12],colorOffset:l[13],pulseOffset:l[14],sparkleDensity:l[15]}))};
 if(scene.timeline)out.timeline={duration:scene.timeline.duration/10,mode:GD_PORTABLE_MODES[scene.timeline.mode],
  keyframes:scene.timeline.keys.map(k=>({time:k.tick/10,layer:k.layer+1,...target(k)}))};
 return out;
}
// What copying from a chat on a phone does to JSON: words around it, curly quotes, odd
// spaces, line breaks inside names and numbers, and a comma too many.
function gdSceneRepair(text){
 const a=text.indexOf('{'),b=text.lastIndexOf('}');if(a<0||b<a)throw Error('No JSON');
 return text.slice(a,b+1).replace(/[\u201c\u201d\u201e\u201f\u2033\uff02]/g,'"').replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g,' ').replace(/[\u200b-\u200d\u2060\ufeff]/g,'').replace(/[\u2010-\u2015\u2212]/g,'-')
  .replace(/"[^"]*"/g,s=>s.replace(/\s*[\r\n]+\s*/g,/^"#/.test(s)?'':' ')).replace(/,\s*([}\]])/g,'$1');
}
function gdSceneImportText(text){
 if(typeof text!=='string'||text.length>GD_PORTABLE_LIMIT)throw Error('Choose a JSON file smaller than 64 KB.');
 let input=text.replace(/^\uFEFF/,'').trim();
 // AI chat output is often wrapped in a single Markdown JSON code fence.
 const fence=input.match(/^```(?:json)?\s*\n([\s\S]*?)\n?```$/i);if(fence)input=fence[1];
 let obj;try{obj=JSON.parse(input)}catch(e){try{obj=JSON.parse(gdSceneRepair(input))}catch(e2){throw Error('Invalid JSON. Copy the whole answer, from the first { to the last }. If the AI split it over lines, ask for it on a single line.')}}
 if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('Expected one scene JSON object.');
 if(obj.format===GD_PORTABLE_FORMAT)return gdSceneFromPortable(obj);
 // Older installer JSON: read the canonical data ONLY. Ignore its id, slot,
 // expected CRC, restart and any unrelated state commands. No raw POST.
 if(obj.gdScene&&typeof obj.gdScene.data==='string'){
  const scene=gdSceneDecode(obj.gdScene.data.toLowerCase());if(!scene)throw Error('This installer contains an empty scene.');
  return scene;
 }
 if('seg' in obj||'psave' in obj||'playlist' in obj)throw Error('This is a WLED preset, not a scene. Import the scene JSON or the original scene installer.');
 throw Error('Expected a GlowDeck scene JSON (format "glowdeck-scene", version 1).');
}
function gdSceneAIPrompt(){
 return `Create one original LED scene for GlowDeck outdoor house lights. Ask which holiday, mood, colors and animation length I want if not specified. Return the scene as minified JSON on ONE single line in a code block, so that it can be copied and imported: no line breaks, no indentation, no comments, no trailing commas, straight double quotes only, and no other text. Use exactly this format:

{"format":"glowdeck-scene","version":1,"name":"Festive Roofline","background":"#081409","layers":[{"pattern":"bands","direction":"forward","source":"gradient","blend":"over","colorA":"#CC1234","colorB":"#FFF3DC","width":8,"gap":8,"speed":4,"opacity":0},{"pattern":"comet","direction":"center-out","source":"gradient","blend":"screen","colorA":"#0DBB53","colorB":"#FFD478","width":12,"gap":18,"speed":8,"opacity":0}],"timeline":{"duration":24,"mode":"loop","keyframes":[{"time":6,"layer":1,"opacity":240,"speed":6},{"time":15,"layer":2,"opacity":220,"speed":14},{"time":24,"layer":1,"opacity":0,"speed":4},{"time":24,"layer":2,"opacity":0,"speed":8}]}}

Rules:
- Use 1–4 layers, ordered back to front; name 1–23 ASCII letters, digits, spaces, _ or -.
- All RGB colors must be "#RRGGBB". Optional backgroundWhite, whiteA, whiteB are 0–255 (default 0).
- Patterns: solid, bands, wave, comet, pools, sparkle. Directions: forward, reverse, center-out, ends-in. Sources: solid, gradient. Blends: over, add, screen, lighten. colorA is required; colorB is optional and implies gradient unless source is explicit.
- width 1–64 pixels; gap 0–63 pixels; speed 0–255.996 pixels/sec (decimal allowed); opacity, colorCycle, pulseRate, pulseMin, pulseMax, positionOffset, colorOffset, pulseOffset, sparkleDensity integer 0–255. pulseMin <= pulseMax. Default opacity 255, speed 4, pulseMin and pulseMax 255, no color cycle or pulse.
- Timeline optional; duration 1–120 seconds; mode loop, ping-pong or once. At most 8 keyframes TOTAL. Each time 0.1–duration, one decimal at most. layer is 1-based. No duplicate layer/time. At time zero base layer settings apply. Each keyframe may set pattern, direction, colorA, colorB, whiteA, whiteB, speed, opacity, colorCycle, pulseRate; omitted settings inherit the prior keyframe on that layer. Other fields cannot vary over time. Color, rates and opacity interpolate; pattern/direction change at the keyframe.
- Make motion and color changes complementary and deliberate. Avoid rapid whole-house flashing. For seamless loops make moving layers fade to zero at both ends, leaving the same background; or use ping-pong. Keep within all limits, do not include LED counts, Wi-Fi settings, segment IDs, preset commands, or binary data.
- Before answering, check that the whole answer is one line of JSON that JSON.parse accepts.
`;
}

function gdPaint(canvas,t){
 const id=canvas.fx,ctx=canvas.getContext('2d'),custom=id===232?canvas.look?.custom:null,layerFrame=custom?gdSceneFrame(custom,t):gdLayered(id)?gdLayerPrepare(id,t,canvas.look?.arch):null;
 ctx.clearRect(0,0,200,40);
 for(let i=0;i<20;i++){
  if(id===232||layerFrame||gdArch(id)){ctx.fillStyle='rgb('+(id===232?(custom?gdSceneDisplay(gdSceneRGBA(custom,layerFrame,i,20)):[35,35,35]):layerFrame?gdLayerRGB(layerFrame,i,20,canvas.look):gdArchRGB(id,i,20,t,canvas.look))+')';ctx.beginPath();ctx.arc(5+i*10,20,4,0,7);ctx.fill();continue;}
  let o=gdDot(id,i,t),x=i/20;
  if(!o){canvas.remove();return}
  let [c,b]=o;
  // canvas.look (from gdLook) swaps the illustrative hues for the selected colors or palette
  let k=canvas.look,rgb=k&&(k.pal?k.pal(c===174?x:c/360):c===174&&k.c1);
  ctx.fillStyle=rgb?'rgb('+rgb.map(n=>n*(.3+.7*Math.min(1,Number(b)))|0)+')':'hsl('+c+',95%,'+(12+45*Number(b))+'%)';
  if(!b)ctx.fillStyle=k&&k.bg?'rgb('+k.bg.map(n=>n*.45|0)+')':'#314354';
  ctx.beginPath();ctx.arc(5+i*10,20,4,0,7);ctx.fill();
 }
}
// AI: effect tiles use the selected colors and palette, like the effect does on the strip.
// Hue-driven effects (rainbow, colorloop) keep their hues unless a palette is chosen.
let gdLooks={},gdLookKey='',gdPal=null;
function gdRGB(i){let c=gId('csl').children[i];return c&&c.dataset.r!=null?[+c.dataset.r,+c.dataset.g,+c.dataset.b]:null}
// A palette as x (0-1) → [r,g,b]. slot(i) gives color slot i for palettes built from the colors.
function gdPalette(id=selectedPal,slot=gdRGB){
 let p=typeof palettesData==='object'&&palettesData&&palettesData[id];
 if(!id||!Array.isArray(p)||!p.length)return null;
 let n=p.length,stops=p.map((e,j)=>Array.isArray(e)?[e[0]/255,e[1],e[2],e[3]]:
  [n>1?j/(n-1):0,...(e=='r'?[0,0,0].map(()=>Math.random()*255):slot(e[1]-1)||[0,0,0])]);
 if(n==1)stops.push([1,...stops[0].slice(1)]);
 return x=>{
  x=(x%1+1)%1;
  let k=stops.findIndex(s=>s[0]>=x);
  if(k<1)return stops[k<0?stops.length-1:0].slice(1);
  let a=stops[k-1],b=stops[k],f=(x-a[0])/(b[0]-a[0]||1);
  return [1,2,3].map(i=>a[i]+(b[i]-a[i])*f);
 };
}
function gdLook(id){
 if(id===232)return {custom:selectedFx===232?gdSceneAt(+gId('sliderC3').value):gdLiveScene||gdSceneSlots.find(Boolean)};
 const arch={sx:+gId('sliderSpeed').value,ix:+gId('sliderIntensity').value,c1:+gId('sliderC1').value,c2:+gId('sliderC2').value,c3:+gId('sliderC3').value,o1:gId('checkO1').checked,o2:gId('checkO2').checked,o3:gId('checkO3').checked};
 let key=selectedPal+'|'+!!(typeof palettesData==='object'&&palettesData&&palettesData[selectedPal])+'|'+[0,1,2].map(gdRGB).join('|')+'|'+selectedFx+'|'+Object.values(arch).join(',');
 if(key!==gdLookKey){gdLookKey=key;gdLooks={};gdPal=gdPalette()}
 if(!gdLooks[id]){
  let fd=Array.isArray(fxdata)&&fxdata[id]||'',o=fd.split(';'),p=fd?(o[2]||'').split(',')[0]:'!';
  let cols=fd?(o[1]||'').split(','):['!','!','!'],c2=cols[1]&&gdRGB(1);
  gdLooks[id]={c1:cols[0]?gdRGB(0):null,bg:c2&&c2.some(v=>v>0)?c2:null,pal:p&&isNaN(p)?gdPal:null,accent:gdRGB(2),arch:id===selectedFx?arch:undefined};
 }
 return gdLooks[id];
}
let gdPainted='';
const gdVisible=new Set(),gdMotion=matchMedia('(prefers-reduced-motion: reduce)');
const gdObserver=new IntersectionObserver(entries=>{
 for(let e of entries){
  let el=e.target;
  if(e.isIntersecting&&el.isConnected){
   el.look=gdLook(el.fx);gdPaint(el,.35);
   gdVisible.add(el);
  }else gdVisible.delete(el)
 }
});
setInterval(()=>{
 if(d.hidden || gId('gdPanel').firstChild || (!pcMode && iSlide!==1))return;
 let still=gdMotion.matches;
 for(let el of gdVisible){el.look=gdLook(el.fx);if(!still||gdPainted!==gdLookKey)gdPaint(el,still?.35:performance.now()/1600)}
 gdPainted=gdLookKey;
},100);

// AI: GlowDeck segment builder. Layout edits stay in a local draft until Apply.
// Identify and the LED locator draw two temporary overlay segments named ~gd0/~gd1
// on top of the user's layout and delete them afterwards. Uses only WLED's JSON API.
const GS_HUE=['#3b82f6','#22c55e','#a855f7','#f59e0b','#ec4899','#14b8a6','#ef4444','#84cc16','#06b6d4','#f97316','#6366f1','#eab308'];
const GS_GEO=['start','stop','n','rev','mi','grp','spc','of'];
// name, arrow, reverse, mirror. Mirror runs from both ends inward; reverse+mirror runs from the center out.
const GS_DIR=[['Forward','→',0,0],['Reverse','←',1,0],['Center out','←◆→',1,1],['Outside in','→◆←',0,1]];
const GS_COL=[[255,0,0],[0,255,0],[0,0,255],[160,0,255],[255,190,0],[255,255,255]];
const GS_LOOK=['fx','pal','col','sx','ix','c1','c2','c3','o1','o2','o3','bri','si','bm'];
// WLED blend modes (seg.bm), in firmware order. A layer is drawn over the ones below it with its mode.
const GS_BM=['Normal','Bottom shows','Add','Subtract','Difference','Average','Multiply','Divide','Lighten','Darken','Screen','Overlay','Hard light','Soft light','Dodge','Burn','Stencil'];
// Live properties that stay with the strip position when a segment's look moves to another id.
const GS_SKIP=new Set(['id','start','stop','len','n','rev','mi','grp','spc','of','startY','stopY','i']);
let gs={live:[],draft:[],base:'[]',hist:[],fut:[],sel:'',bulk:false,pick:new Set(),zoom:1,nk:0,clip:null,applied:false,raw:-1,edit:'',drag:null,hold:0};
let gsA={mode:'equal',start:0,total:0,count:4,per:20,list:'45, 60, 30, 45',len:12,unit:'in',dens:60,times:0,name:true,prefix:'Segment',alt:false,mi:false,gap:false,gapN:1,tpl:0,tp:''};
let gsP=null,gsIns=null;
const gsC=(v,a,b)=>Math.max(a,Math.min(b,v));
const gsNum=v=>{v=parseInt(v);return isNaN(v)?0:v};
function gsToast(t,e=false){gId('toast').classList.remove('error');showToast(esc(t),e)}
function gsTmp(g){return String(g.n||'').startsWith('~gd')}
function gsN(){return Math.max(1,ledCount||1)}
function gsGeo(g){return {start:g.start,stop:g.stop,n:g.n||'',rev:!!g.rev,mi:!!g.mi,grp:g.grp||1,spc:g.spc||0,of:g.of||0}}
// Layers: t.z is the stacking order, 0 at the bottom. WLED draws segments in id order, so Apply
// hands out ids in z order. The draft itself stays sorted by position on the strip.
function gsRank(a){a.slice().sort((x,y)=>x.z-y.z||(x.id??999)-(y.id??999)).forEach((t,i)=>t.z=i);return a}
function gsSort(a=gs.draft){gsRank(a);return a.sort((x,y)=>x.start-y.start||x.stop-y.stop||(x.id??999)-(y.id??999))}
function gsKey(a){return JSON.stringify(a.map(t=>[t.id??null,t.z,...GS_GEO.map(k=>t[k])]))}
function gsLiveL(){return gsSort(gs.live.map(g=>({id:g.id,k:'L'+g.id,z:g.id,...gsGeo(g)})))}
function gsStack(){return gs.draft.slice().sort((x,y)=>y.z-x.z)} // top layer first
function gsLayered(){return gsOverlaps().length>0}
function gsLayerName(t){let n=gs.draft.length;return t.z===n-1?'Top layer':t.z===0?'Bottom layer':`Layer ${t.z+1} of ${n}`}
// A layer hides what's below it only when it's on, at full opacity, with Normal blending and no gaps.
function gsOpaque(t){let g=gsLiveSeg(t);return !t.spc&&(!g||g.on&&(g.bri??255)>=255&&!(g.bm>0))}
function gsCovered(t){
	let N=gsN(),up=gs.draft.filter(u=>u.z>t.z&&gsOpaque(u)),e=Math.min(t.stop,N);
	if(!up.length||e<=t.start)return false;
	for(let i=t.start;i<e;i++)if(!up.some(u=>u.start<=i&&i<u.stop))return false;
	return true;
}
function gsClone(a){return a.map(t=>({...t}))}
function gsItem(k){return gs.draft.find(t=>t.k===k)}
function gsLiveSeg(t){return t&&t.id!=null?gs.live.find(g=>g.id===t.id):null}
function gsName(t){return t.n||(t.id!=null?'Segment '+t.id:'New segment')}
function gsDirI(t){return GS_DIR.findIndex(x=>!!x[2]===!!t.rev&&!!x[3]===!!t.mi)}
function gsHue(t){return GS_HUE[gs.draft.indexOf(t)%GS_HUE.length]}
function gsPad(i,n){return String(i).padStart(Math.max(2,String(n).length),'0')}
function gsNew(o){return {k:'N'+(++gs.nk),n:'',rev:false,mi:false,grp:1,spc:0,of:0,z:1e6,...o}} // new segments go on top
function gsFx(id){
	let e=gId('fxlist')?.querySelector(`.lstI[data-id="${id}"] .lstIname`);
	return e?e.textContent.replace(/[🎨•⋮▦♪♫]/gu,'').trim():'Effect '+id;
}

// Called from readState() with the unfiltered state, hides the temporary overlay segments.
function gsFilter(s){
	if(!Array.isArray(s.seg))return;
	gs.raw=Math.max(-1,...s.seg.map(g=>g.id));
	let n=s.seg.length;
	s.seg=s.seg.filter(g=>!gsTmp(g));
	if(n!==s.seg.length&&!gsP)setTimeout(gsClean,1500);
}
function gsSync(s){
	gs.live=(s.seg||[]).slice();
	gs.main=s.mainseg;
	let L=gsLiveL();
	if(gs.applied||gsKey(gs.draft)===gs.base){
		let old=gsItem(gs.sel);
		gs.draft=L;
		if(gs.applied){gs.hist=[];gs.fut=[];gs.applied=false;if(gs.saveAfter){gs.saveAfter=0;setTimeout(gdSaveSheet,50)}}
		if(old&&!gsItem(gs.sel))gs.sel=(L.find(t=>t.start===old.start)||{}).k||'';
	} else {
		let ids=new Set(gs.live.map(g=>g.id));
		for(let t of gs.draft)if(t.id!=null&&!ids.has(t.id)){delete t.id;t.k='N'+(++gs.nk)}
	}
	gs.base=gsKey(L);
	if(!gs.sel&&s.mainseg!=null)gs.sel='L'+s.mainseg;
	gsRender();
	gsFxFill();
}
// Record an undo step, change the draft and redraw.
function gsDo(fn){
	let snap=gsClone(gs.draft);
	if(fn()===false)return;
	gs.hist.push(snap);if(gs.hist.length>60)gs.hist.shift();
	gs.fut=[];
	gsSort();gsRender();gsEditFill();
}
function gsUndo(back){
	let a=back?gs.hist:gs.fut,b=back?gs.fut:gs.hist;
	if(!a.length)return;
	let x=a.pop(),cur=gsClone(gs.draft);
	cur.dirK=x.dirK;b.push(cur);gs.draft=x;
	if(x.dirK)gsDirLive(x.dirK);
	gsRender();gsEditFill();
}
function gsDirty(){return gsKey(gs.draft)!==gsKey(gsLiveL())}
function gsChanges(){
	let L=gsLiveL(),n=0,ids=new Set();
	for(let t of gs.draft){
		if(t.id==null){n++;continue}
		ids.add(t.id);
		let l=L.find(x=>x.id===t.id);
		if(!l||GS_GEO.some(k=>l[k]!==t[k]))n++;
	}
	// A new stacking order of the kept segments counts as one change.
	let order=a=>a.filter(t=>t.id!=null&&ids.has(t.id)).sort((x,y)=>x.z-y.z).map(t=>t.id).join();
	return n+L.filter(l=>!ids.has(l.id)).length+(order(gs.draft)!==order(L)?1:0);
}

// ---------- preview ----------
// The strip as it would look: every layer's simulated effect in its own colors and palette,
// stacked in draft order with its blend mode and opacity. Unapplied layout changes included.
let gsLooks={};
function gsLookOf(g){
 if(g.fx===232)return {custom:gdSceneAt(g.c3),c0:g.col?.[0]?.slice(0,3)||[0,0,0]};
	let col=[0,1,2].map(i=>Array.isArray(g.col?.[i])&&g.col[i].length>=3?g.col[i].slice(0,3):[0,0,0]);
	let key=[g.fx,g.pal,col.join(),!!(isObj(palettesData)&&palettesData[g.pal]),...((gdArch(g.fx)||gdLayered(g.fx))?[g.sx,g.ix,g.c1,g.c2,g.c3,g.o1,g.o2,g.o3]:[])].join('|');
	if(gsLooks[key])return gsLooks[key];
	if(Object.keys(gsLooks).length>200)gsLooks={};
	let fd=Array.isArray(fxdata)&&fxdata[g.fx]||'',o=fd.split(';'),p=fd?(o[2]||'').split(',')[0]:'!',cols=fd?(o[1]||'').split(','):['!','!','!'];
	return gsLooks[key]={c0:col[0],c1:cols[0]?col[0]:null,bg:cols[1]&&col[1].some(v=>v>0)?col[1]:null,pal:p&&isNaN(p)?gdPalette(g.pal,i=>col[i]):null,accent:col[2],arch:(gdArch(g.fx)||gdLayered(g.fx))?{sx:g.sx,ix:g.ix,c1:g.c1,c2:g.c2,c3:g.c3,o1:g.o1,o2:g.o2,o3:g.o3}:undefined};
}
function gsHsl(h,sat,l){h=((h%360)+360)%360/30;let a=sat*Math.min(l,1-l),f=n=>{let k=(n+h)%12;return 255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))};return [f(0),f(8),f(4)]}
function gsDotRGB(fx,i,t,k){
	let o=gdDot(fx,i,t);
	if(!o)return k.c0; // no simulation: the primary color
	let [c,b]=o;b=Math.max(0,Math.min(1,b||0));
	if(!b)return k.bg||[0,0,0];
	let base=k.pal?k.pal(c===174?i/20:c/360):c===174&&k.c1?k.c1:gsHsl(c,.95,.5);
	return base.map(v=>v*b);
}
// WLED's blend modes per channel, top a over bottom b (FX_fcn.cpp blendSegment).
const gsDiv=(a,b)=>a>b?b*255/a:255;
const GS_MIX=[a=>a,(a,b)=>b,(a,b)=>Math.min(255,a+b),(a,b)=>Math.max(0,b-a),(a,b)=>Math.abs(a-b),(a,b)=>(a+b)/2,(a,b)=>a*b/255,gsDiv,Math.max,Math.min,
	(a,b)=>255-(255-a)*(255-b)/255,(a,b)=>b<128?2*a*b/255:255-2*(255-a)*(255-b)/255,(a,b)=>a<128?2*a*b/255:255-2*(255-a)*(255-b)/255,
	(a,b)=>(b*b*(255-2*a)/255+2*a*b)/255,(a,b)=>gsDiv(255-a,b),(a,b)=>255-gsDiv(a,255-b)];
function gsCompose(t){
	let N=gsN(),out=Array.from({length:N},()=>[0,0,0]),main=gs.live.find(g=>g.id===gs.main)||gs.live[0]||{};
	for(let s of gs.draft.slice().sort((a,b)=>a.z-b.z)){
		// A segment that isn't applied yet gets the main segment's look, as Apply gives it.
		let g=gsLiveSeg(s)||{...main,on:true,bri:255,bm:0};
		let e=Math.min(s.stop,N),len=e-s.start;
		if(!g.on||!(g.bri>0)||len<=0)continue;
		let k=gsLookOf(g),grp=Math.max(1,s.grp||1),step=grp+(s.spc||0),VL=Math.ceil(len/step),vl=s.mi?Math.ceil(VL/2):VL;
		let tt=t*(.35+(g.sx??128)/170),op=(g.bri??255)/255,bm=g.bm|0,f=GS_MIX[bm]||GS_MIX[0],dots=[],layerFrame=k.custom?gdSceneFrame(k.custom,t):gdLayered(g.fx)?gdLayerPrepare(g.fx,t,k.arch):null;
		for(let li=0;li<len;li++){
			if(li%step>=grp)continue; // spacing leaves the layers below visible
			let v=Math.floor(li/step);
			if(s.mi&&v>=vl)v=VL-1-v;
			if(s.rev)v=vl-1-v;
			// The simulation has 20 dots; on longer segments blend between neighbours so it isn't blocky.
			let q=vl>40?gsC(v/vl*20-.5,0,19):Math.min(19,Math.floor(v/vl*20)),i=Math.floor(q),fr=q-i,dot=n=>dots[n]||(dots[n]=gsDotRGB(g.fx,n,tt,k));
			let top=k.custom?gdSceneDisplay(gdSceneRGBA(k.custom,layerFrame,v,vl)):layerFrame?gdLayerRGB(layerFrame,v,vl,k):gdArch(g.fx)?gdArchRGB(g.fx,v,vl,t,k):fr>0&&i<19?dot(i).map((c,j)=>c+(dot(i+1)[j]-c)*fr):dot(i),px=out[s.start+li];
			let m=bm===16?(top.some(x=>x>4)?top:px):top.map((a,j)=>f(a,px[j]));
			out[s.start+li]=px.map((b,j)=>b+(m[j]-b)*op);
		}
	}
	return out;
}
function gsPvDraw(){
	let cv=gId('gsPv');
	if(!cv||d.hidden||!gsOn()||!cv.offsetParent)return;
	let r=cv.getBoundingClientRect();
	if(r.bottom<0||r.top>innerHeight||!r.width)return;
	let dpr=devicePixelRatio||1,W=Math.round(r.width*dpr),H=Math.round(r.height*dpr);
	if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}
	let ctx=cv.getContext('2d'),px=gsCompose(gdMotion.matches?2.3:performance.now()/1600),N=px.length,w=W/N,dot=w>=5*dpr;
	ctx.clearRect(0,0,W,H);
	let draw=(glow)=>{for(let i=0;i<N;i++){
		let c=px[i];if(c[0]+c[1]+c[2]<6&&glow)continue;
		ctx.fillStyle=`rgb(${c[0]|0},${c[1]|0},${c[2]|0})`;
		if(dot){ctx.beginPath();ctx.arc((i+.5)*w,H/2,Math.min(w*.36,H*.3)*(glow?1.6:1),0,7);ctx.fill()}
		else ctx.fillRect(i*w,glow?H*.12:H*.3,Math.max(1,w-(w>3?1:0)),glow?H*.76:H*.4);
	}};
	// A soft glow under the LEDs, like light on a wall. Skipped on very long strips.
	if(N<=900){ctx.save();ctx.filter=`blur(${4*dpr}px)`;ctx.globalAlpha=.7;draw(true);ctx.restore()}
	draw(false);
	if(!isOn){ctx.fillStyle='rgba(0,0,0,.65)';ctx.fillRect(0,0,W,H)}
}
// Save as preset from Segments: unapplied changes are applied first, or left out.
function gsSaveP(){
	if(!gsDirty())return gdSaveSheet();
	gsMenu('Save as preset',[
		['Apply changes, then save',()=>{gs.saveAfter=1;gsApply()},'','Saves what the preview shows'],
		['Save without my changes',gdSaveSheet,'','Saves the layout on the controller now; your changes stay unapplied'],
		['Cancel',()=>{}]]);
}

// ---------- effect picker ----------
// Choose an effect for one or more segments without leaving Segments. It applies to those
// segments only (not WLED's selection), with their speed, intensity and palette.
let gsFxK=[],gsFxCat='',gsFxSeen=new Set();
const gsFxObs=new IntersectionObserver(es=>{for(let e of es)e.isIntersecting?gsFxSeen.add(e.target):gsFxSeen.delete(e.target)});
function gsFxSegs(){return gsFxK.map(k=>gsLiveSeg(gsItem(k))).filter(Boolean)}
function gsFxAll(){
	let out=[];
	for(let r of gId('fxlist').querySelectorAll('.lstI[data-id]')){
		let id=+r.dataset.id,name=r.querySelector('.lstIname')?.textContent.replace(/[🎨•⋮▦♪♫]/gu,'').trim();
		if(!name||name==='-'||name.includes('RSVD')||name.startsWith('Legacy alias:'))continue;
		out.push({id,name,caps:gdCaps(id),cat:gdFamily(name,(r.dataset.opt||'').split(';')[3]||'')});
	}
	return out;
}
function gsFxOpen(keys){
	keys=keys.filter(k=>gsLiveSeg(gsItem(k)));
	if(!keys.length)return gsToast('Apply your changes first',true);
	gsFxK=keys;gsFxCat='';
	let s=gsSheet('gsFx','Effect');
	if(!s.dataset.w){
		s.dataset.w=1;
		s.querySelector('.gsBody').innerHTML=
		`<div class="gsFxNow"><canvas id="gsFxPv" width="200" height="40" aria-hidden="true"></canvas><div><b id="gsFxNm"></b><small id="gsFxFor"></small></div></div>`+
		`<div id="gsFxAdj"></div>`+
		`<input id="gsFxQ" type="search" placeholder="Search effects" aria-label="Search effects" autocomplete="off">`+
		`<div id="gsFxCats" class="gsChips" role="toolbar" aria-label="Effect families"></div><div id="gsFxList" role="listbox" aria-label="Effects"></div>`;
		gId('gsFxQ').oninput=()=>gsFxList();
		gId('gsFxCats').onclick=e=>{let b=e.target.closest('[data-c]');if(b){gsFxCat=b.dataset.c;gsFxList()}};
		gId('gsFxList').onclick=e=>{let b=e.target.closest('[data-fx]');if(b)gsFxSet(+b.dataset.fx)};
		gId('gsFxAdj').addEventListener('change',e=>{
			let el=e.target,k=el.dataset.s;if(!k)return;
			requestJson({seg:gsFxSegs().map(g=>({id:g.id,[k]:el.type==='checkbox'?el.checked:+el.value}))});
		});
		gId('gsFxAdj').addEventListener('input',e=>{let o=e.target.dataset.s&&gId('gsFxAdj').querySelector(`output[for="${e.target.id}"]`);if(o)o.value=Math.round(e.target.value*100/(+e.target.max||255))+'%'});
		s.addEventListener('close',()=>{gsFxK=[];gsFxObs.disconnect();gsFxSeen.clear()});
	}
	gId('gsFxQ').value='';
	s.showModal();
	gsFxFill(true);
	gsFxList();
	let box=gId('gsFxList'),cur=box.querySelector('[aria-selected=true]');
	box.scrollTop=cur?cur.offsetTop-box.clientHeight/2+cur.offsetHeight/2:0;
}
function gsFxSet(fx){
	let segs=gsFxSegs();if(!segs.length)return;
	if(fx===232){const ids=segs.map(g=>g.id),slot=segs[0].fx===232?segs[0].c3:0;gId('gsFx').close();return gdSceneOpen(ids,slot??0)}
	requestJson({seg:segs.map(g=>({id:g.id,...gdEffectChange(g,fx)}))});
	for(let g of segs)g.fx=fx; // show the choice before the controller answers
	gdStore('recent',[fx,...gdList('recent').filter(x=>x!==fx)].slice(0,10));
	gsFxFill(true);gsFxList();gsRender();
}
// The chosen segments' effect, preview and the sliders it uses, labelled as the effect names them.
function gsFxFill(force){
	let s=gId('gsFx');if(!s||!s.open)return;
	let segs=gsFxSegs();if(!segs.length)return s.close();
	let g=segs[0],t=gsItem(gsFxK[0]);
	gId('gsFxNm').textContent=gsFx(g.fx);
	gId('gsFx').querySelector('.sheeth span').textContent=segs.length>1?`Effect · ${segs.length} segments`:`Effect · ${gsName(t)}`;
	gId('gsFxFor').textContent=segs.length>1?segs.map(x=>gsName(gsItem('L'+x.id)||{n:x.n,id:x.id})).join(', '):`LED ${t.start}–${Math.min(t.stop,gsN())-1}`;
	gId('gsFxList').querySelectorAll('[data-fx]').forEach(b=>b.setAttribute('aria-selected',+b.dataset.fx===g.fx));
	let adj=gId('gsFxAdj'),key=g.fx+'|'+gsFxK.join();
	if(!force&&adj.dataset.k===key){ // only follow the values, so a slider being dragged isn't replaced
		adj.querySelectorAll('[data-s]').forEach(e=>{if(e!==d.activeElement&&g[e.dataset.s]!=null){if(e.type==='checkbox')e.checked=!!g[e.dataset.s];else e.value=g[e.dataset.s];if(e.type==='range')gsFill(e)}});
		return;
	}
	adj.dataset.k=key;
	let fd=Array.isArray(fxdata)&&fxdata[g.fx]||'',names=fd?(fd.split(';')[0]||'').split(','):['!','!'],caps=gdCaps(g.fx),h='';
	[['sx','Speed'],['ix','Intensity'],['c1','Custom 1'],['c2','Custom 2'],['c3','Custom 3']].forEach(([k,def],i)=>{
		let n=fd?names[i]:i<2?'!':'';
		if(!n||g.fx===0)return;
		let v=g[k]??128,max=k==='c3'?(g.fx===232?7:31):255,id='gsFx_'+k;
		h+=`<label class="gsLbl" for="${id}">${esc(n==='!'?def:n)} <output for="${id}">${Math.round(v/max*100)}%</output></label><input id="${id}" type="range" class="noslide gsR" min="0" max="${max}" value="${v}" data-s="${k}" style="--p:${v/max*100}%">`;
	});
	if(gdLayered(g.fx)){
	 ['o1','o2','o3'].forEach((k,i)=>{
	  if(names[5+i])h+=`<label class="gsLayerToggle"><input type="checkbox" data-s="${k}"${g[k]?' checked':''}> ${esc(names[5+i])}</label>`;
	 });
	}
	if(caps.pal){
		let pals=[...gId('pallist').querySelectorAll('.lstI[data-id]')].map(r=>[+r.dataset.id,r.querySelector('.lstIname')?.textContent.trim()]).filter(x=>x[1]);
		if(pals.length)h+=`<label class="gsF">Palette<select data-s="pal">${pals.map(([id,n])=>`<option value="${id}"${id===g.pal?' selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
	}
	adj.innerHTML=h;
	adj.hidden=!h;
}
function gsFxList(){
	let all=gsFxAll(),q=gId('gsFxQ').value.trim().toLowerCase(),fav=gdList('fav'),recent=gdList('recent'),cur=gsFxSegs()[0]?.fx;
	let count=c=>all.some(e=>e.cat===c),chips=[['','All'],...(fav.length?[['fav','♥ Favorites']]:[]),...(recent.length?[['recent','Recent']]:[]),...GD_SECTIONS.filter(count).map(c=>GD_CATS.find(x=>x[0]===c))];
	if(!chips.some(c=>c[0]===gsFxCat))gsFxCat='';
	gId('gsFxCats').innerHTML=chips.map(c=>`<button type="button" data-c="${c[0]}" aria-pressed="${!q&&c[0]===gsFxCat}">${c[1]}</button>`).join('');
	let byId=new Map(all.map(e=>[e.id,e]));
	let list=q?all.filter(e=>e.name.toLowerCase().includes(q)):gsFxCat==='fav'?fav.map(i=>byId.get(i)).filter(Boolean):gsFxCat==='recent'?recent.map(i=>byId.get(i)).filter(Boolean):gsFxCat?all.filter(e=>e.cat===gsFxCat):all;
	let box=gId('gsFxList');
	gsFxObs.disconnect();gsFxSeen.clear();
	box.replaceChildren(...list.map(e=>{
		let b=d.createElement('button'),c=d.createElement('canvas'),n=d.createElement('span');
		b.type='button';b.className='gsFxI';b.dataset.fx=e.id;b.setAttribute('role','option');b.setAttribute('aria-selected',e.id===cur);
		c.width=200;c.height=40;c.fx=e.id;c.setAttribute('aria-hidden','true');
		n.textContent=e.name;
		b.append(c,n);b.insertAdjacentHTML('beforeend',gdBadges(e.caps));
		gsFxObs.observe(c);
		return b;
	}));
	if(!list.length)box.textContent='No effects match.';
}
// Animate the visible rows and the preview in the chosen segment's colors and palette.
setInterval(()=>{
	let s=gId('gsFx');if(!s||!s.open||d.hidden)return;
	let g=gsFxSegs()[0];if(!g)return;
	let t=gdMotion.matches?.35:performance.now()/1600,pv=gId('gsFxPv');
	for(let c of gsFxSeen){if(!c.isConnected)continue;c.look=gsLookOf({...g,fx:c.fx});gdPaint(c,t)}
	if(pv){pv.fx=g.fx;pv.look=gsLookOf(g);if(g.fx===232||gdDot(g.fx,0,0))gdPaint(pv,(gdArch(g.fx)||gdLayered(g.fx))?t:t*(.35+(g.sx??128)/170));else{let x=pv.getContext('2d');x.fillStyle=`rgb(${pv.look.c0})`;x.fillRect(0,0,200,40)}}
},100);

// ---------- analysis ----------
function gsGaps(a=gs.draft){
	let N=gsN(),g=[],p=0;
	for(let t of gsSort(a.slice())){if(t.start>p)g.push([p,Math.min(t.start,N)]);p=Math.max(p,t.stop)}
	if(p<N)g.push([p,N]);
	return g.filter(x=>x[1]>x[0]);
}
function gsOverlaps(){
	let o=[],a=gs.draft;
	for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
		let x=Math.max(a[i].start,a[j].start),y=Math.min(a[i].stop,a[j].stop,gsN());
		if(y>x)o.push({a:a[i],b:a[j],x,y});
	}
	return o;
}
function gsIssues(){
	let N=gsN(),r=[],gaps=gsGaps(),free=gaps.reduce((s,g)=>s+g[1]-g[0],0);
	for(let t of gs.draft){
		if(t.stop>N)r.push(['err',`${esc(gsName(t))} ends at LED ${t.stop-1}, past the last LED (${N-1}).`,'trim:'+t.k,'Trim']);
		if(t.stop<=t.start)r.push(['err',`${esc(gsName(t))} has no LEDs.`,'del:'+t.k,'Remove']);
	}
	if(maxSeg&&gs.draft.length>maxSeg)r.push(['err',`${gs.draft.length} segments: this controller allows ${maxSeg}.`]);
	for(let t of gs.draft)if(gsCovered(t))r.push(['warn',`${esc(gsName(t))} is completely covered by the layers above it, so it won't show.`,'top:'+t.k,'Bring to front']);
	if(free)r.push(['info',`${free} LED${free>1?'s':''} unassigned (${gaps.map(g=>g[1]-g[0]>1?`${g[0]}–${g[1]-1}`:g[0]).join(', ')}).`,'fill','Add segments']);
	if(!r.length)r.push(['ok',`All ${N} LEDs assigned.`]);
	return r;
}

// ---------- rendering ----------
function gsOn(){return !simplifiedUI&&!isM}
function gsRender(){
	let root=gId('gsb');
	if(!root)return;
	gId('Segments').classList.toggle('gsOn',gsOn());
	if(!gsOn())return;
	let N=gsN(),k=gs.draft.length,free=gsGaps().reduce((s,g)=>s+g[1]-g[0],0);
	let lay=gsLayered();
	gId('gsSum').textContent=`${N} LEDs • ${k} segment${k==1?'':'s'}${lay?' in layers':''} • ${free?free+' unassigned':'All assigned'}`;
	gId('gsHintT').textContent=lay?'Higher rows show on top. Drag a segment sideways to move it, up or down to change its layer, or by an edge to resize. On touch, tap it first.':'Drag the white boundaries to resize. Select a segment, then drag it to move.';
	if(!gs.drag)gsTrack();
	// A single segment gets the setup tools up front instead of behind More.
	gId('gsStart').hidden=k>1;
	gId('gsWarn').innerHTML=gsIssues().map(([l,t,a,b])=>`<div class="gsW ${l}"><i></i><span>${t}</span>${a?`<button class="btn btn-s" data-a="${a}">${b}</button>`:''}</div>`).join('');
	gsBulkBar();
	gId('gsPvN').textContent=gsDirty()?'Includes changes not applied yet':'Simulated: the real strip may differ';
	gId('gsPv').setAttribute('aria-label',`Preview of ${N} LEDs with ${k} segment${k==1?'':'s'}`);
	gsPvDraw();
	if(!gs.hold)gsCards();
	let dirty=gsDirty(),n=gsChanges();
	gId('gsApply').classList.toggle('show',dirty||gs.hist.length>0||gs.fut.length>0);
	gId('gsChg').textContent=dirty?`${n} change${n==1?'':'s'} not applied`:'No changes';
	gId('gsApply').querySelector('[data-a=undo]').disabled=!gs.hist.length;
	gId('gsApply').querySelector('[data-a=redo]').disabled=!gs.fut.length;
	gId('gsApply').querySelector('[data-a=apply]').disabled=!dirty;
	gId('gsApply').querySelector('[data-a=discard]').disabled=!dirty;
}
function gsArrows(t,px){
	let i=gsDirI(t),n=gsC(Math.floor(px/20),1,8);
	if(i<2)return GS_DIR[i][1].repeat(n);
	let h=Math.max(1,n>>1),a=i==2?'←':'→',b=i==2?'→':'←';
	return a.repeat(h)+'◆'+b.repeat(h);
}
function gsTrack(){
	let N=gsN(),el=gId('gsTrack'),view=gId('gsView'),W=(view.clientWidth||320)*gs.zoom,h='',pct=x=>(x/N*100)+'%';
	let lay=gs.drag?gs.drag.lay:gsLayered(),H=74;
	el.style.width=gs.zoom*100+'%';
	let blk=(t,top,ht,inner)=>{
		let e=Math.min(t.stop,N),w=Math.max(0,e-t.start);
		return `<div class="gsBlk${t.k===gs.sel?' sel':''}${gs.drag&&gs.drag.rz===t?' gsDrag':''}${gs.pick.has(t.k)&&gs.bulk?' pk':''}" data-a="pick" data-k="${t.k}" tabindex="0" role="button" aria-label="${esc(gsName(t))}, LED ${t.start}–${e-1}${lay?', '+gsLayerName(t):''}. Arrow keys move it." style="left:${pct(t.start)};width:${pct(w)};--c:${gsHue(t)}${top!=null?`;top:${top}px;height:${ht}px`:''}" title="${esc(gsName(t))}: LED ${t.start}–${e-1}">${inner(w/N*W)}</div>`;
	};
	if(lay){
		// One lane per segment, top layer first, then the Result row: what the strip shows.
		let st=gsStack(),n=st.length,LH=n<=6?24:n<=12?18:12,y=20;
		gs.lane={top:20,step:LH+4,n};
		for(let t of st){
			h+=blk(t,y,LH,px=>px>40&&LH>=18?`<span class="gsLn">${esc(gsName(t))}</span>`:'');
			for(let f of ['start','stop']){
				let p=f==='start'?t.start:Math.min(t.stop,N);
				h+=`<div class="gsH gsE" data-k="${t.k}" data-f="${f}" data-p="${p}" style="left:${pct(p)};top:${y-4}px;height:${LH+8}px" role="slider" tabindex="0" aria-label="${f==='start'?'Start':'End'} of ${esc(gsName(t))}" aria-valuemin="0" aria-valuemax="${N}" aria-valuenow="${p}"></div>`;
			}
			y+=LH+4;
		}
		y+=4;
		h+=`<b class="gsRL" style="top:${y-1}px">Result</b>`;
		for(let r of gsResult())h+=`<div class="gsRes" style="left:${pct(r.a)};width:${pct(r.b-r.a)};top:${y+14}px;${r.t?`--c:${gsHue(r.t)};--c2:${r.mix?gsHue(r.mix):gsHue(r.t)}`:''}"${r.t?'':' data-gap'} title="${r.t?`LED ${r.a}–${r.b-1}: ${esc(gsName(r.t))}${r.mix?' blended with '+esc(gsName(r.mix)):''}`:`LED ${r.a}–${r.b-1} unassigned`}"></div>`;
		H=y+14+16+8;
	} else {
		for(let [a,b] of gsGaps())h+=`<div class="gsGap" style="left:${pct(a)};width:${pct(b-a)}" title="LED ${a}–${b-1} unassigned"></div>`;
		for(let t of gs.draft){
			let e=Math.min(t.stop,N),w=Math.max(0,e-t.start),px=w/N*W;
			h+=blk(t,null,0,px=>px>16?`<span>${gsArrows(t,px)}</span>`:'');
			if(px>34)h+=`<div class="gsNm" style="left:${pct(t.start)};width:${pct(w)}">${esc(gsName(t))}</div>`;
		}
		// Only while dragging a segment over its neighbour, before the view turns into layers.
		for(let o of gsOverlaps())h+=`<div class="gsOvl" style="left:${pct(o.x)};width:${pct(o.y-o.x)}" title="Overlap: LED ${o.x}–${o.y-1}"></div>`;
		let pts=[...new Set(gs.draft.flatMap(t=>[t.start,Math.min(t.stop,N)]))].sort((a,b)=>a-b);
		for(let p of pts)h+=`<div class="gsH${gs.drag&&gs.drag.cur===p&&!gs.drag.mv?' gsAct':''}" data-p="${p}" style="left:${pct(p)}" role="slider" tabindex="0" aria-label="Boundary at LED ${p}" aria-valuemin="0" aria-valuemax="${N}" aria-valuenow="${p}"></div>`;
	}
	let pts=[...new Set(gs.draft.flatMap(t=>[t.start,Math.min(t.stop,N)]))];
	let last=-99,ticks=[...new Set([0,...pts,N])].sort((a,b)=>a-b);
	for(let p of ticks){
		let x=p/N*W;
		if(x-last<28&&p!==N)continue;
		if(p===N&&x-last<28)h=h.replace(/<b class="gsT"[^>]*>[^<]*<\/b>$/,'');
		h+=`<b class="gsT" style="left:${pct(p)}">${p}</b>`;last=x;
	}
	if(gs.drag){
		let g=gs.drag,t=g.mv;
		if(g.rz)h+=`<div class="gsBub" style="left:${pct(g.rz.start+(Math.min(g.rz.stop,N)-g.rz.start)/2)}">${gsLayerName(g.rz)}</div>`;
		else h+=t?`<div class="gsBub" style="left:${pct(t.start+(t.stop-t.start)/2)}">LED ${t.start}–${Math.min(t.stop,N)-1}</div>`:`<div class="gsBub" style="left:${pct(g.cur)}">LED ${g.cur}</div>`;
	}
	el.style.height=H+'px';
	el.innerHTML=h;
	gId('gsZo').disabled=gs.zoom<=1;gId('gsZi').disabled=gs.zoom>=Math.max(1,N/16);
}
// Runs of LEDs by the layer that shows there, and the layer it blends with if it isn't Normal.
function gsResult(){
	let N=gsN(),st=gsStack().filter(t=>{let g=gsLiveSeg(t);return !g||g.on}),out=[],cur=null;
	for(let i=0;i<N;i++){
		let on=st.filter(t=>t.start<=i&&i<t.stop),t=on[0]||null,g=gsLiveSeg(t),mix=t&&on[1]&&!gsOpaque(t)&&!(g&&g.bm===16)?on[1]:null;
		if(cur&&cur.t===t&&cur.mix===mix){cur.b=i+1;continue}
		out.push(cur={a:i,b:i+1,t,mix});
	}
	return out;
}
function gsCards(){
	let h='',lay=gsLayered(),n=gs.draft.length;
	for(let t of lay?gsStack():gs.draft){
		let g=gsLiveSeg(t),N=gsN(),e=Math.min(t.stop,N),len=Math.max(0,e-t.start),d=GS_DIR[Math.max(0,gsDirI(t))];
		let l=gsLiveL().find(x=>x.id===t.id),ch=t.id==null?'New':l&&GS_GEO.some(k=>l[k]!==t[k])?'Edited':'';
		h+=`<div class="gsC${t.k===gs.sel?' sel':''}${gs.cd&&gs.cd.k===t.k?' gsDrag':''}" data-a="pick" data-k="${t.k}" style="--c:${gsHue(t)}">`+
		`<div class="gsC1">${lay&&!gs.bulk?`<button class="gsGrip" data-a="grip" data-k="${t.k}" aria-label="Reorder ${esc(gsName(t))}: drag, or press the up and down arrow keys" title="Drag to change the layer"><svg viewBox="0 0 12 18" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></button>`:''}${gs.bulk?`<input type="checkbox" class="gsCk" data-a="pk" data-k="${t.k}" ${gs.pick.has(t.k)?'checked':''} aria-label="Select ${esc(gsName(t))}">`:''}<i class="gsSw"></i><b>${esc(gsName(t))}</b>${ch?`<em>${ch}</em>`:''}`+
		(lay?`<span class="gsZs"><button class="gsZ" data-a="up" data-k="${t.k}" aria-label="Move ${esc(gsName(t))} up a layer" title="Up a layer"${t.z===n-1?' disabled':''}>↑</button><button class="gsZ" data-a="down" data-k="${t.k}" aria-label="Move ${esc(gsName(t))} down a layer" title="Down a layer"${t.z===0?' disabled':''}>↓</button></span>`:'')+
		(g?`<button class="gsPw${g.on?' gsOnP':''}" data-a="pwr" data-k="${t.k}" aria-label="Power ${g.on?'off':'on'}" aria-pressed="${!!g.on}"><i class="icons">&#xe08f;</i></button>`:'')+`</div>`+
		`<div class="gsC2">LED ${t.start}–${e-1} · ${len} LED${len==1?'':'s'} · <span title="${d[0]}">${d[1]} ${d[0]}</span>${lay?` · <b class="gsLy">${gsLayerName(t)}</b>`:''}</div>`+
		(g?`<div class="gsC3"><button class="gsFxB" data-a="fx" data-k="${t.k}" aria-label="Effect of ${esc(gsName(t))}: ${esc(gsFx(g.fx))}. Change"><span>${esc(gsFx(g.fx))}</span><i aria-hidden="true">›</i></button><input type="range" class="noslide gsR" min="1" max="255" value="${g.bri}" style="--p:${(g.bri-1)/2.54}%" data-a="bri" data-k="${t.k}" aria-label="Brightness of ${esc(gsName(t))}"></div>`:`<div class="gsC3"><span class="gsMuted">Effect and brightness available after Apply</span></div>`)+
		// Blending only matters for a layer drawn over another one.
		(lay&&g&&gs.draft.some(u=>u.z<t.z&&u.start<t.stop&&t.start<u.stop)?`<label class="gsBmL">Blend with layers below<select class="gsBm" data-a="bm" data-k="${t.k}">${GS_BM.map((x,i)=>`<option value="${i}"${(g.bm||0)===i?' selected':''}>${x}</option>`).join('')}</select></label>`:'')+
		`<div class="gsC4"><button class="btn btn-s" data-a="ident" data-k="${t.k}">${gsP&&gsP.k===t.k?'Stop':'Identify'}</button><button class="btn btn-s" data-a="edit" data-k="${t.k}">Edit</button><button class="btn btn-s" data-a="more" data-k="${t.k}" aria-label="More actions">•••</button></div></div>`;
	}
	gId('gsCards').innerHTML=h;
}
function gsBulkBar(){
	let b=gId('gsBulk');
	gId('gsTools').querySelector('[data-a=bulk]').classList.toggle('gsAct',gs.bulk);
	if(!gs.bulk){b.innerHTML='';return}
	for(let k of gs.pick)if(!gsItem(k))gs.pick.delete(k);
	let n=gs.pick.size,sets=[...new Set(gs.live.map(g=>g.set||0))];
	b.innerHTML=`<div class="gsBT"><b>${n} segment${n==1?'':'s'} selected</b><button class="btn btn-s" data-a="bulk">Done</button></div>`+
	`<div class="gsChips">${[['all','All'],['none','None'],['odd','Odd'],['even','Even'],['inv','Invert'],['third','Every third']].map(([a,l])=>`<button data-a="s:${a}">${l}</button>`).join('')}`+
	(sets.length>1?sets.map(s=>`<button data-a="s:g${s}">Group ${'ABCD'[s]}</button>`).join(''):'')+`</div>`+
	`<div class="gsBA"><button class="btn" data-a="b:col" ${n?'':'disabled'}>Color</button><button class="btn" data-a="b:fx" ${n?'':'disabled'}>Effect</button><button class="btn" data-a="b:dir" ${n?'':'disabled'}>Direction</button><button class="btn" data-a="b:more" ${n?'':'disabled'}>More</button></div>`;
}

// ---------- layout operations ----------
function gsTake(list,a){ // free ids of replaced live segments are reused so they keep their look
	let ids=list.filter(t=>t.id!=null).map(t=>t.id).sort((x,y)=>x-y);
	for(let r of a)if(ids.length)r.id=ids.shift(),r.k='L'+r.id;
	return a;
}
function gsAdd(){
	let g=gsGaps().sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
	if(g){
		let t=gsNew({start:g[0],stop:g[1]});
		gsDo(()=>{gs.draft.push(t)});gs.sel=t.k;gsRender();
		gsToast(`Added a segment for LED ${g[0]}–${g[1]-1}`);
		return;
	}
	let big=gs.draft.slice().sort((a,b)=>(b.stop-b.start)-(a.stop-a.start))[0];
	if(!big||big.stop-big.start<2)return gsToast('No room for another segment');
	gsSplit(big.k);
	gsToast('All LEDs were assigned, so the largest segment was split');
}
function gsSplit(k){
	let t=gsItem(k||gs.sel);
	if(!t)return gsToast('Tap a segment first, then Split');
	if(t.stop-t.start<2)return gsToast('This segment is too short to split');
	let m=t.start+((t.stop-t.start)>>1),u=gsNew({...gsGeo(t),z:t.z+.5,start:m,n:t.n?t.n+' 2':''});
	gsDo(()=>{t.stop=m;gs.draft.push(u)});
	gs.sel=u.k;gsRender();
}
function gsDup(k){
	let t=gsItem(k);if(!t)return;
	let len=t.stop-t.start,N=gsN(),s=t.stop+len<=N?t.stop:t.start;
	let u=gsNew({...gsGeo(t),start:s,stop:s+len,n:t.n?t.n+' copy':''});
	gsDo(()=>{gs.draft.push(u)});gs.sel=u.k;gsRender();
	gsToast(s===t.start?'Copy overlaps the original: there was no room after it':'Copy placed right after the original');
}
// Stacking order: up, down, top or bottom. Part of the draft, so Undo and Apply cover it.
function gsLayer(k,how){
	let t=gsItem(k);if(!t)return;
	let a=gs.draft.slice().sort((x,y)=>x.z-y.z),i=a.indexOf(t),j=how==='top'?a.length-1:how==='bottom'?0:i+(how==='up'?1:-1);
	if(j<0||j>=a.length||j===i)return;
	gsDo(()=>{a.splice(i,1);a.splice(j,0,t);a.forEach((x,n)=>x.z=n)});
	gsToast(`${gsName(t)}: ${gsLayerName(t).toLowerCase()}. Tap Apply to keep.`);
	let c=gId('gsCards').querySelector(`.gsC[data-k="${k}"]`);
	(gs.kb==='grip'?c?.querySelector('.gsGrip'):c?.querySelector(`[data-a=${how==='down'||how==='bottom'?'down':'up'}]:not(:disabled)`))?.focus();
	gs.kb='';
}
// Put t at stacking position z without recording an undo step (drags record one at the end).
function gsRestack(t,z){
	if(t.z===z)return false;
	let a=gs.draft.slice().sort((x,y)=>x.z-y.z);
	a.splice(a.indexOf(t),1);a.splice(z,0,t);a.forEach((x,n)=>x.z=n);
	return true;
}
// Card grip: drag a card over another to take its layer; the list and the lanes follow as you go.
function gsCardDown(ev){
	let g=ev.target.closest('.gsGrip');if(!g)return;
	ev.preventDefault();
	let t=gsItem(g.dataset.k);if(!t)return;
	gs.cd={k:t.k,z0:t.z,snap:gsClone(gs.draft)};
	gId('gsCards').setPointerCapture(ev.pointerId);
	g.closest('.gsC').classList.add('gsDrag');
}
function gsCardMove(ev){
	let cd=gs.cd;if(!cd)return;
	// Scroll the page near the top and bottom of the window, for long lists on phones.
	if(ev.clientY<60)scrollBy(0,-12);else if(ev.clientY>innerHeight-60)scrollBy(0,12);
	let over=d.elementFromPoint(ev.clientX,ev.clientY)?.closest('#gsCards .gsC'),t=gsItem(cd.k);
	if(!over||!t||over.dataset.k===cd.k)return;
	if(gsRestack(t,gsItem(over.dataset.k).z)){gsCards();gsTrack()}
}
function gsCardUp(){
	let cd=gs.cd;if(!cd)return;
	gs.cd=null;
	let t=gsItem(cd.k);
	if(t&&t.z!==cd.z0){gs.hist.push(cd.snap);gs.fut=[];gsToast(`${gsName(t)}: ${gsLayerName(t).toLowerCase()}. Tap Apply to keep.`)}
	gsRender();
	gId('gsCards').querySelector(`.gsC[data-k="${cd.k}"] .gsGrip`)?.focus({preventScroll:true});
}
function gsCardKey(ev){
	let g=ev.target.closest('.gsGrip');
	if(!g||!['ArrowUp','ArrowDown'].includes(ev.key))return;
	ev.preventDefault();
	gs.kb='grip';
	gsLayer(g.dataset.k,ev.key==='ArrowUp'?'up':'down');
}
// Move without resizing: to either end or the middle of the strip.
function gsPlace(k,where){
	let t=gsItem(k),N=gsN();if(!t)return;
	let L=Math.min(t.stop,N)-t.start,s=where==='start'?0:where==='end'?N-L:Math.floor((N-L)/2);
	if(s===t.start)return gsToast(`${gsName(t)} is already there`);
	gsDo(()=>{t.start=s;t.stop=s+L});
	gsToast(`${gsName(t)} now covers LED ${s}–${s+L-1}`);
}
// Make side by side: this segment keeps its LEDs; segments under or over it are trimmed around it,
// and one that spans it is split in two.
function gsSide(k){
	let t=gsItem(k);if(!t)return;
	let ov=gs.draft.filter(u=>u!==t&&u.start<t.stop&&t.start<u.stop),inside=ov.filter(u=>u.start>=t.start&&u.stop<=t.stop);
	if(!ov.length)return gsToast(`${gsName(t)} doesn't overlap another segment`);
	if(inside.length===ov.length)return gsToast(`${inside.map(gsName).join(', ')} ${inside.length>1?'lie':'lies'} inside ${gsName(t)}. Move or delete ${inside.length>1?'them':'it'} first.`);
	gsDo(()=>{for(let u of ov){
		if(inside.includes(u))continue;
		if(u.start<t.start&&u.stop>t.stop){gs.draft.push(gsNew({...gsGeo(u),z:u.z+.5,start:t.stop,n:u.n?u.n+' 2':''}));u.stop=t.start}
		else if(u.start<t.start)u.stop=t.start;
		else u.start=t.stop;
	}});
	gsToast(inside.length?`Trimmed around ${gsName(t)}. ${inside.map(gsName).join(', ')} still ${inside.length>1?'lie':'lies'} inside it.`:`Segments around ${gsName(t)} were trimmed to fit beside it`);
}
// Start over: a new layout as a draft (Undo, Discard and Apply work as usual), or new looks at once.
function gsReset(){
	gsMenu('Start over',[
		['One segment for the whole strip',()=>gsResetTo('one'),'','Keeps the main segment’s effect and colors'],
		['One segment per LED output',()=>gsResetTo('out'),'','Like WLED’s Reset segments'],
		['Keep the layout, reset the looks',()=>gsMenu('Reset every segment’s look?',[
			[`Reset ${gs.live.length} segment${gs.live.length==1?'':'s'}`,gsResetLooks,'danger','Turns every segment on at full brightness with Normal blending and the main segment’s effect and colors. Applies now and can’t be undone.'],
			['Cancel',()=>{}]]),'','Every segment gets the main segment’s look']
	]);
}
async function gsResetTo(how){
	let N=gsN(),old=gs.draft,main=old.find(t=>t.id===gs.main)||old.find(t=>t.id!=null)||old[0];
	let one=()=>[{...main,start:0,stop:N,rev:false,mi:false,grp:1,spc:0,of:0,z:0}];
	let rows=one();
	if(how==='out'){
		if(!gsIns)await gsLoadIns();
		let ins=(gsIns||[]).filter(o=>o.start<N).sort((a,b)=>a.start-b.start);
		if(ins.length>1)rows=gsTake(old,ins.map((o,i)=>gsNew({start:o.start,stop:Math.min(N,o.start+o.len),n:'Output '+(i+1)})));
	}
	gsDo(()=>{gs.draft=rows});
	gs.sel=rows[0].k;gsRender();
	gsToast(`${rows.length==1?`One segment covers all ${N} LEDs`:`${rows.length} segments, one per output`}. Tap Apply to keep, or Undo.`);
}
function gsResetLooks(){
	let main=gs.live.find(g=>g.id===gs.main)||gs.live[0];if(!main)return;
	let look={};for(let x of ['fx','pal','col','sx','ix','c1','c2','c3','o1','o2','o3'])if(main[x]!=null)look[x]=main[x];
	requestJson({seg:gs.live.map(g=>({id:g.id,...look,on:true,bri:255,bm:0,frz:false}))});
	gsToast('Every segment now has the main segment’s look');
}
function gsDel(keys){
	keys=[].concat(keys);
	if(gs.draft.length-keys.length<1)return gsToast('Keep at least one segment',true);
	gsDo(()=>{gs.draft=gs.draft.filter(t=>!keys.includes(t.k))});
	for(let k of keys)gs.pick.delete(k);
}
function gsFix(a){
	let [c,v]=a.split(':'),N=gsN();
	if(c==='trim')gsDo(()=>{let t=gsItem(v);t.stop=N;if(t.start>=N)t.start=N-1});
	if(c==='del')gsDel(v);
	if(c==='fill')gsDo(()=>{for(let [x,y] of gsGaps())gs.draft.push(gsNew({start:x,stop:y,z:-1}))}); // fillers go to the bottom
	if(c==='top')gsLayer(v,'top');
	if(c==='fixov'){
		let [p,q]=v.split(',').map(gsItem),[a2,b2]=p.start<=q.start?[p,q]:[q,p];
		if(b2.stop<=a2.stop)return gsToast(`${gsName(b2)} lies inside ${gsName(a2)}. Edit one of them instead.`);
		gsDo(()=>{b2.start=a2.stop});
	}
}
// Direction applies to existing segments at once and is shown on the strip with a moving light.
function gsSetDir(keys,i,alt){
	let a=gs.draft.filter(t=>keys.includes(t.k));
	if(!a.length)return;
	gsDo(()=>{a.forEach((t,j)=>{let d=GS_DIR[alt?(j%2):i];t.rev=!!d[2];t.mi=!!d[3]})});
	gs.hist[gs.hist.length-1].dirK=keys.slice();
	let live=gsDirLive(keys);
	if(a.length==1){
		let t=a[0];
		gsProbe(t.k,t.start,t.stop,false,3000,{rev:t.rev,mi:t.mi});
		gsToast(`${gsName(t)}: ${GS_DIR[gsDirI(t)][0]}`+(live?'':' (preview, tap Apply to keep)'));
	} else gsToast(live?`Direction set on ${live} segment${live==1?'':'s'}`:'Tap Apply to keep the new directions');
}
// Send the draft direction of these segments to the controller. Returns how many were sent.
function gsDirLive(keys){
	let seg=[];
	for(let t of gs.draft){
		if(!keys.includes(t.k)||t.id==null)continue;
		let g=gsLiveSeg(t);if(!g)continue;
		g.rev=t.rev;g.mi=t.mi;
		seg.push({id:t.id,rev:t.rev,mi:t.mi});
	}
	if(seg.length){gs.base=gsKey(gsLiveL());requestJson({seg});gsRender()}
	return seg.length;
}

// ---------- device requests ----------
function gsApply(){
	if(gsIssues().some(x=>x[0]==='err'))return gsToast('Fix the red warnings before applying',true);
	// The ids in use, lowest first, go to the layers from the bottom up: WLED draws higher ids on top.
	let N=gsN(),order=gs.draft.slice().sort((a,b)=>a.z-b.z),ids=gs.draft.filter(t=>t.id!=null).map(t=>t.id),nid=0;
	for(let t of order)if(t.id==null){while(ids.includes(nid))nid++;ids.push(nid)}
	ids.sort((a,b)=>a-b);
	let main=gs.live.find(g=>g.id===gs.main)||gs.live[0]||{},seg=[],mainId=null;
	for(let g of gs.live)if(!ids.includes(g.id))seg.push({id:g.id,stop:0});
	let out=order.map((t,i)=>{
		let id=ids[i],src=gsLiveSeg(t),o={id,start:t.start,stop:Math.min(t.stop,N),n:t.n,rev:t.rev,mi:t.mi,grp:t.grp,spc:t.spc,of:t.of};
		if(!src){
			for(let k of ['fx','pal','sx','ix','c1','c2','c3'])if(main[k]!=null)o[k]=main[k];
			if(main.col)o.col=main.col;
			o.on=true;o.bri=255;o.sel=false;o.bm=0;
		} else if(src.id!==id){
			// Reordered: this segment's effect, colors and options follow it to its new id.
			for(let [k,v] of Object.entries(src))if(!GS_SKIP.has(k))o[k]=v;
		}
		if(src&&src.id===gs.main)mainId=id;
		return o;
	});
	seg.push(...out.sort((a,b)=>a.id-b.id)); // new ids are appended in order
	let req={seg};
	if(mainId!=null&&mainId!==gs.main)req.mainseg=mainId;
	gs.applied=true;
	requestJson(req);
	gsToast('Segments applied');
}
function gsDiscard(){gs.hist.push(gsClone(gs.draft));gs.fut=[];gs.draft=gsLiveL();gsRender();gsEditFill()}
function gsSegReq(keys,o){
	let seg=gs.draft.filter(t=>keys.includes(t.k)&&t.id!=null).map(t=>({id:t.id,...(typeof o==='function'?o(t):o)}));
	if(seg.length)requestJson({seg});
	else gsToast('Apply your changes first',true);
}
function gsSelect(keys){ // make the chosen segments the target of the Colors and Effects tabs
	let ids=gs.draft.filter(t=>keys.includes(t.k)&&t.id!=null).map(t=>t.id);
	if(!ids.length){gsToast('Apply your changes first',true);return false}
	requestJson({mainseg:ids[0],seg:gs.live.map(g=>({id:g.id,sel:ids.includes(g.id)}))});
	return true;
}
function gsCopy(k){
	let g=gsLiveSeg(gsItem(k));
	if(!g)return gsToast('Apply your changes first',true);
	gs.clip={};for(let x of GS_LOOK)if(g[x]!=null)gs.clip[x]=g[x];
	gsToast(`Copied settings from ${gsName(gsItem(k))}`);
}
function gsPaste(keys){
	if(!gs.clip)return gsToast('Copy settings from a segment first',true);
	gsSegReq(keys,{...gs.clip,on:true});
}

// Temporary overlay: ~gd0 dims the whole strip (multiply), ~gd1 lights the range on top.
async function gsPost(o){
	let r=await fetch(getURL('/json/state'),{method:'post',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)});
	if(!r.ok)throw new Error('HTTP '+r.status);
	return r.json();
}
function gsHi(a,b,ends,dir){
	let len=b-a,o={start:a,stop:b,n:'~gd1',grp:1,spc:0,of:0,rev:false,mi:false,on:true,bri:255,sel:false,fx:0,bm:0,frz:false,col:[[200,200,200],[0,0,0],[0,0,0]]};
	// Lighthouse: one light with a tail running from the segment's first LED, so reverse and mirror are visible.
	if(dir)Object.assign(o,{fx:41,sx:200,ix:160,rev:!!dir.rev,mi:!!dir.mi,col:[[255,255,255],[0,0,0],[0,0,0]]});
	else if(ends)o.i=len>2?[0,'00FF00',1,len-1,'C8C8C8',len-1,'FF0000']:len>1?[0,'00FF00',1,'FF0000']:[0,'00FF00'];
	return o;
}
async function gsProbe(k,a,b,ends,ms,dir){
	b=Math.min(b,gsN());if(b<=a)return;
	if(gsP&&gsP.busy){gsP.next=[k,a,b,ends,ms,dir];return}
	let first=!gsP;
	if(first){
		let base=gs.raw+1;
		if(maxSeg&&base>=maxSeg)return gsToast('Segment limit reached: delete a segment to light up segments on the strip',true);
		gsP={k,busy:true,wasOff:!isOn,dim:!maxSeg||base+1<maxSeg};
	}
	clearTimeout(gsP.t);
	gsP.k=k;gsP.busy=true;
	try{
		if(first){
			let seg=[];
			if(gsP.dim)seg.push({id:gs.raw+1,n:'~gd0',start:0,stop:gsN(),grp:1,spc:0,of:0,rev:false,mi:false,on:true,bri:255,sel:false,fx:0,bm:6,frz:false,col:[[40,40,40],[0,0,0],[0,0,0]]});
			seg.push({id:gs.raw+1+seg.length,...gsHi(a,b,ends,dir)});
			let s=await gsPost({tt:0,on:true,seg,v:true});
			gsP.ids=(s.seg||[]).filter(gsTmp).map(g=>g.id);
			gsP.hi=(s.seg||[]).find(g=>g.n==='~gd1')?.id;
		} else if(gsP.hi!=null) await gsPost({tt:0,seg:[{id:gsP.hi,...gsHi(a,b,ends,dir)}]});
	}catch(e){gsToast('Could not reach the controller',true)}
	if(!gsP)return;
	gsP.busy=false;
	if(gsP.stop)return gsStop();
	if(gsP.next){let n=gsP.next;gsP.next=null;return gsProbe(...n)}
	gsP.t=setTimeout(gsStop,ms||6000);
	if(!gs.hold)gsCards();
}
async function gsStop(){
	if(!gsP)return;
	if(gsP.busy){gsP.stop=true;return}
	let p=gsP;clearTimeout(p.t);gsP=null;
	try{
		let o={tt:0,seg:(p.ids||[]).sort((a,b)=>b-a).map(id=>({id,stop:0}))};
		if(p.wasOff)o.on=false;
		await gsPost(o);
	}catch(e){}
	gsClean();
	if(!gs.hold)gsCards();
	let l=gId('gsLocBtn');if(l)l.textContent='Light up LED';
}
async function gsClean(){ // remove overlays left by an interrupted session
	if(gsP)return;
	try{
		let s=await (await fetch(getURL('/json/state'))).json(),ids=(s.seg||[]).filter(gsTmp).map(g=>g.id).sort((a,b)=>b-a);
		if(ids.length&&!gsP)await gsPost({tt:0,seg:ids.map(id=>({id,stop:0}))});
	}catch(e){}
}
function gsIdent(k){
	if(gsP&&gsP.k===k)return gsStop();
	let t=gsItem(k);if(!t)return;
	gsProbe(k,t.start,t.stop,true,6000);
	gsToast(`${gsName(t)}: green is the first LED, red the last`);
}

// ---------- drag, keys and taps ----------
function gsEdges(p){
	let N=gsN(),e=[],lo=0,hi=N;
	for(let t of gs.draft){
		if(t.start===p){e.push([t,'start']);hi=Math.min(hi,t.stop-1)}
		if(Math.min(t.stop,N)===p){e.push([t,'stop']);lo=Math.max(lo,t.start+1)}
	}
	return {e,lo,hi};
}
// A handle on the flat bar moves every edge at that LED; in the layers view it moves one segment's edge.
function gsGrip(h){
	if(!h.dataset.k)return gsEdges(+h.dataset.p);
	let t=gsItem(h.dataset.k),f=h.dataset.f;
	return {e:[[t,f]],lo:f==='start'?0:t.start+1,hi:f==='start'?t.stop-1:gsN()};
}
function gsLed(ev){let r=gId('gsTrack').getBoundingClientRect();return (ev.clientX-r.left)/r.width*gsN()}
function gsDown(ev){
	let h=ev.target.closest('.gsH');
	if(h){
		ev.preventDefault();
		let p=+h.dataset.p,{e,lo,hi}=gsGrip(h);
		if(lo>hi)return;
		gs.drag={p,cur:p,e,lo,hi,snap:gsClone(gs.draft),lay:gsLayered(),k:h.dataset.k,f:h.dataset.f};
		gId('gsView').setPointerCapture(ev.pointerId);
		gsTrack();return;
	}
	// Dragging a segment moves it. With a mouse any segment; on touch the selected one, so the bar still scrolls.
	let b=ev.target.closest('.gsBlk');
	if(b&&!gs.bulk&&(ev.pointerType==='mouse'||b.classList.contains('sel'))){
		let t=gsItem(b.dataset.k);
		if(t)gs.press={t,x:ev.clientX,y:ev.clientY,off:gsLed(ev)-t.start};
	}
}
// Snap a moved segment to the strip ends and other segments' edges within about 8 px.
function gsSnap(t,s,len){
	let tol=8/(gId('gsTrack').getBoundingClientRect().width/gsN()),best=null,N=gsN();
	for(let e of [0,N,...gs.draft.filter(u=>u!==t).flatMap(u=>[u.start,Math.min(u.stop,N)])])
		for(let c of [e,e-len])if(Math.abs(c-s)<=tol&&(best==null||Math.abs(c-s)<Math.abs(best-s)))best=c;
	return best??s;
}
function gsMove(ev){
	let pr=gs.press;
	if(pr&&!gs.drag){
		let dx=Math.abs(ev.clientX-pr.x),dy=Math.abs(ev.clientY-pr.y),lay=gsLayered();
		if(Math.max(dx,dy)<5)return;
		let t=pr.t;gs.press=null;
		gs.drag=lay&&dy>dx?{rz:t,cur:t.z,p:t.z,snap:gsClone(gs.draft),lay}:{mv:t,len:t.stop-t.start,off:pr.off,cur:t.start,p:t.start,snap:gsClone(gs.draft),lay};
		gId('gsView').setPointerCapture(ev.pointerId);
	}
	let g=gs.drag;if(!g)return;
	if(g.rz){ // up and down through the lanes changes the layer
		let L=gs.lane,r=gId('gsTrack').getBoundingClientRect(),i=gsC(Math.floor((ev.clientY-r.top-L.top+L.step/2)/L.step),0,L.n-1);
		if(gsRestack(g.rz,L.n-1-i)){g.cur=g.rz.z;gsTrack()}
		return;
	}
	if(g.mv){
		let s=gsC(Math.round(gsSnap(g.mv,Math.round(gsLed(ev)-g.off),g.len)),0,gsN()-g.len);
		if(s===g.cur)return;
		g.cur=s;g.mv.start=s;g.mv.stop=s+g.len;
		gsTrack();return;
	}
	let q=gsC(Math.round(gsLed(ev)),g.lo,g.hi);
	if(q===g.cur)return;
	g.cur=q;for(let [t,f] of g.e)t[f]=q;
	gsTrack();
}
function gsUp(){
	gs.press=null;
	let g=gs.drag;if(!g)return;
	gs.drag=null;
	if(g.cur!==g.p){gs.hist.push(g.snap);gs.fut=[];gsSort()}
	gsRender();
	if(g.mv)gId('gsTrack').querySelector(`.gsBlk[data-k="${g.mv.k}"]`)?.focus({preventScroll:true});
	if(g.rz&&g.cur!==g.p)gsToast(`${gsName(g.rz)}: ${gsLayerName(g.rz).toLowerCase()}. Tap Apply to keep.`);
}
function gsKeys(ev){
	if(!['ArrowLeft','ArrowRight'].includes(ev.key))return;
	let h=ev.target.closest('.gsH'),b=ev.target.closest('.gsBlk'),dx=(ev.key==='ArrowLeft'?-1:1)*(ev.shiftKey?10:1);
	if(b){ // move the whole segment
		ev.preventDefault();
		let t=gsItem(b.dataset.k),N=gsN();if(!t)return;
		let L=Math.min(t.stop,N)-t.start,s=gsC(t.start+dx,0,N-L);
		if(s===t.start)return;
		gsDo(()=>{t.start=s;t.stop=s+L});
		gId('gsTrack').querySelector(`.gsBlk[data-k="${t.k}"]`)?.focus();
		return;
	}
	if(!h)return;
	ev.preventDefault();
	let p=+h.dataset.p,{e,lo,hi}=gsGrip(h),q=gsC(p+dx,lo,hi),k=h.dataset.k,f=h.dataset.f;
	if(q===p)return;
	gsDo(()=>{for(let [t,f] of e)t[f]=q});
	gId('gsTrack').querySelector(k?`.gsH[data-k="${k}"][data-f="${f}"]`:`.gsH[data-p="${q}"]`)?.focus();
}
function gsPick(k,scroll){
	if(gs.bulk){gs.pick.has(k)?gs.pick.delete(k):gs.pick.add(k);gsRender();return}
	gs.sel=k;gsRender();
	let t=gsItem(k);
	if(t&&t.id!=null&&(gs.live.filter(g=>g.sel).length!==1||!gsLiveSeg(t).sel))gsSelect([k]);
	if(scroll)gId('gsCards').querySelector(`.gsC[data-k="${k}"]`)?.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function gsZoom(f){
	let v=gId('gsView'),c=(v.scrollLeft+v.clientWidth/2)/(v.scrollWidth||1);
	gs.zoom=gsC(gs.zoom*f,1,Math.max(1,gsN()/16));
	gsTrack();
	v.scrollLeft=c*v.scrollWidth-v.clientWidth/2;
}
function gsBulkPick(a){
	let all=gs.draft.map(t=>t.k),p=gs.pick;
	if(a==='all')all.forEach(k=>p.add(k));
	if(a==='none')p.clear();
	if(a==='inv')all.forEach(k=>p.has(k)?p.delete(k):p.add(k));
	if(['odd','even','third'].includes(a)){p.clear();all.forEach((k,i)=>{if(a==='third'?i%3==0:i%2==(a==='odd'?0:1))p.add(k)})}
	if(a[0]==='g'){p.clear();gs.draft.forEach(t=>{let g=gsLiveSeg(t);if(g&&(g.set||0)==+a[1])p.add(t.k)})}
	gsRender();
}
function gsClick(ev){
	let el=ev.target.closest('[data-a]');if(!el||el.disabled)return;
	let a=el.dataset.a,k=el.dataset.k,keys=[...gs.pick];
	if(a==='bri'||a==='pk'&&ev.type!=='change')return;
	if(el.tagName==='BUTTON'||a==='pk')ev.stopPropagation();
	switch(a){
		case 'pick':return gsPick(k,el.classList.contains('gsBlk'));
		case 'pk':return gsPick(k);
		case 'add':return gsAdd();
		case 'split':return gsSplit();
		case 'auto':return gsAuto();
		case 'tpl':return gsTplOpen();
		case 'tools':return gsMenu('Segment tools',[['Split',gsSplit],['Auto setup',gsAuto],['Layouts',gsTplOpen],['Start over…',gsReset]]);
		case 'up':case 'down':return gsLayer(k,a);
		case 'grip':return;
		case 'bulk':
			gs.bulk=!gs.bulk;
			if(gs.bulk){gs.pick=new Set(gs.draft.filter(t=>gsLiveSeg(t)?.sel).map(t=>t.k))}
			return gsRender();
		case 'undo':return gsUndo(true);
		case 'redo':return gsUndo(false);
		case 'apply':return gsApply();
		case 'discard':return gsDiscard();
		case 'pwr':{let g=gsLiveSeg(gsItem(k));return gsSegReq([k],{on:!g.on})}
		case 'ident':return gsIdent(k);
		case 'edit':return gsEdit(k);
		case 'more':return gsMoreMenu([k]);
		case 'fx':return gsFxOpen([k]);
		case 'b:fx':return gsFxOpen(keys);
		case 'b:col':if(gsSelect(keys))openTab(0);return;
		case 'b:dir':return gsMenu('Direction',[...GS_DIR.map((d,i)=>[d[1]+' '+d[0],()=>gsSetDir(keys,i)]),['→ ┃ ← Alternating',()=>gsSetDir(keys,0,true)]]);
		case 'b:more':return gsMoreMenu(keys);
	}
	if(a.startsWith('s:'))return gsBulkPick(a.slice(2));
	if(a.includes(':')||a==='fill')return gsFix(a);
}
function gsMoreMenu(keys){
	let one=keys.length===1,t=gsItem(keys[0]);
	gsMenu(one?gsName(t):`${keys.length} segments`,[
		['Turn on',()=>gsSegReq(keys,{on:true})],
		['Turn off',()=>gsSegReq(keys,{on:false})],
		one&&gs.draft.length>1&&['Bring to front',()=>gsLayer(keys[0],'top')],
		one&&gs.draft.length>1&&['Send to back',()=>gsLayer(keys[0],'bottom')],
		one&&gsLayered()&&t.z<gs.draft.length-1&&['Up a layer',()=>gsLayer(keys[0],'up')],
		one&&gsLayered()&&t.z>0&&['Down a layer',()=>gsLayer(keys[0],'down')],
		one&&['Move to start',()=>gsPlace(keys[0],'start')],
		one&&['Center on strip',()=>gsPlace(keys[0],'center')],
		one&&['Move to end',()=>gsPlace(keys[0],'end')],
		one&&gs.draft.some(u=>u!==t&&u.start<t.stop&&t.start<u.stop)&&['Make side by side',()=>gsSide(keys[0])],
		one&&['Duplicate',()=>gsDup(keys[0])],
		one&&['Split in half',()=>gsSplit(keys[0])],
		['Copy settings',()=>gsCopy(keys[0])],
		['Paste settings',()=>gsPaste(keys)],
		['Repeat as a pattern…',()=>{gs.pick=new Set(keys);gsAuto('repeat')}],
		[one?'Delete':'Delete selected',()=>gsDel(keys),'danger']
	].filter(Boolean));
}

// ---------- sheets ----------
function gsSheet(id,title,done='Done'){
	let s=gId(id);
	if(s)return s;
	s=d.createElement('dialog');s.id=id;s.className='sheet gsSheet';
	s.innerHTML=`<div class="sheeth"><span>${title}</span><button class="btn btn-s" data-x>${done}</button></div><div class="gsBody"></div>`;
	s.addEventListener('click',e=>{
		if(e.target.closest('[data-x]'))return s.close();
		let r=s.getBoundingClientRect();
		if(e.target===s&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))s.close();
	});
	d.body.append(s);
	return s;
}
function gsMenu(title,items){
	let s=gsSheet('gsAct','');
	s.querySelector('.sheeth span').textContent=title;
	let b=s.querySelector('.gsBody');
	b.replaceChildren(...items.map(([l,fn,c,sub])=>{
		let x=d.createElement('button');x.className='btn gsMi '+(c||'');x.textContent=l;
		if(sub){let m=d.createElement('small');m.textContent=sub;x.append(m)}
		x.onclick=()=>{s.close();fn()};return x}));
	s.showModal();
}

// Edit drawer
function gsEdit(k){
	gs.edit=k;
	let s=gsSheet('gsEdit','Edit Segment'),N=gsN();
	s.querySelector('.gsBody').innerHTML=
	`<label class="gsF">Name<input id="gsEn" type="text" maxlength="${lastinfo.arch=='esp8266'?32:64}" placeholder="e.g. Garage Left" autocomplete="off"></label>`+
	`<div class="gsRow"><label class="gsF">First LED<input id="gsEs" type="number" inputmode="numeric" min="0" max="${N-1}"></label><label class="gsF">Last LED<input id="gsEe" type="number" inputmode="numeric" min="0" max="${N-1}"></label><label class="gsF">LEDs<input id="gsEl" type="number" inputmode="numeric" min="1" max="${N}"></label></div>`+
	`<p class="gsHint"><span>Changing the first LED moves the segment; the others resize it.</span><button class="btn btn-s" data-e="ident">Identify</button></p>`+
	`<div class="gsLbl">Direction <span id="gsEdirN" class="gsMuted"></span></div><div class="gsDirs">${GS_DIR.map((x,i)=>`<button class="btn" data-e="dir${i}"><b>${x[0]}</b><small>${['● → → → ●','● ← ← ← ●','● ← ◆ → ●','● → ◆ ← ●'][i]}</small></button>`).join('')}</div>`+
	`<div id="gsElive"><div class="gsLbl">Brightness <span id="gsEbv"></span></div><input id="gsEb" type="range" class="noslide gsR" min="1" max="255">`+
	`<div class="gsLbl">Effect</div><button class="btn pick" data-e="fx"><span class="pickn" id="gsEfx"></span></button>`+
	`<div class="gsLbl">Color</div><div class="gsCols">${GS_COL.map((c,i)=>`<button data-e="c${i}" style="background:rgb(${c})" aria-label="Color ${['red','green','blue','purple','yellow','white'][i]}"></button>`).join('')}<button data-e="cmore" aria-label="More colors">+</button></div></div>`+
	`<p id="gsEnew" class="gsHint">Brightness, effect and color become available after Apply.</p>`+
	`<details id="gsLoc"><summary>Find LEDs on the strip</summary><p class="gsHint">Move the slider until the lit LED reaches the spot, then set it as this segment's start or end.</p>`+
	`<div class="gsLocN" id="gsLocN"></div><div class="gsSteps">${[-10,-1,1,10].map(v=>`<button class="btn btn-s" data-e="st${v}">${v>0?'+':'−'}${Math.abs(v)}</button>`).join('')}</div>`+
	`<input id="gsLocR" type="range" class="noslide gsR" min="0" max="${N-1}" value="0" aria-label="LED to light up">`+
	`<div class="gsRow"><button class="btn" data-e="lstart">Set as Start</button><button class="btn" data-e="lend">Set as End</button></div><button class="btn btn-s" id="gsLocBtn" data-e="lshow">Light up LED</button></details>`+
	`<details id="gsAdv"><summary>Advanced settings</summary>`+
	`<div class="gsRow"><label class="gsF">Grouping<input id="gsEg" type="number" min="1" max="255"></label><label class="gsF">Spacing<input id="gsEsp" type="number" min="0" max="255"></label><label class="gsF">Offset<input id="gsEo" type="number" min="0"></label></div>`+
	`<div id="gsEadv"><label class="check gsTg">Freeze effect<input type="checkbox" id="gsEfz"><span class="checkmark"></span></label>`+
	`<div class="gsLbl">Segment group</div><div class="gsSets">${'ABCD'.split('').map((x,i)=>`<button class="btn btn-s" data-e="set${i}">${x}</button>`).join('')}</div>`+
	`<label class="gsF">Blend mode<select id="gsEbm">${['Top/Default','Bottom/None','Add','Subtract','Difference','Average','Multiply','Divide','Lighten','Darken','Screen','Overlay','Hard Light','Soft Light','Dodge','Burn','Stencil'].map((x,i)=>`<option value="${i}">${x}</option>`).join('')}</select></label>`+
	`<label class="gsF">Sound simulation<select id="gsEsi">${['BeatSin','WeWillRockYou','10/13','14/3'].map((x,i)=>`<option value="${i}">${x}</option>`).join('')}</select></label></div>`+
	`<p class="gsHint">Matrix (2D) options such as mapping and transpose appear in the classic editor on matrix setups.</p></details>`+
	`<div class="gsRow gsEnd"><button class="btn" data-e="dup">Duplicate</button><button class="btn danger" data-e="del">Delete</button></div>`;
	if(!s.dataset.w){
		s.dataset.w=1;
		s.addEventListener('click',gsEditClick);
		s.addEventListener('change',gsEditChange);
		s.addEventListener('input',gsEditInput);
		s.addEventListener('close',()=>{gs.edit='';if(gsP&&gsP.k==='loc')gsStop()});
	}
	s.showModal();
	gsEditFill(true);
}
function gsEditFill(force){
	let s=gId('gsEdit');
	if(!s||!s.open)return;
	let t=gsItem(gs.edit);
	if(!t){s.close();return}
	let g=gsLiveSeg(t),N=gsN(),f=s.contains(d.activeElement)&&!force?d.activeElement:null,set=(id,v)=>{let e=gId(id);if(e&&e!==f)e.value=v};
	set('gsEn',t.n);set('gsEs',t.start);set('gsEe',Math.min(t.stop,N)-1);set('gsEl',t.stop-t.start);set('gsEg',t.grp);set('gsEsp',t.spc);set('gsEo',t.of);
	let di=gsDirI(t);
	s.querySelectorAll('.gsDirs button').forEach((b,i)=>b.classList.toggle('gsAct',i===di));
	gId('gsEdirN').textContent=g?'· applies now':'· preview only, tap Apply to keep';
	gId('gsElive').hidden=!g;gId('gsEnew').hidden=!!g;gId('gsEadv').hidden=!g;
	if(g){
		set('gsEb',g.bri);gsFill(gId('gsEb'));gId('gsEbv').textContent=Math.round(g.bri/2.55)+'%';
		gId('gsEfx').textContent=gsFx(g.fx);
		gId('gsEfz').checked=!!g.frz;
		set('gsEbm',g.bm||0);set('gsEsi',g.si||0);
		s.querySelectorAll('.gsSets button').forEach((b,i)=>b.classList.toggle('gsAct',i===(g.set||0)));
		let c=(g.col&&g.col[0])||[];
		s.querySelectorAll('.gsCols button').forEach((b,i)=>b.classList.toggle('gsAct',!!GS_COL[i]&&GS_COL[i].every((v,j)=>v===c[j])));
	}
	if(force)gsLocSet(t.start,false);
}
function gsLocSet(p,show=true){
	let N=gsN();p=gsC(p,0,N-1);
	gId('gsLocR').value=p;gsFill(gId('gsLocR'));
	gId('gsLocN').textContent=`LED ${p} of ${N}`;
	if(show){gsProbe('loc',p,p+1,false,90000);gId('gsLocBtn').textContent='Lit up on the strip';}
}
function gsEditClick(ev){
	let b=ev.target.closest('[data-e]');if(!b)return;
	let e=b.dataset.e,k=gs.edit,t=gsItem(k),N=gsN(),p=+gId('gsLocR').value;
	if(!t)return;
	if(e.startsWith('dir'))return gsSetDir([k],+e[3]);
	if(e.startsWith('st'))return gsLocSet(p+ +e.slice(2));
	if(e.startsWith('set'))return gsSegReq([k],{set:+e[3]});
	if(e==='fx')return gsFxOpen([k]);
	if(e==='cmore'){if(gsSelect([k])){gId('gsEdit').close();openTab(0)}return}
	if(e[0]==='c')return gsSegReq([k],{col:[GS_COL[+e[1]]],on:true});
	switch(e){
		case 'ident':return gsIdent(k);
		case 'lshow':return gsLocSet(p);
		case 'lstart':
			if(p>=t.stop)gsDo(()=>{t.start=p;t.stop=p+1});else gsDo(()=>{t.start=p});
			return gsToast(`Starts at LED ${p}`);
		case 'lend':
			if(p<t.start)return gsToast('That LED is before the start. Set it as Start instead.',true);
			gsDo(()=>{t.stop=p+1});
			return gsToast(`Ends at LED ${p}`);
		case 'dup':gId('gsEdit').close();return gsDup(k);
		case 'del':gId('gsEdit').close();return gsDel(k);
	}
}
function gsEditInput(ev){
	let id=ev.target.id,t=gsItem(gs.edit);if(!t)return;
	if(id==='gsEb')gId('gsEbv').textContent=Math.round(ev.target.value/2.55)+'%';
	if(id==='gsLocR')gsLocSet(+ev.target.value);
}
function gsEditChange(ev){
	let id=ev.target.id,t=gsItem(gs.edit),N=gsN(),v=ev.target.value;if(!t)return;
	switch(id){
		case 'gsEn':return gsDo(()=>{t.n=v.trim()});
		case 'gsEs':{let s=gsC(gsNum(v),0,N-1),l=t.stop-t.start;return gsDo(()=>{t.start=s;t.stop=Math.min(N,s+l)})}
		case 'gsEl':return gsDo(()=>{t.stop=Math.min(N,t.start+gsC(gsNum(v),1,N))});
		case 'gsEe':return gsDo(()=>{t.stop=gsC(gsNum(v)+1,t.start+1,N)});
		case 'gsEg':return gsDo(()=>{t.grp=gsC(gsNum(v),1,255)});
		case 'gsEsp':return gsDo(()=>{t.spc=gsC(gsNum(v),0,255)});
		case 'gsEo':return gsDo(()=>{t.of=gsC(gsNum(v),0,Math.max(0,t.stop-t.start-1))});
		case 'gsEb':return gsSegReq([gs.edit],{bri:+v});
		case 'gsEfz':return gsSegReq([gs.edit],{frz:ev.target.checked});
		case 'gsEbm':return gsSegReq([gs.edit],{bm:+v});
		case 'gsEsi':return gsSegReq([gs.edit],{si:+v});
	}
}

// Auto setup. Every mode returns rows {n,len,rev,mi} laid out from the starting LED.
const GS_MODES=[['equal','Equal sections'],['fixed','Fixed LED count'],['custom','Custom lengths'],['output','By output'],['measure','By measurement'],['center','Center-out'],['repeat','Repeat pattern']];
// [name, purpose, parameter label, default, rows(L LEDs, parameter)]
const GS_TPL=[
	['Whole strip','One segment for every LED',0,0,L=>[{n:'All',len:L}]],
	['Roofline','Walls, eaves and peaks that light outward from each peak','Peaks',1,(L,k)=>{
		k=gsC(k,1,8);let r=[['Left wall',1],['Left eave',3]];
		for(let j=1;j<=k;j++){let s=k>1?' '+j:'';r.push([`Peak${s} left`,2,1],[`Peak${s} right`,2]);if(j<k)r.push([`Valley ${j}`,2])}
		r.push(['Right eave',3],['Right wall',1]);return gsWeigh(L,r)}],
	['Chromance','Repeating geometric edges','LEDs per edge',14,(L,p)=>Array.from({length:Math.floor(L/Math.max(1,p))},(_,i)=>({n:'Edge '+gsPad(i+1,L/p),len:Math.max(1,p)}))],
	['Hockey sticks','Blade, shaft and handle','Sticks',1,(L,k)=>{k=gsC(k,1,16);let r=[];for(let j=1;j<=k;j++){let s=k>1?`Stick ${j} `:'';r.push([s+'blade',5],[s+'shaft',13],[s+'handle',2])}return gsWeigh(L,r)}],
	['Lightbox','One segment per letter','Letters','GLOW',(L,w)=>{let c=[...String(w).replace(/\s/g,'')];return c.length?gsSplitL(L,c.length).map((n,i)=>({n:c[i],len:n})):[]}],
	['Center hub','Branches running outward from a center','Branches',6,(L,k)=>gsSplitL(L,gsC(k,1,64)).map((n,i)=>({n:'Branch '+(i+1),len:n}))],
	['Matrix','Rows of a zig-zag (serpentine) panel','Rows',8,(L,k)=>gsSplitL(L,gsC(k,1,64)).map((n,i)=>({n:'Row '+gsPad(i+1,k),len:n,rev:i%2==1}))]
];
function gsSplitL(L,k){k=Math.max(1,k);let b=Math.floor(L/k),r=L-b*k;return Array.from({length:k},(_,i)=>b+(i<r?1:0)).filter(x=>x>0)}
function gsWeigh(L,r){ // largest remainder split by weight
	let W=r.reduce((s,x)=>s+x[1],0),a=r.map(x=>L*x[1]/W),f=a.map(Math.floor),rest=L-f.reduce((s,x)=>s+x,0);
	a.map((x,i)=>[x-f[i],i]).sort((x,y)=>y[0]-x[0]).slice(0,rest).forEach(([,i])=>f[i]++);
	return r.map((x,i)=>({n:x[0],len:f[i],rev:!!x[2]})).filter(x=>x.len>0);
}
function gsRows(){
	let a=gsA,N=gsN(),lo=gsC(gsNum(a.start),0,N-1),hi=Math.min(N,lo+Math.max(1,gsNum(a.total)||N)),span=hi-lo,gap=a.gap?gsC(gsNum(a.gapN),0,N):0,rows=[],note='';
	let fixed=p=>{p=Math.max(1,p);let k=Math.floor((span+gap)/(p+gap));return Array(k).fill(0).map(()=>({len:p}))};
	let eq=k=>{k=gsC(k,1,span);return gsSplitL(span-gap*(k-1),k).map(len=>({len}))};
	switch(a.mode){
		case 'equal':rows=eq(gsNum(a.count));break;
		case 'fixed':rows=fixed(gsNum(a.per));break;
		case 'measure':{
			let m=parseFloat(a.len)*({in:.0254,ft:.3048,cm:.01,m:1}[a.unit]),p=Math.round(m*parseFloat(a.dens));
			note=p>0?`${p} LEDs per section`:'';rows=p>0?fixed(p):[];break}
		case 'custom':rows=String(a.list).split(/[\s,;]+/).map(gsNum).filter(x=>x>0).map(len=>({len}));break;
		case 'center':{
			let k=gsC(gsNum(a.count),1,Math.floor(span/2));
			for(let [i,L] of gsSplitL(span-gap*(k-1),k).entries()){let s=k>1?' '+(i+1):'',h=L>>1;rows.push({n:'Left'+s,len:h,rev:true},{n:'Right'+s,len:L-h,gap:i<k-1})}
			break}
		case 'tpl':{let T=GS_TPL[a.tpl];rows=T[4](span,T[2]=='Letters'?a.tp:gsNum(a.tp));break}
		case 'output':
			if(!gsIns)return {rows:[],note:'Reading outputs…',rem:0,lo:0,hi:N};
			return gsLay(gsIns.map((o,i)=>({n:`Output ${i+1}${o.pin&&o.pin.length?' · GPIO '+o.pin[0]:''}`,start:o.start,stop:o.start+o.len})),0,N,'');
		case 'repeat':{
			let P=gsSort(gs.draft.filter(t=>gs.pick.has(t.k)));
			if(!P.length)P=gs.draft.filter(t=>t.k===gs.sel);
			if(!P.length)return {rows:[],note:'Select the segments to repeat first',rem:0,lo:0,hi:N,keep:gs.draft};
			let s=Math.min(...P.map(t=>t.start)),e=Math.max(...P.map(t=>t.stop)),L=e-s,max=Math.floor((N-e)/L),c=gsNum(a.times)>0?Math.min(gsNum(a.times),max):max,out=[];
			for(let j=1;j<=c;j++)for(let t of P)out.push({...gsGeo(t),n:a.name?`${t.n||'Segment'} (${j+1})`:'',start:t.start+j*L,stop:t.stop+j*L});
			let keep=gs.draft.filter(t=>t.stop<=e||t.start>=e+c*L),rep=gs.draft.length-keep.length;
			return {rows:out,keep,rem:N-(e+c*L),lo:e,hi:N,note:`${P.length} segment${P.length>1?'s':''} (LED ${s}–${e-1}) repeated ${c} time${c==1?'':'s'}`+(rep?`, replacing ${rep} segment${rep>1?'s':''} after them`:'')};
		}
	}
	let p=lo,out=[],k=rows.length;
	rows.forEach((r,i)=>{
		if(p>=hi)return;
		let rev=!!r.rev!==(a.alt&&i%2==1),n=a.name?(r.n||`${a.prefix||'Segment'} ${gsPad(i+1,k)}`):'';
		out.push({n,start:p,stop:Math.min(hi,p+r.len),rev,mi:a.mi||!!r.mi});
		p+=r.len+(r.gap===false?0:gap);
	});
	if(rows.length>out.length||rows.reduce((s,r)=>s+r.len,0)+gap*(rows.length-1)>span)note=(note?note+'. ':'')+'Not everything fits: the last section was shortened or dropped';
	return gsLay(out,lo,hi,note);
}
function gsLay(rows,lo,hi,note){
	let used=rows.reduce((s,r)=>s+r.stop-r.start,0),keep=gs.draft.filter(t=>t.stop<=lo||t.start>=hi);
	if(gsA.mode==='output')keep=[];
	return {rows,lo,hi,rem:hi-lo-used,note,keep};
}
function gsAuto(mode){
	if(mode)gsA.mode=mode;
	if(!gsA.total||gsA.total>gsN())gsA.total=gsN();
	if(gsA.mode==='output'&&!gsIns)gsLoadIns();
	let s=gsSheet('gsAuto','Auto Setup','Close'),b=s.querySelector('.gsBody'),a=gsA,T=GS_TPL[a.tpl];
	let num=(k,l,x='')=>`<label class="gsF">${l}<input type="number" inputmode="numeric" data-g="${k}" value="${esc(a[k])}" ${x}></label>`;
	let ck=(k,l)=>`<label class="check gsTg">${l}<input type="checkbox" data-g="${k}" ${a[k]?'checked':''}><span class="checkmark"></span></label>`;
	let f='';
	if(a.mode==='equal'||a.mode==='center')f=num('count',a.mode==='center'?'Number of sections (each splits in two)':'Number of sections','min="1"');
	if(a.mode==='fixed')f=num('per','LEDs per section','min="1"');
	if(a.mode==='custom')f=`<label class="gsF">Lengths, in order<input type="text" data-g="list" value="${esc(a.list)}" placeholder="45, 60, 30, 45"></label>`;
	if(a.mode==='measure')f=`<div class="gsRow">${num('len','Section length','step="any" min="0"')}<label class="gsF">Unit<select data-g="unit">${['in','ft','cm','m'].map(u=>`<option ${u===a.unit?'selected':''}>${u}</option>`).join('')}</select></label></div>`+num('dens','LEDs per meter','min="1"');
	if(a.mode==='repeat')f=num('times','Repeat count (0 = until the end)','min="0"');
	if(a.mode==='tpl'&&T[2])f=T[2]==='Letters'?`<label class="gsF">Letters<input type="text" data-g="tp" value="${esc(a.tp)}"></label>`:num('tp',T[2],'min="1"');
	b.innerHTML=
	(a.mode==='tpl'?`<p class="gsHint"><b>Template: ${T[0]}</b> · ${T[1]}. <button class="btn btn-s" data-m="equal">Other modes</button></p>`:
	`<div class="gsModes">${GS_MODES.map(([m,l])=>`<button class="btn btn-s${m===a.mode?' gsAct':''}" data-m="${m}">${l}</button>`).join('')}</div>`)+
	(['output','repeat'].includes(a.mode)?'':`<div class="gsRow">${num('start','Starting LED',`min="0" max="${gsN()-1}"`)}${num('total','LEDs to use',`min="1" max="${gsN()}"`)}</div>`)+f+
	(a.mode==='output'?'<p class="gsHint">One segment for each LED output configured on the controller.</p>':'')+
	(a.mode==='repeat'?'<p class="gsHint">Copies the selected segments, keeping their spacing, after the last one.</p>':'')+
	`<div class="gsOpts">${ck('name','Automatically name segments')}${a.name&&!['tpl','output','center','repeat'].includes(a.mode)?`<label class="gsF">Name prefix<input type="text" data-g="prefix" value="${esc(a.prefix)}"></label>`:''}`+
	(['output','repeat'].includes(a.mode)?'':ck('alt','Alternate direction')+ck('mi','Mirror each segment')+ck('gap','Leave gaps between sections')+(a.gap?num('gapN','Gap size (LEDs)','min="0"'):''))+`</div>`+
	`<div id="gsAsum"></div><button class="btn gsPri gsGo" data-go>Generate Segments</button>`;
	if(!s.dataset.w){
		s.dataset.w=1;
		s.addEventListener('input',e=>{let k=e.target.dataset.g;if(!k)return;gsA[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;gsAsum()});
		s.addEventListener('change',e=>{if(['name','gap'].includes(e.target.dataset.g))gsAuto()});
		s.addEventListener('click',e=>{
			let m=e.target.closest('[data-m]');if(m)return gsAuto(m.dataset.m);
			if(e.target.closest('[data-go]'))gsGen();
		});
	}
	gsAsum();
	if(!s.open)s.showModal();
}
function gsAsum(){
	let r=gsRows(),N=gsN(),n=r.rows.length,tot=n+(r.keep||[]).length,el=gId('gsAsum');if(!el)return;
	let bar=[...(r.keep||[]).map(t=>[t,'#5558']),...r.rows.map((t,i)=>[t,GS_HUE[i%GS_HUE.length]])].map(([t,c])=>`<i style="left:${t.start/N*100}%;width:${(Math.min(t.stop,N)-t.start)/N*100}%;background:${c}"></i>`).join('');
	let kept=gsA.mode!=='repeat'&&r.keep&&r.keep.length?`<br>${r.keep.length} existing segment${r.keep.length>1?'s':''} outside LED ${r.lo}–${r.hi-1} will be kept.`:'';
	el.innerHTML=`<div class="gsMini">${bar}</div><p class="gsSum"><b>${n} segment${n==1?'':'s'} will be created</b><br>${r.rem} LED${r.rem==1?'':'s'} remaining${kept}${r.note?'<br>'+esc(r.note):''}</p>`+
	(maxSeg&&tot>maxSeg?`<p class="gsW err"><i></i><span>${tot} segments in total: this controller allows ${maxSeg}.</span></p>`:'');
	let go=gId('gsAuto').querySelector('[data-go]');go.disabled=!n||(maxSeg&&tot>maxSeg);
}
function gsGen(){
	let r=gsRows();if(!r.rows.length)return;
	let rep=gs.draft.filter(t=>!r.keep.includes(t)),rows=r.rows.map(x=>gsNew(x));
	gsTake(rep,rows);
	gsDo(()=>{gs.draft=[...r.keep,...rows]});
	gs.bulk=false;gs.sel=rows[0].k;
	gId('gsAuto').close();gsRender();
	gsToast(`${rows.length} segments ready: review them, then tap Apply`);
}
async function gsLoadIns(){
	try{let c=await (await fetch(getURL('/json/cfg'))).json();gsIns=(c.hw&&c.hw.led&&c.hw.led.ins||[]).filter(o=>o.len>0)}
	catch(e){gsIns=[];gsToast('Could not read the LED outputs',true)}
	if(gId('gsAuto')?.open)gsAsum();
}

// Templates and saved layouts
function gsSaved(){try{return JSON.parse(localStorage.getItem('gdLayouts')||'[]')}catch(e){return []}}
function gsTplOpen(){
	let s=gsSheet('gsTpl','Layouts'),b=s.querySelector('.gsBody'),L=gsSaved();
	b.innerHTML=`<div class="gsLbl">Templates</div><div class="gsTpls">${GS_TPL.map((t,i)=>`<button class="btn" data-t="${i}"><b>${t[0]}</b><small>${t[1]}</small></button>`).join('')}</div>`+
	`<div class="gsLbl">My layouts</div>${L.length?L.map((x,i)=>`<div class="gsSv"><span><b>${esc(x.name)}</b><small>${x.seg.length} segments · ${x.leds} LEDs</small></span><button class="btn btn-s" data-l="${i}">Load</button><button class="btn btn-s" data-r="${i}" aria-label="Delete ${esc(x.name)}">✕</button></div>`).join(''):'<p class="gsHint">Save the current layout to reuse it later or move it to another GlowDeck.</p>'}`+
	`<div class="gsRow"><input id="gsSvN" type="text" placeholder="Layout name" maxlength="32"><button class="btn btn-s" data-sv>Save current</button></div>`+
	`<div class="gsRow"><button class="btn btn-s" data-ex>Export file</button><label class="btn btn-s">Import file<input type="file" accept=".json,application/json" hidden data-im></label></div>`;
	if(!s.dataset.w){
		s.dataset.w=1;
		s.addEventListener('click',e=>{
			let x=e.target.closest('[data-t],[data-l],[data-r],[data-sv],[data-ex]');if(!x)return;
			let L=gsSaved();
			if(x.dataset.t!=null){let i=+x.dataset.t;Object.assign(gsA,{tpl:i,tp:GS_TPL[i][3],start:0,total:gsN(),alt:false,mi:false,gap:false,name:true});s.close();return gsAuto('tpl')}
			if(x.dataset.l!=null){s.close();return gsLoad(L[+x.dataset.l])}
			if(x.dataset.r!=null){L.splice(+x.dataset.r,1);localStorage.setItem('gdLayouts',JSON.stringify(L));return gsTplOpen()}
			if(x.dataset.sv!=null){
				let n=gId('gsSvN').value.trim()||`Layout ${L.length+1}`;
				L.unshift(gsExport(n));
				try{localStorage.setItem('gdLayouts',JSON.stringify(L.slice(0,20)))}catch(e){return gsToast('Storage unavailable',true)}
				gsToast('Layout saved in this browser');return gsTplOpen();
			}
			if(x.dataset.ex!=null){
				let a=d.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(gsExport(lastinfo.name||'GlowDeck'),null,1)],{type:'application/json'}));
				a.download=(lastinfo.name||'glowdeck').replace(/[^\w-]+/g,'_')+'-segments.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
			}
		});
		s.addEventListener('change',async e=>{
			if(!e.target.dataset.hasOwnProperty('im'))return;
			let f=e.target.files[0];e.target.value='';if(!f)return;
			try{let j=JSON.parse(await f.text());if(!Array.isArray(j.seg))throw 0;s.close();gsLoad(j)}catch(x){gsToast('Not a GlowDeck layout file',true)}
		});
	}
	if(!s.open)s.showModal();
}
function gsExport(name){return {gdLayout:1,name,leds:gsN(),seg:gs.draft.map(gsGeo)}}
function gsLoad(j){
	let N=gsN(),rows=j.seg.filter(x=>x.start<N&&x.stop>x.start).map(x=>gsNew({...gsGeo(x),stop:Math.min(N,x.stop)}));
	if(!rows.length)return gsToast('This layout has no LEDs within this controller',true);
	gsTake(gs.draft,rows);
	gsDo(()=>{gs.draft=rows});
	gsToast(j.leds!==N?`Layout was made for ${j.leds} LEDs: check it, then Apply`:'Layout loaded: tap Apply to use it');
}

function gsFill(t){t.style.setProperty('--p',(t.value-t.min)/((t.max-t.min)||1)*100+'%')}
function gsInit(){
	d.addEventListener('input',e=>{let t=e.target;if(t.classList&&t.classList.contains('gsR'))gsFill(t)});
	let r=gId('gsb');if(!r||r.dataset.w)return;
	r.dataset.w=1;
	r.addEventListener('click',gsClick);
	r.addEventListener('change',e=>{
		let el=e.target;
		if(el.dataset.a==='pk')return gsClick(e);
		if(el.dataset.a==='bri'){gs.hold=0;gsSegReq([el.dataset.k],{bri:+el.value})}
		if(el.dataset.a==='bm'){gsSegReq([el.dataset.k],{bm:+el.value});gsToast(`${gsName(gsItem(el.dataset.k))}: ${GS_BM[+el.value]} blend`)}
	});
	r.addEventListener('pointerdown',e=>{if(e.target.dataset.a==='bri')gs.hold=1});
	r.addEventListener('pointerup',()=>{if(gs.hold){gs.hold=0;setTimeout(gsRender,400)}});
	let c=gId('gsCards');
	c.addEventListener('pointerdown',gsCardDown);
	c.addEventListener('pointermove',gsCardMove);
	c.addEventListener('pointerup',gsCardUp);
	c.addEventListener('pointercancel',gsCardUp);
	c.addEventListener('keydown',gsCardKey);
	let v=gId('gsView');
	v.addEventListener('pointerdown',gsDown);
	v.addEventListener('pointermove',gsMove);
	v.addEventListener('pointerup',gsUp);
	v.addEventListener('pointercancel',gsUp);
	v.addEventListener('keydown',gsKeys);
	for(let t of ['touchstart','mousedown'])v.addEventListener(t,e=>e.stopPropagation()); // no tab swipe while dragging
	gId('gsSaveP').onclick=gsSaveP;
	setInterval(gsPvDraw,70);
	gId('gsZi').onclick=()=>gsZoom(2);
	gId('gsZo').onclick=()=>gsZoom(.5);
	window.addEventListener('resize',()=>{if(!gs.drag)gsTrack()});
	window.addEventListener('pagehide',()=>{if(gsP&&gsP.ids)fetch(getURL('/json/state'),{method:'post',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({tt:0,seg:gsP.ids.map(id=>({id,stop:0}))})})});
}
// AI: end

// Reuse WLED's original handlers and state in a single control sheet.
function gdNavInit(){
	const menu=gId('gdMenu'), dlg=d.createElement('dialog');

	dlg.id='gdNav';dlg.setAttribute('aria-label','Menu');
	dlg.innerHTML='<div class="gdNavH"><b>GLOW<span>DECK</span></b><button type="button" class="gdNavX" aria-label="Close menu">✕</button></div><p class="gdNavL">Quick toggles</p><div id="gdNavList"></div><p class="gdNavL">Manage</p><div id="gdNavManage"></div><p class="gdNavL" id="gdNavToolsL">Tools</p><div id="gdNavTools"></div><p class="gdNavL">Display</p><div id="gdNavPrefs"><button type="button" id="gdTheme" role="switch" aria-checked="false" onclick="gdTheme()"><i class="icons">&#xe2a6;</i><span class="tab-label">Light theme</span></button><button type="button" id="gdWideSw" role="switch" aria-checked="false" onclick="togglePcMode(true)"><i class="icons">&#xe23d;</i><span class="tab-label">Wide layout</span></button></div>';
	d.body.append(dlg);
	// Switches first, then places to go. Live preview stays on the header's eye button only.
	gId('gdNavList').append(...['buttonNl','buttonSync'].map(gId));
	gId('gdNavManage').append(...['buttonSched','buttonNodes','buttonI','installApp'].map(gId),...gId('top').querySelector('.btnwrap').children);
	gId('gdNavTools').append(...gId('btns').children);
	gId('buttonSr').hidden = true;
	gId('tune').addEventListener('input',gdReadouts);
	// Safari blurs a text input before delivering a tap on the submit button.
	const hex = gId('hexw');
	gId('hexc').onfocus = e=>{hex.classList.add('editing');e.target.select()};
	d.addEventListener('pointerdown', e=>{
		if(!hex.contains(e.target) && hex.classList.contains('editing')) {
			hex.classList.remove('editing');
			gId('hexc').blur();
			updatePSliders();
		}
	});
	for(const range of gId('tune').querySelectorAll('input')) range.setAttribute('aria-label',range.parentNode.title);
	gId('installApp').hidden = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
	gId('installApp').onclick=gdInstall;
	menu.onclick=()=>{gdThemeRow();dlg.showModal()};
	// a tap anywhere on a tool row, including its label, opens that tool
	gId('gdNavTools').addEventListener('click',e=>{let r=e.target.closest('#gdNavTools>div');if(r&&!e.target.closest('button'))r.querySelector('button').click()});
	dlg.addEventListener('click',e=>{
		if(e.target===dlg||e.target.closest('.gdNavX'))return dlg.close();
		let b=e.target.closest('button');
		// toggles stay open so the new state is visible
		if(b&&!['buttonNl','buttonSync','buttonSr','gdTheme','gdWideSw'].includes(b.id))dlg.close();
	});
	size();
}

// Keep the status label steady while a normal update is in flight.
function gdConn(c){
	const e=gId('connind');
	if(c==='y' && e.dataset.s) return;
	e.dataset.s=c;
	e.textContent = c==='r' ? 'Reconnecting…' : c==='y' ? 'Connecting…' : 'Connected';
}

function gdBriPct(v){
	gId('gdBriPct').textContent=Math.round(v/2.55)+'%';
	gId('sliderBri').setAttribute('aria-valuetext',gId('gdBriPct').textContent);
}

function gdTheme(){
	tglTheme();gdThemeRow();
}
function gdThemeRow(){
	let r=gId('gdTheme'),w=gId('gdWideSw');if(r)r.setAttribute('aria-checked',cfg.theme.base==='light');if(w)w.setAttribute('aria-checked',pcModeA);
}
// AI: end

// A single, resolution-independent light texture. The controller only sends
// these drawing instructions, and the canvas only redraws when resized.
function gdRibbons() {
	const el = gId('ribbons'), ctx = el.getContext('2d');
	const mobile = window.innerWidth<800;
	const w=el.width=mobile?1000:2200, h=el.height=mobile?340:300;
	const ink=ctx.createLinearGradient(mobile ? 160 : 300,0,mobile ? 1000 : 675,0);
	['#bfff52','#5cf698','#00dafa','#3577ff','#9144ff','#e139fc','#ff4e8b'].forEach((color,i)=>ink.addColorStop(i/6,color));
	ctx.strokeStyle=ink;
	ctx.globalCompositeOperation='lighter';
	ctx.scale(w/1000,h/300);
	// Older versions of Safari lack canvas filters. Keep only the fine lines there.
	const first = 'filter' in ctx ? -3 : 0;
	if(!first) el.style.filter='drop-shadow(0 0 5px #728cff)';
	for(let band=0; band<3; band++) {
		for(let i=first;i<68;i++) {
			const t=i<0 ? .5 : i/67;
			ctx.beginPath();
			ctx.moveTo(0,200);
			if(band===0) {
				ctx.bezierCurveTo(300,330+t*160,310,-120+t*250,490,126+t*20);
				ctx.bezierCurveTo(650,344-t*110,680,5-280*t,1000,140);
			} else if(band===1) {
				ctx.bezierCurveTo(330,40-t*220,375,398-210*t,505,202-54*t);
				ctx.bezierCurveTo(633,9+50*t,682,-104+t*180,1000,242);
			} else {
				ctx.bezierCurveTo(220,420,400,100+t*240,520,46+t*140);
				ctx.bezierCurveTo(647,-12+t*90,735,440-300*t,1000,80);
			}
			if(i<0) {
				ctx.globalAlpha=.24;
				ctx.lineWidth=[80,22,7][i+3];
				ctx.filter='blur('+[50,20,6][i+3]+'px)';
			} else {
				ctx.filter='none';
				ctx.globalAlpha=.045+.22*Math.pow(t,6)+(i%11===0 ? .16 : 0);
				ctx.lineWidth=.35+(.5+.5*Math.cos(i*.3));
			}
			ctx.stroke();
		}
	}
	ctx.globalCompositeOperation='destination-in';
	ctx.globalAlpha=1;
	const mask=ctx.createLinearGradient(0,0,1000,0);
	(mobile ? [[0,0],[.32,.04],[.64,.84],[1,.5]] : [[.13,0],[.29,.3],[.41,1],[.56,1],[.72,.1],[.96,0]])
		.forEach(([at,a])=>mask.addColorStop(at,'rgba(0,0,0,'+a+')'));
	ctx.fillStyle=mask;
	ctx.fillRect(0,0,1000,300);
}
gdRibbons();
matchMedia('(max-width:799px)').addEventListener('change',gdRibbons);

// The ESP32 serves HTTP. Only a secure origin can provide the worker.
let installPrompt;
window.addEventListener('beforeinstallprompt',event=>{
	event.preventDefault();
	installPrompt=event;
});
window.addEventListener('appinstalled',()=>gId('installApp').hidden=true);
function gdInstall(){
	if(installPrompt) {
		installPrompt.prompt();
		installPrompt=null;
	} else {
		gId('installTips').showModal();
	}
}

if(location.protocol.startsWith('http')) {
	const link=d.createElement('link');
	link.rel='manifest';
	if(window.isSecureContext) {
		d.querySelector('link[rel=apple-touch-icon]').href='/icon-192.png';
		link.href='/glowdeck.webmanifest';
		if('serviceWorker' in navigator)
			navigator.serviceWorker.register('/gd-sw.js').catch(e=>console.warn('GlowDeck offline page unavailable',e));
	} else {
		link.href='data:application/manifest+json,'+encodeURIComponent(JSON.stringify({
			name:'GlowDeck',short_name:'GlowDeck',display:'standalone',start_url:location.origin+'/',
			theme_color:'#0c0d10',background_color:'#0c0d10',
			icons:[{src:d.querySelector('link[rel="apple-touch-icon"]').href,type:'image/png',sizes:'180x180'}]
		}));
	}
	d.head.append(link);
}

// ---------- Curated holiday presets (built-in, no automatic slot writes) ----------
function gdHolidayHasFx(id){
 return Array.isArray(eJson)&&eJson.some(e=>Number(e.id)===id&&e.name!=='RSVD'&&!e.name.startsWith('Legacy alias:'));
}
function gdHolidaySupported(){return GD_HOLIDAY_CATALOG.some(t=>gdHolidayHasFx(t.native[1]))||gdSceneSupported()}
function gdHolidayItems(filter='all'){
 const list=[];
 GD_HOLIDAY_CATALOG.forEach((theme,i)=>{
  if(filter!=='all'&&filter!==String(i))return;
  if(gdHolidayHasFx(theme.native[1]))list.push({kind:'native',i,holiday:theme.holiday,...gdHolidayNative(theme)});
  if(gdSceneSupported()&&gdSceneVersion===2)list.push({kind:'timeline',i,holiday:theme.holiday,...gdHolidayScene(theme)});
 });
 return list;
}
async function gdHolidayOpen(){
 if(!gdHolidaySupported())return;
 let dlg=gId('gdHolidayDialog');
 if(!dlg){
  dlg=d.createElement('dialog');dlg.id='gdHolidayDialog';dlg.className='sheet gdHolidayDialog';dlg.setAttribute('aria-labelledby','gdHolidayTitle');
  dlg.innerHTML='<div class="sheeth"><span id="gdHolidayTitle">Holiday presets</span><button type="button" class="btn" id="gdHolidayClose">Close</button></div>'+
   '<label class="gdHolidayFilter">Holiday<select id="gdHolidayFilter"><option value="all">All holidays</option>'+GD_HOLIDAY_CATALOG.map((t,i)=>'<option value="'+i+'">'+t.holiday+'</option>').join('')+'</select></label>'+
   '<p id="gdHolidayNotice" role="status"></p><div id="gdHolidayList"></div>'+
   '<p class="gdSceneHelp">Play on your selected lights. Save as preset to keep an animation; timeline playback needs live-scene firmware for instant play.</p>';
  d.body.append(dlg);
  gId('gdHolidayClose').onclick=()=>dlg.close();
  gId('gdHolidayFilter').onchange=gdHolidayRender;
  gId('gdHolidayList').onclick=async e=>{
   const b=e.target.closest('button[data-kind]');if(!b||gdLiveBusy)return;
   const theme=GD_HOLIDAY_CATALOG[+b.dataset.theme],p=gdHolidayNative(theme);
   if(b.dataset.kind==='edit'||b.dataset.kind==='timeline'&&!gdLiveSupported){
    dlg.close();return gdSceneOpen(null,null,gdHolidayScene(theme).scene);
   }
   b.disabled=true;
   try{
    if(b.dataset.kind==='native'){
     await gdApplyState(gdSceneTargetSegs().map(g=>({id:g.id,...p.state})));
    }else{
     const targets=gdSceneTargetSegs().map(g=>g.id);
     await gdPlayLive(gdHolidayScene(theme).scene,targets,gdColorTheme(+b.dataset.theme).col);
    }
    dlg.close();showToast((isOn?'Playing ':'Applied (lights off): ')+(b.dataset.kind==='native'?p.name:theme.scene[0]));
   }catch(err){gId('gdHolidayNotice').textContent=err.message}
   finally{b.disabled=false}
  };
 }
 if(dlg.open)return;
 gId('gdHolidayFilter').value='all';dlg.showModal();gdHolidayRender();
 // Refresh capabilities so a newly upgraded controller exposes timelines.
 if(gdSceneSupported()){
  const gen=gdGen;
  try{await gdSceneFetch()}catch(e){}
  if(gen===gdGen&&dlg.open)gdHolidayRender();
 }
}
function gdHolidayRender(){
 const list=gId('gdHolidayList'),items=gdHolidayItems(gId('gdHolidayFilter').value);
 gId('gdHolidayNotice').textContent=gdSceneVersion===2?'':gdSceneSupported()?'Timeline presets require the timeline firmware update. Native effects are ready to use.':'';
 list.innerHTML=items.map(p=>{
  const sw=p.colors.map(c=>'<span style="background:#'+c.toString(16).padStart(6,'0')+'" title="#'+c.toString(16).padStart(6,'0').toUpperCase()+'"></span>').join('');
  return '<article class="gdHolidayCard"><div class="gdHolidayCardTop"><span>'+p.holiday+'</span><small>'+(p.kind==='native'?'Native effect':(p.scene.timeline.duration/10)+'s · Timeline')+'</small></div>'+
   '<canvas width="440" height="66" aria-label="Animated preview of '+p.name+'"></canvas><div class="gdHolidayName"><b>'+p.name+'</b><div class="gdHolidaySwatches" aria-label="Preset colors">'+sw+'</div></div>'+
   '<p>'+p.description+'</p><button type="button" class="btn gdHolidayApply" data-theme="'+p.i+'" data-kind="'+p.kind+'" aria-label="'+(p.kind==='native'||gdLiveSupported?'Play ':'Edit ')+p.name+'">'+(p.kind==='native'||gdLiveSupported?'Play on lights':'Edit timeline')+'</button>'+(p.kind==='timeline'&&gdLiveSupported?'<button type="button" class="btn" data-theme="'+p.i+'" data-kind="edit">Customize</button>':'')+'</article>';
 }).join('')||'<p>No compatible holiday presets are available for this controller.</p>';
 list.querySelectorAll('canvas').forEach((cv,i)=>{cv.holidayPreset=items[i];cv.holidayEpoch=performance.now();cv.holidayOffset=items[i].scene?items[i].scene.timeline.duration*.035:.5;gdHolidayPaint(cv,cv.holidayOffset)});
}
function gdHolidayPaint(cv,t){
 const p=cv.holidayPreset;if(!p)return;
 const ctx=cv.getContext('2d'),n=56;
 const scene=p.scene,frame=scene?gdSceneFrame(scene,t):gdLayerPrepare(p.state.fx,t,p.state);
 const look=scene?null:{c1:p.state.col[0],bg:p.state.col[1],accent:p.state.col[2]};
 ctx.fillStyle='#0c1016';ctx.fillRect(0,0,cv.width,cv.height);
 const step=cv.width/n;
 for(let i=0;i<n;i++){
  const col=scene?gdSceneDisplay(gdSceneRGBA(scene,frame,i,n)):gdLayerRGB(frame,i,n,look);
  const css='rgb('+col+')';ctx.fillStyle=css;ctx.shadowColor=css;ctx.shadowBlur=5;
  ctx.beginPath();ctx.arc((i+.5)*step,cv.height/2,Math.min(3.1,step*.39),0,Math.PI*2);ctx.fill();
 }
 ctx.shadowBlur=0;
}
setInterval(()=>{
 const dlg=gId('gdHolidayDialog');
 if(!dlg?.open||d.hidden)return;
 const bounds=dlg.getBoundingClientRect(),now=performance.now();
 for(const cv of dlg.querySelectorAll('canvas')){
  const r=cv.getBoundingClientRect();if(r.bottom>bounds.top&&r.top<bounds.bottom)gdHolidayPaint(cv,cv.holidayOffset+(gdMotion.matches?0:(now-cv.holidayEpoch)/1000));
 }
},120);

// ---------- Custom scene builder (controller-local, native playback) ----------
let gdLiveSupported=false,gdLiveScene=null,gdLiveBusy=false,gdLiveTimer=null,gdLivePending=null,gdLiveTask=null,gdEditorTargets=[],gdEditorLive=false,gdEditorColors=null,gdEditorScaleBase=null,gdLiveSerial=0;
let gdSceneVersion=1,gdSceneSlots=[],gdSceneLoaded=false,gdSceneLoading=null,gdSceneDraft=null,gdSceneSlot=0,gdSceneBusy=false,gdSceneDirty=false,gdSceneBaseline='',gdSceneTargets=null,gdSceneUndo=null;
function gdSceneSupported(){return Array.isArray(eJson)&&eJson.some(e=>Number(e.id)===232&&e.name.startsWith('Layered Custom Scene'))}
// Firmware that writes the playing scene into the preset itself. No scene slot is needed.
let gdPresetScenes=false;
function gdSceneReset(){
 gdSceneVersion=1;gdTimelineReset();gdLiveSupported=false;gdPresetScenes=false;gdLiveScene=null;gdLiveBusy=false;gdLivePending=null;gdLiveTask=null;clearTimeout(gdLiveTimer);gdEditorLive=false;gdEditorTargets=[];gdEditorColors=null;
 gdSceneSlots=[];gdSceneLoaded=false;gdSceneLoading=null;gdSceneDraft=null;gdSceneBusy=false;gdSceneDirty=false;gdSceneBaseline='';gdSceneTargets=null;gdSceneUndo=null;
 gId('gdSceneImportDialog')?.close();gId('gdSceneDialog')?.close();gId('gdHolidayDialog')?.close();gId('gdThemeDialog')?.close();
}
function gdSceneRequest(url,opts={}){const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),5000);return fetch(url,{...opts,signal:ac.signal}).finally(()=>clearTimeout(timer))}
async function gdSceneFetch(){
 const gen=gdGen,r=await gdSceneRequest(getURL('/gd-scenes'),{cache:'no-store'});
 if(!r.ok)throw Error('Could not read scenes (HTTP '+r.status+')');
 const v=await r.json();
 if(gen!==gdGen)throw Error('Controller changed');
 if(![1,2].includes(v.version)||!Array.isArray(v.slots)||v.slots.length!==8)throw Error('Unsupported scene format');
 const slots=v.slots.map(gdSceneDecode);
 gdSceneVersion=v.version;gdSceneSlots=slots;gdLiveSupported=v.version===2&&v.liveSlot===8&&typeof v.live==='string';gdLiveScene=gdLiveSupported?gdSceneDecode(v.live):null;gdPresetScenes=gdLiveSupported&&v.presetScenes===true;gdSceneLoaded=true;gdThemeRenderCurrent();return v;
}
function gdSceneAt(slot){return slot===8?gdLiveScene:gdSceneSlots[slot]}
function gdSceneTargetSegs(ids=null,segs=gdSegLive(),main=gs.main){
 if(ids)return segs.filter(g=>ids.includes(g.id));
 const sel=segs.filter(g=>g.sel);
 return sel.length?sel:segs.filter(g=>g.id===main).slice(0,1);
}
function gdThemeMatch(g){
 if(!g||!(g.pal===0||g.pal===4)||!g.col)return -1;
 return GD_HOLIDAY_CATALOG.findIndex((_,i)=>gdColorTheme(i).col.every((c,j)=>c.slice(0,3).every((v,k)=>v===g.col[j]?.[k])));
}
function gdEffectChange(g,fx){
 const out={fx,fxdef:cfg.comp.fxdef};
 if(gdCaps(fx).pal){
  // New native effects use palette 0 as Main → Accent; stock WLED needs
  // its dynamic 3-color palette (4) to honor the same theme.
  const native=gdArch(fx)||gdLayered(fx),fromNative=gdArch(g.fx)||gdLayered(g.fx)||g.fx===232;
  out.pal=gdThemeMatch(g)>=0?(native?0:4):g.pal;
  if(fromNative&&g.pal===0&&!native&&gdThemeMatch(g)<0)out.pal=4;
 }
 return out;
}
function gdThemeRenderCurrent(){
 const g=gdSceneTargetSegs()[0];if(!g)return;
 const theme=gdThemeMatch(g),scene=g.fx===232?gdSceneAt(g.c3):null;
 const text=theme>=0?gdColorTheme(theme).name:scene?'Scene colors':g.pal&&(g.pal!==4)?'Palette / custom':'Your colors';
 for(const id of ['gdThemeName','gdThemeNameEffects']){const el=gId(id);if(el)el.textContent=text}
 const name=gId('fxName');if(name&&scene)name.textContent=scene.name+(g.c3===8?' · Live':'');
}
async function gdGetState(gen=gdGen){
 const r=await gdSceneRequest(getURL('/json/state'),{cache:'no-store'});
 if(!r.ok)throw Error('Could not read your lights (HTTP '+r.status+')');
 const state=await r.json();if(gen!==gdGen)throw Error('Controller changed');
 if(!Array.isArray(state.seg))throw Error('Controller did not return segment state');
 return state;
}
async function gdApplyState(seg,gen=gdGen){
 if(!seg.length)throw Error('Select at least one segment first');
 if(gen!==gdGen)throw Error('Controller changed');
 const r=await gdSceneRequest(getURL('/json/state'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({seg,v:true})});
 if(!r.ok||gen!==gdGen)throw Error('Controller did not accept the effect');
 await r.json();
 const state=await gdGetState(gen);
 for(const wanted of seg){
  const actual=state.seg.find(x=>x.id===wanted.id);
  if(!actual||['fx','c3','pal','sx','ix','c1','c2'].some(k=>k in wanted&&actual[k]!==wanted[k])||
    wanted.col?.some((c,i)=>c.length&&c.slice(0,3).some((v,j)=>v!==actual.col?.[i]?.[j])))
   throw Error('The controller did not confirm the selected animation or colors. Check your connection.');
 }
 readState(state);
 if(!state.on)showToast('Colors applied. Turn on the lights to view.');
 // Power and geometry are intentionally preserved.
 return state;
}
function gdSceneWire(v,slot){return slot===8?v.live:v.slots[slot]}
async function gdWriteScene(slot,data,expected,gen=gdGen,restart=true){
 if(gen!==gdGen)throw Error('Controller changed');
 gdLiveSerial=(gdLiveSerial+1)&1023;
 const id=((Date.now()+gdLiveSerial)>>>0)||1;
 const r=await gdSceneRequest(getURL('/json/state'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({gdScene:{id,slot,data,expected:gdSceneCRC(expected),restart}})});
 if(!r.ok)throw Error('Controller refused scene (HTTP '+r.status+')');
 const deadline=Date.now()+7000;
 while(Date.now()<deadline){
  if(gen!==gdGen)throw Error('Controller changed');
  const v=await gdSceneFetch();
  if(v.id===id&&v.result!=='pending'){
   if(v.result==='locked')throw Error('Unlock WLED settings with your PIN to save a scene.');
   if(v.result==='conflict')throw Error('Scene changed on the controller. Reload and try again.');
   if(v.result!=='saved'||gdSceneWire(v,slot)!==data)throw Error('Scene command failed: '+v.result);
   return;
  }
  await new Promise(r=>setTimeout(r,200));
 }
 throw Error('Controller did not confirm the scene. Try reconnecting.');
}
function gdSceneSummaryColors(scene){
 return [scene.from[0],scene.base,scene.from[2]||scene.to[0]].map(c=>c.slice());
}
async function gdPlayLive(scene,ids,colors=null,gen=gdGen,restart=true){
 if(gdLiveBusy)throw Error('Another scene is being applied. Try again in a moment.');
 gdLiveBusy=true;
 try{
  if(gen!==gdGen)throw Error('Controller changed');
  const v=await gdSceneFetch();if(!gdLiveSupported)throw Error('Update firmware for live scene playback.');
  const state=await gdGetState(gen),targets=gdSceneTargetSegs(ids,state.seg.filter(g=>g.stop>g.start),state.mainseg);
  if(!targets.length||targets.length!==ids.length)throw Error('Selected segments changed. Reopen the editor.');
  const data=gdSceneEncode(scene);
  if((v.live!==data||restart)&&state.seg.some(g=>g.stop>g.start&&g.fx===232&&g.c3===8&&!ids.includes(g.id)))
   throw Error('Another segment uses the live scene. Select all live-scene segments or save that scene first.');
  if(v.live!==data||restart)await gdWriteScene(8,data,v.live,gen,restart);
  // Set the segment colors too so switching to native effects retains the visible color family.
  await gdApplyState(targets.map(g=>({id:g.id,fx:232,c3:8,fxdef:false,pal:0,col:colors||gdSceneSummaryColors(scene)})),gen);
  return true;
 }finally{if(gen===gdGen)gdLiveBusy=false}
}
function gdQueueLive(colors=null){
 if(!gdEditorLive||!gdLiveSupported||!gdSceneDraft||gdSceneBusy)return;
 if(colors)gdEditorColors=colors;
 gdLivePending={scene:JSON.parse(JSON.stringify(gdSceneDraft)),ids:gdEditorTargets.slice(),colors:gdEditorColors,gen:gdGen};
 clearTimeout(gdLiveTimer);
 gdSceneMessage('Updating lights…');
 gdLiveTimer=setTimeout(gdDrainLive,220);
}
async function gdDrainLive(){
 if(gdLiveTask||!gdLivePending)return;
 const job=gdLivePending;gdLivePending=null;
 const work=gdPlayLive(job.scene,job.ids,job.colors,job.gen,false);
 gdLiveTask=work;
 try{await work;if(job.gen===gdGen&&!gdLivePending)gdSceneMessage(isOn?'Playing on lights · Not saved':'Applied · Lights are off · Not saved')}
 catch(e){if(job.gen===gdGen){gdSceneMessage(e.message);gdLivePending=null}}
 finally{if(gdLiveTask===work){gdLiveTask=null;if(gdLivePending)gdDrainLive()}}
}
async function gdFlushLive(){
 clearTimeout(gdLiveTimer);
 while(gdLiveTask||gdLivePending){
  if(gdLiveTask)try{await gdLiveTask}catch(e){}
  else await gdDrainLive();
 }
}
async function gdApplyTheme(index){
 const theme=gdColorTheme(index),gen=gdGen,state=await gdGetState(gen),targets=gdSceneTargetSegs(null,state.seg.filter(g=>g.stop>g.start),state.mainseg);
 if(!targets.length)throw Error('Select at least one segment first.');
 const native=targets.filter(g=>g.fx!==232);
 if(native.some(g=>!gdCaps(g.fx).cols&&!gdCaps(g.fx).pal))throw Error('Choose a color-compatible animation for these segments.');
 const custom=targets.filter(g=>g.fx===232);
 if(custom.length){
  const v=await gdSceneFetch();
  if(!gdLiveSupported)throw Error('Install live-scene firmware to recolor timeline animations.');
  if(new Set(custom.map(g=>g.c3)).size>1)throw Error('Select one animation at a time to recolor its timeline.');
  const scene=gdSceneAt(custom[0].c3);if(!scene)throw Error('Open Scene Builder to choose an animation first.');
  await gdPlayLive(gdThemeRecolor(scene,theme),custom.map(g=>g.id),theme.col,gen,false);
 }
 if(native.length){
  await gdApplyState(native.map(g=>({id:g.id,col:theme.col.map((c,i)=>[...c.slice(0,3),g.col?.[i]?.[3]||0]),pal:gdArch(g.fx)||gdLayered(g.fx)||!gdCaps(g.fx).pal?0:4})),gen);
 }
}
function gdThemeOpen(){
 let dlg=gId('gdThemeDialog');
 if(!dlg){
  dlg=d.createElement('dialog');dlg.id='gdThemeDialog';dlg.className='sheet gdThemeDialog';
  dlg.innerHTML='<div class="sheeth"><span>Color themes</span><button class="btn" type="button" id="gdThemeClose">Close</button></div>'+
   '<p class="gdSceneHelp">Keep your animation. Change its colors on selected lights.</p><div id="gdThemeList"></div><p id="gdThemeStatus" role="status"></p>';
  d.body.append(dlg);gId('gdThemeClose').onclick=()=>dlg.close();
  gId('gdThemeList').innerHTML=GD_HOLIDAY_CATALOG.map((t,i)=>'<button class="gdThemeChoice" type="button" data-theme="'+i+'"><b>'+t.holiday+'</b><span class="gdThemeSwatches">'+gdColorTheme(i).colors.map(c=>'<i style="background:'+gdSceneHex(c)+'"></i>').join('')+'</span></button>').join('');
  gId('gdThemeList').onclick=async e=>{
   const b=e.target.closest('[data-theme]');if(!b||dlg.dataset.busy)return;
   dlg.dataset.busy='1';gId('gdThemeStatus').textContent='Applying theme…';
   try{await gdApplyTheme(+b.dataset.theme);dlg.close();showToast('Color theme applied')}
   catch(err){gId('gdThemeStatus').textContent=err.message}
   finally{delete dlg.dataset.busy}
  };
 }
 gId('gdThemeStatus').textContent='';if(!dlg.open)dlg.showModal();
}
async function gdSaveLiveForPreset(){
 if(!gdSegLive().some(g=>g.fx===232&&g.c3===8))return;
 const gen=gdGen;await gdFlushLive();
 const state=await gdGetState(gen),targets=state.seg.filter(g=>g.stop>g.start&&g.fx===232&&g.c3===8);
 if(!targets.length)return;
 const v=await gdSceneFetch();
 if(!gdLiveSupported||!gdLiveScene)throw Error('The temporary animation is no longer available. Play it again first.');
 if(gdPresetScenes)return; // the preset will hold the scene
 let slot=v.slots.indexOf(v.live);
 if(slot<0)slot=gdSceneSlots.findIndex(x=>!x);
 if(slot<0)throw Error('All 8 scene slots are full. Open Scene Builder to choose a slot to replace.');
 if(v.slots[slot]!==v.live)await gdWriteScene(slot,v.live,v.slots[slot],gen);
 await gdApplyState(targets.map(g=>({id:g.id,fx:232,c3:slot,fxdef:false})),gen);
}
// ---------- Portable scene exchange (browser-only) ----------
let gdImportedScene=null,gdImportGeneration=0,gdImportTimer=null,gdImportReady=false,gdImportBusy=false,gdImportEpoch=0,gdImportTargets=[];
function gdSceneDownload(scene){
 const portable=gdSceneToPortable(scene);
 const blob=new Blob([JSON.stringify(portable,null,2)+'\n'],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=d.createElement('a');
 a.href=url;a.download=portable.name.replace(/ +/g,'-')+'.json';d.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function gdImportStatus(text){gId('gdImportStatus').textContent=text}
function gdImportRefresh(){
 const scene=gdImportedScene,preview=gId('gdImportPreview'),compatible=scene&&gdImportReady&&(!scene.timeline||gdSceneVersion===2);
 preview.hidden=!scene;
 gId('gdImportPlay').hidden=!gdLiveSupported;
 gId('gdImportPlay').disabled=gdImportBusy||!compatible||!gdLiveSupported;
 gId('gdImportSave').disabled=gdImportBusy||!compatible;
 gId('gdImportPreset').hidden=!gdPresetScenes;
 gId('gdImportPreset').disabled=gdImportBusy||!compatible||!gdPresetScenes;
 gId('gdImportEdit').disabled=gdImportBusy||!compatible;
 if(!scene)return;
 gId('gdImportName').textContent=scene.name;
 gId('gdImportSummary').textContent=scene.layers.length+' layer'+(scene.layers.length===1?'':'s')+
  (scene.timeline?' · '+(scene.timeline.duration/10)+'s · '+GD_PORTABLE_MODES[scene.timeline.mode]+' · '+scene.timeline.keys.length+' keyframes':' · Continuous layered animation');
 const cv=gId('gdImportCanvas');cv.holidayPreset={scene};cv.holidayOffset=scene.timeline?scene.timeline.duration*.035:.35;cv.holidayEpoch=gdImportEpoch;
 gdHolidayPaint(cv,cv.holidayOffset);
 if(!gdImportReady)gdImportStatus('Preview only. Reading controller capabilities…');
 else if(!compatible)gdImportStatus('This timeline needs newer firmware. Static scenes can still be imported.');
 else gdImportStatus(gdPresetScenes?'Ready. Play it, or save it as a preset.':'Ready. Play without saving, or save to the first available scene slot.');
}
function gdImportValidate(){
 clearTimeout(gdImportTimer);gdImportedScene=null;
 const source=gId('gdImportText').value;
 if(!source.trim()){gdImportRefresh();gdImportStatus('Choose a JSON file or paste a scene.');return}
 try{
  gdImportedScene=gdSceneImportText(source);
  gdImportEpoch=performance.now();gdImportRefresh();
 }catch(e){gdImportedScene=null;gdImportRefresh();gdImportStatus(e.message)}
}
function gdImportLock(yes){
 gdImportBusy=yes;
 const dlg=gId('gdSceneImportDialog');if(!dlg)return;
 for(const id of ['gdImportFile','gdImportText','gdImportPromptBtn','gdImportExample','gdImportClose'])gId(id).disabled=yes;
 for(const id of ['gdImportPlay','gdImportPreset','gdImportSave','gdImportEdit'])gId(id).disabled=yes||!gdImportedScene||!gdImportReady||!!gdImportedScene.timeline&&gdSceneVersion!==2||(id==='gdImportPlay'&&!gdLiveSupported)||(id==='gdImportPreset'&&!gdPresetScenes);
}
async function gdImportAction(action){
 const dlg=gId('gdSceneImportDialog'),gen=gdGen,session=gdImportGeneration,scene=gdImportedScene;
 if(gdImportBusy||!scene||!gdImportReady)return;
 const editor=gId('gdSceneDialog'),wasOpen=editor?.open;
 if(wasOpen&&gdSceneDirty&&!confirm('Replace the current unsaved scene draft? Your saved scenes will not change.'))return;
 const ids=gdImportTargets.slice();gdImportLock(true);
 let committedSlot=null,savedPreset=0;
 try{
  if(wasOpen)await gdFlushLive();
  if(gen!==gdGen||session!==gdImportGeneration)throw Error('Controller changed');
  const v=await gdSceneFetch();
  if(scene.timeline&&v.version!==2)throw Error('Install timeline-capable firmware before playing this scene.');
  if(action==='edit'){
   dlg.close();if(wasOpen)editor.close();
   await gdSceneOpen(ids,null,scene,true);return;
  }
  if(!ids.length)throw Error('Select at least one lighting segment first.');
  const state=await gdGetState(gen);
  const targets=gdSceneTargetSegs(ids,state.seg.filter(g=>g.stop>g.start),state.mainseg);
  if(targets.length!==ids.length)throw Error('Selected segments changed. Reopen Import scene.');
  if(action==='play'){
   gdImportStatus('Playing on selected lights…');
   await gdPlayLive(scene,ids,null,gen);
  }else if(action==='preset'){
   const id=gdFreeP();if(!id)throw Error('All 250 preset slots are in use. Delete one on the Presets tab.');
   gdImportStatus('Saving as preset '+id+'…');
   await gdPlayLive(scene,ids,null,gen);
   const r=await gdSceneRequest(getURL('/json/state'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({psave:id,n:scene.name,ib:true,sb:true})});
   if(!r.ok)throw Error('It is playing, but the preset was not saved (HTTP '+r.status+').');
   if(gen!==gdGen)return;
   pJson[id]={n:scene.name};populatePresets();setTimeout(loadPresets,750);savedPreset=id;
  }else{
   const data=gdSceneEncode(scene);
   let slot=v.slots.indexOf(data);
   if(slot<0)slot=v.slots.findIndex(x=>x===gdSceneEncode(null));
   if(slot<0)throw Error(gdPresetScenes?'All eight scene slots are full. Use Save as preset, which needs no slot.':'All eight scene slots are full. Open in Scene Builder to select a slot to replace.');
   gdImportStatus('Saving to scene '+(slot+1)+'…');
   if(v.slots[slot]!==data)await gdWriteScene(slot,data,v.slots[slot],gen);
   committedSlot=slot;
   await gdApplyState(targets.map(g=>({id:g.id,fx:232,c3:slot,pal:0,fxdef:false,col:gdSceneSummaryColors(scene)})),gen);
  }
  if(gen!==gdGen||session!==gdImportGeneration)return;
  dlg.close();if(wasOpen)editor.close();
  showToast(savedPreset?'Saved '+scene.name+' as preset '+savedPreset:action==='play'?(isOn?'Playing ':'Applied (lights off): ')+scene.name:
   'Saved '+scene.name+' in scene '+(committedSlot+1)+(isOn?' · Playing':' · Lights off'));
 }catch(e){if(gen===gdGen&&session===gdImportGeneration)gdImportStatus((committedSlot===null?'':'Scene '+(committedSlot+1)+' was saved, but playback was not confirmed. ')+e.message)}
 finally{if(gen===gdGen&&session===gdImportGeneration)gdImportLock(false)}
}
async function gdSceneImportOpen(){
 if(!gdSceneSupported())return;
 let dlg=gId('gdSceneImportDialog');
 if(!dlg){
  dlg=d.createElement('dialog');dlg.id='gdSceneImportDialog';dlg.className='sheet gdSceneImportDialog';dlg.setAttribute('aria-labelledby','gdImportTitle');
  dlg.innerHTML='<div class="sheeth"><span id="gdImportTitle">Import scene</span><button type="button" class="btn" id="gdImportClose">Close</button></div>'+
   '<label class="gdImportFile">Choose a scene JSON file<input id="gdImportFile" type="file" accept=".json,application/json,text/plain"></label>'+
   '<label>Or paste JSON<textarea id="gdImportText" rows="4" placeholder="Paste a scene from ChatGPT or another AI..." spellcheck="false" autocomplete="off"></textarea></label>'+
   '<div class="gdImportTools"><button type="button" class="btn" id="gdImportPromptBtn">Copy AI prompt</button><button type="button" class="btn" id="gdImportExample">Download example</button></div>'+
   '<div id="gdImportPromptBox" hidden><label>AI instructions<textarea id="gdImportPrompt" readonly rows="6" spellcheck="false"></textarea></label><p class="gdSceneHelp">Paste these instructions into an AI chat, ask for your animation, then import the JSON it returns.</p></div>'+
   '<section id="gdImportPreview" hidden><b id="gdImportName"></b><small id="gdImportSummary"></small><canvas id="gdImportCanvas" width="440" height="66" aria-label="Animated scene preview"></canvas>'+
   '<div class="gdImportActions"><button type="button" class="btn gdImportPrimary" id="gdImportPlay" hidden>Play on lights</button><button type="button" class="btn gdImportPrimary" id="gdImportPreset" hidden>Save as preset</button><button type="button" class="btn gdImportPrimary" id="gdImportSave">Save to scene slot</button><button type="button" class="btn" id="gdImportEdit">Open in Scene Builder</button></div></section>'+
   '<p id="gdImportStatus" role="status"></p><p class="gdSceneHelp">Previewing a file never changes your lights. Saving never overwrites a preset or a scene slot you already use.</p>';
  d.body.append(dlg);
  gId('gdImportClose').onclick=()=>{if(!gdImportBusy)dlg.close()};
  dlg.addEventListener('cancel',e=>{if(gdImportBusy)e.preventDefault()});
  dlg.addEventListener('close',()=>{clearTimeout(gdImportTimer);gdImportedScene=null;gdImportBusy=false;gdImportGeneration++});
  gId('gdImportText').oninput=()=>{
   gdImportGeneration++;const session=gdImportGeneration;
   clearTimeout(gdImportTimer);gdImportedScene=null;gdImportRefresh();
   gdImportTimer=setTimeout(()=>{if(session===gdImportGeneration&&dlg.open)gdImportValidate()},120);
  };
  gId('gdImportFile').onchange=async e=>{
   const file=e.target.files[0];if(!file)return;
   const session=++gdImportGeneration;gdImportedScene=null;gdImportRefresh();
   try{
    if(file.size>GD_PORTABLE_LIMIT)throw Error('Choose a JSON file smaller than 64 KB.');
    const text=await file.text();
    if(session!==gdImportGeneration||!dlg.open)return;
    gId('gdImportText').value=text;gdImportValidate();
   }catch(err){if(session===gdImportGeneration)gdImportStatus(err.message)}
  };
  gId('gdImportPromptBtn').onclick=async()=>{
   const box=gId('gdImportPromptBox'),area=gId('gdImportPrompt');
   area.value=gdSceneAIPrompt();box.hidden=false;
   try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(area.value);showToast('AI prompt copied');return}}catch(e){}
   area.focus();area.select();area.setSelectionRange(0,area.value.length);
   try{if(d.execCommand('copy')){showToast('AI prompt copied');return}}catch(e){}
   showToast('Select and copy the AI instructions.');
  };
  gId('gdImportExample').onclick=()=>gdSceneDownload(gdHolidayScene(GD_HOLIDAY_CATALOG[0]).scene);
  gId('gdImportPlay').onclick=()=>gdImportAction('play');
  gId('gdImportPreset').onclick=()=>gdImportAction('preset');
  gId('gdImportSave').onclick=()=>gdImportAction('save');
  gId('gdImportEdit').onclick=()=>gdImportAction('edit');
 }
 if(dlg.open)return;
 gdImportGeneration++;gdImportedScene=null;gdImportReady=false;gdImportBusy=false;
 gdImportTargets=gId('gdSceneDialog')?.open?gdEditorTargets.slice():gdSceneTargetSegs().map(g=>g.id);
 gId('gdImportText').value='';gId('gdImportFile').value='';gId('gdImportPromptBox').hidden=true;
 dlg.showModal();gdImportLock(false);gdImportValidate();
 const gen=gdGen;
 try{await gdSceneFetch();if(gen===gdGen&&dlg.open&&!gdImportBusy){gdImportReady=true;gdImportRefresh()}}
 catch(e){if(gen===gdGen&&dlg.open)gdImportStatus('Could not read the controller. Preview is available; reopen to retry.')}
}
setInterval(()=>{
 const dlg=gId('gdSceneImportDialog');if(!dlg?.open||!gdImportedScene||d.hidden)return;
 const cv=gId('gdImportCanvas');
 gdHolidayPaint(cv,cv.holidayOffset+(gdMotion.matches?0:(performance.now()-gdImportEpoch)/1000));
},120);

function gdSceneCatalog(){
 if(gdSceneLoaded||gdSceneLoading)return;
 const gen=gdGen;
 gdSceneLoading=gdSceneFetch().catch(()=>{}).finally(()=>{if(gen===gdGen)gdSceneLoading=null});
}
function gdSceneStarter(id=228){
 const templates={228:'Roofline Ribbon',229:'Skyline Sweep',230:'Northern Lights',231:'Celebration',233:'Eave Wash',234:'Peak Sweep',235:'Prism Chase',236:'Starfall'};
 const s=gdLayerPreset(id);
 return {name:templates[id],base:[8,8,15,0],background:255,
  layers:s.layers.map(l=>{l[3]=l[3]===3?3:0;return l}),
  from:[[240,25,18,0],[25,100,255,0],[255,190,80,0]],to:[[15,200,65,0],[140,25,255,0],[255,255,255,0]]};
}
function gdSceneDefaultLayer(){return [1,0,0,0,8,8,1024,0,0,255,255,255,0,0,0,18]}
function gdSceneSelect(slot){
 clearTimeout(gdLiveTimer);gdLivePending=null;
 gdSceneSlot=slot;gdSceneDraft=gdSceneSlots[slot]?JSON.parse(JSON.stringify(gdSceneSlots[slot])):gdSceneStarter();
 gdTimelineReset();gdSceneBaseline=gdSceneEncode(gdSceneSlots[slot]);gdSceneDirty=false;gdSceneUndo=null;gdSceneRender();
}
function gdSceneMessage(msg){gId('gdSceneStatus').textContent=msg}
function gdSceneForgetUndo(){
 gdSceneUndo=null;const b=gId('gdSceneUndo');if(b)b.disabled=true;
}
function gdSceneRandomizeDraft(colorsOnly){
 if(gdSceneBusy||!gdSceneDraft)return;
 const previous={scene:gdSceneDraft,dirty:gdSceneDirty,colors:gdEditorColors};gdEditorColors=null;
 const generated=gdSceneRandomize(gdSceneDraft,gId('gdSceneHarmony').value,colorsOnly);
 gdSceneUndo=previous;gdSceneDraft=generated.scene;gdTimelineReset();gdSceneDirty=true;gdSceneRender();
 gdSceneMessage(GD_SCENE_HARMONY_NAMES[generated.harmony]+(colorsOnly?' colors':' scene')+' generated · Unsaved changes'+(!colorsOnly&&previous.scene.timeline?' · Timeline cleared; Undo restores it':''));gdQueueLive();
}
function gdSceneUndoRandom(){
 if(!gdSceneUndo||gdSceneBusy)return;
 gdSceneDraft=gdSceneUndo.scene;gdEditorColors=gdSceneUndo.colors;gdTimelineReset();gdSceneDirty=gdSceneUndo.dirty;gdSceneUndo=null;gdSceneRender();
 gdSceneMessage(gdSceneDirty?'Previous draft restored · Unsaved changes':'Previous draft restored');gdQueueLive();
}
// Timeline editor. A keyframe is an entire layer target; the base layer
// defines its implicit time-zero state. Editing the draft never posts state.
let gdTimelineLayer=0,gdTimelineSelected=null,gdTimelineClock={playing:false,offset:0,start:0,local:true};
function gdTimelineReset(){
 gdTimelineLayer=0;gdTimelineSelected=null;gdTimelineClock={playing:false,offset:0,start:0,local:true};
}
function gdHolidayPreviewStart(scene){
 gdTimelineReset();if(scene.timeline)gdTimelineClock={playing:!gdMotion.matches,offset:scene.timeline.duration*35,start:performance.now(),local:gdMotion.matches};
}
function gdTimelineRaw(){return Math.max(0,Math.floor(gdTimelineClock.offset+(gdTimelineClock.playing?performance.now()-gdTimelineClock.start:0)))}
function gdTimelineCursor(){
 const t=gdSceneDraft?.timeline;if(!t)return 0;
 const raw=gdTimelineRaw();return gdTimelineClock.local?Math.min(raw,t.duration*100):gdTimelineTime(t,raw);
}
function gdTimelineSeek(tick){
 gdTimelineClock={playing:false,offset:tick*100,start:0,local:true};gdTimelineUpdateCursor();
}
function gdTimelineUpdateCursor(){
 const t=gdSceneDraft?.timeline;if(!t)return;
 const pos=gdTimelineCursor(),scrub=gId('gdTimelineScrub');
 scrub.value=Math.round(pos/100);gId('gdTimelineTime').textContent=(pos/1000).toFixed(1)+' / '+(t.duration/10).toFixed(1)+' s';
 gId('gdTimelinePlay').textContent=gdTimelineClock.playing?'Pause':'Play preview';
 gId('gdTimelineTracks').style.setProperty('--playhead',pos/(t.duration*100)*100+'%');
}
function gdTimelineMarkup(){
 return '<section id="gdTimeline" class="gdTimeline" hidden><header><b>Timeline</b><button class="btn" type="button" id="gdTimelineToggle">Enable timeline</button></header>'+
  '<div id="gdTimelineBody" hidden><div class="gdSceneFields"><label>Duration (seconds)<input type="number" inputmode="decimal" min="1" max="120" step="0.1" id="gdTimelineDuration"></label>'+
  '<label>Playback<select id="gdTimelineMode"><option value="0">Loop</option><option value="1">Ping-pong</option><option value="2">Play once</option></select></label></div>'+
  '<div class="gdTimelineTransport"><button type="button" id="gdTimelinePlay" class="btn">Play preview</button><button type="button" id="gdTimelineRestart" class="btn">Restart</button></div>'+
  '<label class="gdTimelineScrub">Playhead <output id="gdTimelineTime"></output><input type="range" min="0" max="300" value="0" step="1" id="gdTimelineScrub"></label>'+
  '<div id="gdTimelineTracks" class="gdTimelineTracks"></div>'+
  '<div class="gdSceneTop"><label>Target layer<select id="gdTimelineLayer"></select></label><button type="button" class="btn gdTimelinePrimary" id="gdTimelineAdd">+ Keyframe</button></div>'+
  '<label class="gdTimelineKeyLabel">Keyframes <output id="gdTimelineCount"></output><select id="gdTimelineKey"></select></label>'+
  '<div id="gdTimelineEdit" hidden></div><p class="gdSceneHelp">The base layer is the starting state. Colors, opacity and rates blend between keyframes; pattern and direction switch at the keyframe.</p></div></section>';
}
function gdTimelineBind(){
 gId('gdTimelineToggle').onclick=()=>{
  if(gdSceneVersion!==2||!gdSceneDraft)return;
  if(gdSceneDraft.timeline){
   if(gdSceneDraft.timeline.keys.length&&!confirm('Remove all timeline keyframes from this draft?'))return;
   delete gdSceneDraft.timeline;
  }else gdSceneDraft.timeline={duration:300,mode:0,keys:[]};
  gdTimelineReset();gdSceneChanged();gdTimelineRender();
 };
 gId('gdTimelineDuration').onchange=e=>{
  const t=gdSceneDraft.timeline,value=Math.round(Number(e.target.value)*10);
  if(!Number.isInteger(value)||value<GD_TIMELINE_MIN||value>GD_TIMELINE_DURATION||t.keys.some(k=>k.tick>value)){
   e.target.value=t.duration/10;gdSceneMessage('Duration must be 1–120 seconds and include every keyframe.');return;
  }
  const pos=Math.min(gdTimelineCursor(),value*100);t.duration=value;gdTimelineSeek(pos/100);gdSceneChanged();gdTimelineRender();
 };
 gId('gdTimelineMode').onchange=e=>{const pos=gdTimelineCursor();gdSceneDraft.timeline.mode=+e.target.value;gdTimelineSeek(pos/100);gdSceneChanged();gdTimelineRender()};
 gId('gdTimelineScrub').oninput=e=>gdTimelineSeek(+e.target.value);
 gId('gdTimelinePlay').onclick=()=>{
  const t=gdSceneDraft.timeline,raw=gdTimelineRaw();
  if(gdTimelineClock.playing)gdTimelineClock={playing:false,offset:raw,start:0,local:false};
  else gdTimelineClock={playing:true,offset:t.mode===2&&raw>=t.duration*100?0:raw,start:performance.now(),local:false};
  gdTimelineUpdateCursor();
 };
 gId('gdTimelineRestart').onclick=()=>{gdTimelineClock={playing:true,offset:0,start:performance.now(),local:false};gdTimelineUpdateCursor()};
 gId('gdTimelineLayer').onchange=e=>{gdTimelineLayer=+e.target.value;gdTimelineSelected=null;gdTimelineRender()};
 gId('gdTimelineKey').onchange=e=>{
  const key=e.target.value===''?null:gdSceneDraft.timeline.keys[+e.target.value];
  gdTimelineSelect(key);
 };
 gId('gdTimelineTracks').onclick=e=>{
  const b=e.target.closest('button[data-key]');if(b)gdTimelineSelect(gdSceneDraft.timeline.keys[+b.dataset.key]);
 };
 gId('gdTimelineAdd').onclick=()=>{
  const s=gdSceneDraft,t=s.timeline,l=gdTimelineLayer,tick=Math.max(1,Math.min(t.duration,Math.round(gdTimelineCursor()/100)));
  const found=t.keys.find(k=>k.layer===l&&k.tick===tick);
  if(found){gdTimelineSelect(found);return}
  if(t.keys.length>=GD_TIMELINE_MAX)return;
  const f=gdSceneFrame(s,tick/10,true),layer=f.layers[l].l;
  const key={tick,layer:l,pattern:layer[0],direction:layer[1],opacity:layer[11],motion:layer[6],color:layer[7],pulse:layer[8],from:f.from[l].slice(),to:f.to[l].slice()};
  t.keys.push(key);t.keys.sort(gdTimelineSort);gdSceneChanged();gdTimelineSelect(key);
 };
}
function gdTimelineSelect(k){
 gdTimelineSelected=k||null;
 if(k){gdTimelineLayer=k.layer;gdTimelineSeek(k.tick)}
 gdTimelineRender();
}
function gdTimelineRender(){
 const pane=gId('gdTimeline');if(!pane)return;
 pane.hidden=gdSceneVersion!==2;
 const s=gdSceneDraft,t=s?.timeline;
 gId('gdTimelineBody').hidden=!t;
 gId('gdTimelineToggle').textContent=t?'Remove timeline':'Enable timeline';
 if(!t||pane.hidden)return;
 if(gdTimelineLayer>=s.layers.length)gdTimelineLayer=0;
 if(!t.keys.includes(gdTimelineSelected))gdTimelineSelected=null;
 gId('gdTimelineDuration').value=t.duration/10;gId('gdTimelineMode').value=t.mode;gId('gdTimelineScrub').max=t.duration;
 gId('gdTimelineLayer').innerHTML=s.layers.map((_,i)=>'<option value="'+i+'">Layer '+(i+1)+'</option>').join('');
 gId('gdTimelineLayer').value=gdTimelineLayer;
 gId('gdTimelineCount').textContent=t.keys.length+' / '+GD_TIMELINE_MAX;
 gId('gdTimelineAdd').disabled=t.keys.length>=GD_TIMELINE_MAX;
 const keyLabel=k=>'Layer '+(k.layer+1)+' · '+(k.tick/10).toFixed(1)+'s';
 const track=gId('gdTimelineTracks');
 track.innerHTML=s.layers.map((_,i)=>'<div class="gdTimelineLane"><span>Layer '+(i+1)+'</span><div class="gdTimelineTrack">'+t.keys.map((k,j)=>k.layer===i?'<button type="button" class="gdTimelineMarker" style="--position:'+(k.tick/t.duration*100)+'%" data-key="'+j+'" aria-label="'+keyLabel(k)+'" aria-pressed="'+(k===gdTimelineSelected)+'"></button>':'').join('')+'</div></div>').join('')+'<div class="gdTimelineAxis"><span>0s</span><span>'+(t.duration/20).toFixed(1)+'s</span><span>'+(t.duration/10).toFixed(1)+'s</span></div>';
 gId('gdTimelineKey').innerHTML='<option value="">Select a keyframe</option>'+t.keys.map((k,i)=>'<option value="'+i+'">'+keyLabel(k)+'</option>').join('');
 gId('gdTimelineKey').value=gdTimelineSelected?String(t.keys.indexOf(gdTimelineSelected)):'';
 gdTimelineRenderKey();gdTimelineUpdateCursor();
}
function gdTimelineRenderKey(){
 const pane=gId('gdTimelineEdit'),k=gdTimelineSelected;
 pane.hidden=!k;
 if(!k){pane.innerHTML='';return}
 const t=gdSceneDraft.timeline;
 const options=(values,current)=>values.map((n,i)=>'<option value="'+i+'"'+(i===current?' selected':'')+'>'+n+'</option>').join('');
 const range=(name,prop,max)=>'<label>'+name+' <output>'+k[prop]+'</output><input type="range" data-tk="'+prop+'" value="'+k[prop]+'" min="0" max="'+max+'"></label>';
 const pick=(name,prop)=>'<label>'+name+'<input type="color" data-tc="'+prop+'" value="'+gdSceneHex(k[prop])+'"></label><label>White <output>'+k[prop][3]+'</output><input type="range" data-tw="'+prop+'" min="0" max="255" value="'+k[prop][3]+'"></label>';
 pane.innerHTML='<header><b>Layer '+(k.layer+1)+' keyframe</b><button class="btn" type="button" id="gdTimelineRemove">Remove</button></header>'+
  '<div class="gdSceneFields"><label>Time (seconds)<input type="number" inputmode="decimal" id="gdTimelineKeyTime" min="0.1" step="0.1" max="'+t.duration/10+'" value="'+k.tick/10+'"></label>'+
  '<label>Pattern<select data-tk="pattern">'+options(['Solid','Bands','Wave','Comet','Pools','Sparkle'],k.pattern)+'</select></label>'+
  '<label>Direction<select data-tk="direction">'+options(['Forward','Reverse','Center out','Ends in'],k.direction)+'</select></label>'+
  range('Opacity','opacity',255)+range('Motion speed','motion',65535)+range('Color cycle','color',255)+range('Pulse rate','pulse',255)+
  pick('Color A','from')+(gdSceneDraft.layers[k.layer][3]===3?pick('Color B','to'):'')+'</div>';
 gId('gdTimelineRemove').onclick=()=>{t.keys.splice(t.keys.indexOf(k),1);gdTimelineSelected=null;gdSceneChanged();gdTimelineRender()};
 gId('gdTimelineKeyTime').onchange=e=>{
  const tick=Math.round(Number(e.target.value)*10);
  if(!Number.isInteger(tick)||tick<1||tick>t.duration||t.keys.some(x=>x!==k&&x.layer===k.layer&&x.tick===tick)){
   e.target.value=k.tick/10;gdSceneMessage('Choose a unique time inside the timeline for this layer.');return;
  }
  k.tick=tick;t.keys.sort(gdTimelineSort);gdSceneChanged();gdTimelineSelect(k);
 };
 pane.oninput=e=>{
  const x=e.target;
  if(x.dataset.tc){gdEditorColors=null;k[x.dataset.tc].splice(0,3,...gdSceneParseColor(x.value))}
  else if(x.dataset.tw)k[x.dataset.tw][3]=+x.value;
  else if(x.dataset.tk)k[x.dataset.tk]=+x.value;
  else return;
  if(x.type==='range')x.previousElementSibling.textContent=x.value;
  gdSceneChanged();
 };
}
function gdSceneLock(yes){
 gdSceneBusy=yes;const f=gId('gdSceneForm');if(f)f.disabled=yes;
 const close=gId('gdSceneClose');if(close)close.disabled=yes;
}
async function gdSceneOpen(targets=null,initialSlot=null,initialDraft=null,imported=false){
 if(!gdSceneSupported())return;
 let dlg=gId('gdSceneDialog');
 if(!dlg){
  dlg=d.createElement('dialog');dlg.id='gdSceneDialog';dlg.className='sheet gdSceneDialog';dlg.setAttribute('aria-labelledby','gdSceneTitle');
  dlg.innerHTML='<div class="sheeth"><span id="gdSceneTitle">Scene Builder</span><button id="gdSceneClose" class="btn" type="button">Close</button></div>'+
   '<fieldset id="gdSceneForm"><div class="gdSceneExchange"><button class="btn" type="button" id="gdSceneImport">Import JSON</button><button class="btn" type="button" id="gdSceneExport">Export JSON</button></div><div class="gdSceneTop"><label>Scene slot<select id="gdSceneSlot"></select></label><label>Scene name<input id="gdSceneName" maxlength="23" autocomplete="off"></label></div>'+
    '<div id="gdSceneLiveBox" hidden><button class="btn gdScenePrimary" type="button" id="gdSceneLivePlay">Play on lights</button><label class="gdSceneLiveToggle"><input type="checkbox" id="gdSceneLiveToggle" checked> Live updates on lights</label><p class="gdSceneHelp">Changes play immediately, without saving. Save scene to keep them after reboot.</p></div>'+
   '<label>Color theme<select id="gdSceneTheme">'+gdThemeOptions()+'</select></label>'+
   '<div class="gdSceneFields" id="gdSceneQuick"><label>Motion speed <output id="gdSceneMotionOut">100%</output><input type="range" id="gdSceneMotion" min="0" max="200" value="100"></label><label>Animation intensity <output id="gdSceneIntensityOut">100%</output><input type="range" id="gdSceneIntensity" min="0" max="200" value="100"></label></div>'+
   '<div class="gdScenePreview"><canvas id="gdSceneCanvas" width="720" height="64" aria-label="Animated preview"></canvas><label>Preview pixels <input type="range" id="gdSceneLength" min="20" max="180" value="72"><output id="gdSceneLengthOut">72</output></label></div>'+
   gdTimelineMarkup()+
   '<div class="gdSceneRandom"><label>Color harmony<select id="gdSceneHarmony"><option value="auto">Surprise me</option><option value="complementary">Complementary</option><option value="split">Split complementary</option><option value="analogous">Analogous</option><option value="triadic">Triadic</option><option value="monochromatic">Monochromatic</option></select></label><div class="gdSceneRandomActions"><button class="btn gdScenePrimary" type="button" id="gdSceneRandom">Randomize scene</button><button class="btn" type="button" id="gdSceneRandomColors">Colors only</button><button class="btn" type="button" id="gdSceneUndo" disabled>Undo</button></div></div>'+
   '<div class="gdSceneTop"><label>Background <input id="gdSceneBase" type="color"></label><label>White channel <input id="gdSceneBaseW" type="range" min="0" max="255"></label></div>'+
   '<div class="gdSceneTop"><label>Start from <select id="gdSceneTemplate"><option value="">Choose a template</option><option value="228">Ribbon</option><option value="229">Skyline</option><option value="230">Aurora</option><option value="231">Celebration</option><option value="233">Eave Wash</option><option value="234">Peak Sweep</option><option value="235">Prism Chase</option><option value="236">Starfall</option></select></label><button type="button" class="btn" id="gdSceneAdd">+ Add layer</button></div>'+
   '<div id="gdSceneLayers"></div><div class="gdSceneActions"><button class="btn" type="button" id="gdSceneDelete">Clear slot</button><button class="btn" type="button" id="gdScenePlay">Play saved</button><button class="btn gdScenePrimary" type="button" id="gdSceneSave">Save scene</button></div></fieldset>'+
   '<p id="gdSceneStatus" role="status"></p><p class="gdSceneHelp">Layers blend bottom to top. Live updates are temporary; save a scene or use Save as preset to keep it. White is approximated on screen.</p>';
  d.body.append(dlg);
  gId('gdSceneImport').onclick=gdSceneImportOpen;
  gId('gdSceneExport').onclick=()=>{try{gdSceneDownload(gdSceneDraft)}catch(e){gdSceneMessage(e.message)}};
  gId('gdSceneClose').onclick=async()=>{if(!gdSceneBusy&&(!gdSceneDirty||gdEditorLive||confirm('Discard unsaved scene edits?'))){await gdFlushLive();dlg.close()}};
  gId('gdSceneLiveToggle').onchange=e=>{gdEditorLive=e.target.checked;if(gdEditorLive)gdQueueLive();else{clearTimeout(gdLiveTimer);gdLivePending=null;gdSceneMessage('Preview only · Lights keep playing the last applied scene')}};
  gId('gdSceneLivePlay').onclick=()=>{gdEditorLive=true;gId('gdSceneLiveToggle').checked=true;gdQueueLive()};
  gId('gdSceneTheme').onchange=e=>{
   if(e.target.value==='')return;
   const theme=gdColorTheme(+e.target.value);gdSceneForgetUndo();gdSceneDraft=gdThemeRecolor(gdSceneDraft,theme);gdSceneDirty=true;gdSceneRender();gdQueueLive(theme.col);
   e.target.value='';
  };
  dlg.addEventListener('cancel',e=>{if(gdSceneBusy||gdLiveTask||gdLivePending||gdSceneDirty&&!gdEditorLive&&!confirm('Discard unsaved scene edits?'))e.preventDefault()});
  gId('gdSceneSlot').onchange=async e=>{if(gdSceneDirty&&!gdEditorLive&&!confirm('Discard unsaved scene edits?')){e.target.value=gdSceneSlot;return}const next=+e.target.value;await gdFlushLive();gdEditorColors=null;gdSceneSelect(next)};
  for(const id of ['gdSceneMotion','gdSceneIntensity']){
   gId(id).oninput=()=>{
    if(!gdEditorScaleBase)gdEditorScaleBase=JSON.parse(JSON.stringify(gdSceneDraft));
    const motion=+gId('gdSceneMotion').value,intensity=+gId('gdSceneIntensity').value;
    gId('gdSceneMotionOut').textContent=motion+'%';gId('gdSceneIntensityOut').textContent=intensity+'%';
    gdSceneForgetUndo();gdSceneDraft=gdSceneScale(gdEditorScaleBase,motion,intensity);gdSceneDirty=true;gdSceneRender(true);gdQueueLive();
   };
  }
  gdTimelineBind();
  gId('gdSceneRandom').onclick=()=>gdSceneRandomizeDraft(false);
  gId('gdSceneRandomColors').onclick=()=>gdSceneRandomizeDraft(true);
  gId('gdSceneUndo').onclick=gdSceneUndoRandom;
  gId('gdSceneName').oninput=e=>{gdSceneDraft.name=e.target.value;gdSceneChanged()};
  gId('gdSceneBase').oninput=e=>{gdEditorColors=null;gdSceneDraft.base.splice(0,3,...gdSceneParseColor(e.target.value));gdSceneChanged()};
  gId('gdSceneBaseW').oninput=e=>{gdSceneDraft.base[3]=+e.target.value;gdSceneChanged()};
  gId('gdSceneTemplate').onchange=e=>{
   const value=e.target.value;if(!value)return;
   if(!gdSceneDirty||confirm('Replace the current draft?')){
    gdSceneForgetUndo();
    gdSceneDraft=value.startsWith('holiday:')?gdHolidayScene(GD_HOLIDAY_CATALOG[+value.slice(8)]).scene:gdSceneStarter(+value);
    if(value.startsWith('holiday:')){gdEditorColors=gdColorTheme(+value.slice(8)).col;gdHolidayPreviewStart(gdSceneDraft)}else{gdTimelineReset();const t=gdThemeMatch(gdSceneTargetSegs(gdEditorTargets)[0]);if(t>=0)gdSceneDraft=gdThemeRecolor(gdSceneDraft,gdColorTheme(t))}gdSceneDirty=true;gdSceneRender();gdQueueLive();
   }
   e.target.value='';
  };
  gId('gdSceneAdd').onclick=()=>{if(gdSceneDraft.layers.length===4)return;gdSceneForgetUndo();gdSceneDraft.layers.push(gdSceneDefaultLayer());gdSceneDraft.from.push([255,150,30,0]);gdSceneDraft.to.push([20,130,255,0]);gdSceneDirty=true;gdSceneRender();gdQueueLive()};
  gId('gdSceneSave').onclick=()=>gdSceneSave(false);
  gId('gdSceneDelete').onclick=()=>{if(confirm('Clear this saved slot? Presets referencing it will use the segment fallback color.'))gdSceneSave(true)};
  gId('gdScenePlay').onclick=async()=>{
   if(gdSceneDirty||!gdSceneSlots[gdSceneSlot])return;
   const fx={fx:232,c3:gdSceneSlot,fxdef:false,pal:0,col:gdEditorColors||gdSceneSummaryColors(gdSceneSlots[gdSceneSlot])};
   gdSceneLock(true);
   try{await gdApplyState(gdEditorTargets.map(id=>({id,...fx})));gdSceneMessage('Playing saved scene.');dlg.close()}
   catch(e){gdSceneMessage(e.message)}finally{gdSceneLock(false)}
  };
 }
 if(dlg.open)return;
 if(gId('gdAdjust')?.open)gId('gdAdjust').close();
 gdSceneTargets=targets;gdSceneDraft=null;gdEditorTargets=gdSceneTargetSegs(targets).map(g=>g.id);
 gId('gdScenePlay').textContent=targets?'Play saved on '+targets.length+' segment'+(targets.length===1?'':'s'):'Play saved';
 dlg.showModal();gdSceneLock(true);gdSceneMessage('Reading scenes from controller…');
 const gen=gdGen;
 try{
  await gdSceneFetch();
  if(gen!==gdGen)return;
  gdEditorLive=gdLiveSupported&&!imported;gId('gdSceneLiveBox').hidden=!gdLiveSupported;gId('gdSceneLiveToggle').checked=gdEditorLive;
  const current=gdSceneTargetSegs(gdEditorTargets)[0];gdEditorColors=gdThemeMatch(current)>=0?current.col.map(c=>c.slice()):null;const working=gdLiveSupported&&current?.fx===232&&current.c3===8?gdLiveScene:null;
  let slot=initialSlot!==null?Math.min(7,initialSlot):current?.fx===232?Math.min(7,current.c3):0;
  if(working&&!initialDraft){
   const empty=gdSceneSlots.findIndex(x=>!x);if(empty>=0)slot=empty;
   else slot=0;
  }
  if(initialDraft){
   if(initialDraft.timeline&&gdSceneVersion!==2)throw Error('This timeline requires timeline-capable firmware.');
   const empty=gdSceneSlots.findIndex(x=>!x);
   if(initialSlot===null&&empty>=0)slot=empty;
   if(!imported&&!gdLiveSupported&&gdSceneSlots[slot]&&!confirm('All scene slots may be in use. Load this holiday as an unsaved draft in slot '+(slot+1)+'? Saving will replace '+gdSceneSlots[slot].name+'.')){
    dlg.close();gdSceneLock(false);return;
   }
  }
  gdSceneSelect(slot);
  if(initialDraft){
   const themeIndex=GD_HOLIDAY_CATALOG.findIndex(t=>t.scene[0]===initialDraft.name);gdEditorColors=!imported&&themeIndex>=0?gdColorTheme(themeIndex).col:null;
   gdSceneDraft=JSON.parse(JSON.stringify(initialDraft));gdHolidayPreviewStart(gdSceneDraft);gdSceneDirty=true;gdSceneRender();
   gdSceneMessage(imported?'Imported as a preview-only draft. Play on lights or save when ready.':gdLiveSupported?'Ready to play on lights. Saving is optional.':'Holiday timeline loaded as a draft. Save scene, then play.');
  }else if(working){gdSceneDraft=JSON.parse(JSON.stringify(working));gdHolidayPreviewStart(gdSceneDraft);gdSceneDirty=true;gdSceneRender();gdSceneMessage('Editing the live scene · Not saved')}
  else gdSceneMessage('Scenes are saved on this controller.');
 }catch(e){if(gen===gdGen){gdSceneMessage(e.message);gId('gdSceneForm').disabled=true;gId('gdSceneClose').disabled=false;gdSceneBusy=false;}return}
 if(gen===gdGen)gdSceneLock(false);
}
function gdSceneParseColor(s){return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16))}
function gdSceneHex(c){return '#'+c.slice(0,3).map(x=>x.toString(16).padStart(2,'0')).join('')}
function gdSceneChanged(){
 gdSceneResetScale();gdSceneForgetUndo();gdSceneDirty=true;gId('gdScenePlay').disabled=true;gdSceneMessage('Unsaved changes');gdQueueLive();
}
function gdSceneResetScale(){
 gdEditorScaleBase=null;
 for(const id of ['gdSceneMotion','gdSceneIntensity']){if(gId(id)){gId(id).value=100;gId(id+'Out').textContent='100%'}}
}
function gdSceneRender(keepScale=false){
 if(!keepScale)gdSceneResetScale();
 const s=gdSceneDraft;
 gId('gdSceneSlot').innerHTML=gdSceneSlots.map((c,i)=>'<option value="'+i+'">'+(i+1)+' · '+(c?c.name:'Empty')+'</option>').join('');
 gId('gdSceneSlot').value=gdSceneSlot;gId('gdSceneName').value=s.name;
 const template=gId('gdSceneTemplate');template.querySelector('[data-holiday]')?.remove();
 if(gdSceneVersion===2){
  const group=d.createElement('optgroup');group.label='Holiday timelines';group.dataset.holiday='1';
  GD_HOLIDAY_CATALOG.forEach((theme,i)=>{const opt=d.createElement('option');opt.value='holiday:'+i;opt.textContent=theme.scene[0]+' · '+theme.holiday;group.append(opt)});
  template.append(group);
 }
 gId('gdSceneBase').value=gdSceneHex(s.base);gId('gdSceneBaseW').value=s.base[3];
 gId('gdScenePlay').disabled=gdSceneDirty||!gdSceneSlots[gdSceneSlot];
 gId('gdSceneDelete').disabled=!gdSceneSlots[gdSceneSlot];gId('gdSceneAdd').disabled=s.layers.length===4;
 gId('gdSceneUndo').disabled=!gdSceneUndo;
 const select=(label,k,options,value)=>'<label>'+label+'<select data-k="'+k+'">'+options.map(([v,n])=>'<option value="'+v+'"'+(v===value?' selected':'')+'>'+n+'</option>').join('')+'</select></label>';
 const range=(name,k,value,max,min=0,step=1)=>'<label>'+name+' <output>'+value+'</output><input type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" data-k="'+k+'"></label>';
 const pick=(name,k,c)=>'<label>'+name+'<input type="color" data-color="'+k+'" value="'+gdSceneHex(c)+'"></label>'+range('White',k+'w',c[3],255);
 const controls=(l)=>select('Pattern',0,[[0,'Solid'],[1,'Bands'],[2,'Wave'],[3,'Comet'],[4,'Pools'],[5,'Sparkle']],l[0])+select('Direction',1,[[0,'Forward'],[1,'Reverse'],[2,'Center out'],[3,'Ends in']],l[1])+select('Blend',2,[[0,'Over'],[1,'Add'],[2,'Screen'],[3,'Lighten']],l[2])+select('Colors',3,[[0,'Solid'],[3,'Gradient']],l[3])+range('Width (pixels)',4,l[4],64,1)+range('Gap (pixels)',5,l[5],63)+range('Motion speed',6,l[6],65535)+range('Opacity',11,l[11],255);
 const advanced=l=>range('Color cycle',7,l[7],255)+range('Pulse rate',8,l[8],255)+range('Pulse minimum',9,l[9],255)+range('Pulse maximum',10,l[10],255)+range('Position offset',12,l[12],255)+range('Color offset',13,l[13],255)+range('Pulse offset',14,l[14],255)+range('Sparkle density',15,l[15],255);
 gId('gdSceneLayers').innerHTML=s.layers.map((l,i)=>'<section class="gdSceneLayer" data-layer="'+i+'"><header><b>Layer '+(i+1)+'</b><div><button type="button" data-op="up" aria-label="Move layer earlier" '+(!i?'disabled':'')+'>↑</button><button type="button" data-op="down" aria-label="Move layer later" '+(i===s.layers.length-1?'disabled':'')+'>↓</button><button type="button" data-op="remove" aria-label="Remove layer" '+(s.layers.length===1?'disabled':'')+'>×</button></div></header><div class="gdSceneFields">'+controls(l)+pick('Color A','a',s.from[i])+'<div class="gdSceneColorB" '+(l[3]!==3?'hidden':'')+'>'+pick('Color B','b',s.to[i])+'</div></div><details><summary>Advanced timing and sparkle</summary><div class="gdSceneFields">'+advanced(l)+'</div></details></section>').join('');
 for(const el of gId('gdSceneLayers').querySelectorAll('[data-layer]')){
  const i=+el.dataset.layer,l=s.layers[i];
  el.oninput=e=>{
   const x=e.target,k=x.dataset.k;
   if(x.dataset.color){gdEditorColors=null;const c=x.dataset.color==='a'?s.from[i]:s.to[i];c.splice(0,3,...gdSceneParseColor(x.value))}
   else if(k==='aw'||k==='bw'){(k==='aw'?s.from[i]:s.to[i])[3]=+x.value}
   else if(k!==undefined){
    l[+k]=+x.value;
    if(+k===9&&l[9]>l[10]){l[10]=l[9];const y=el.querySelector('[data-k="10"]');y.value=l[10];y.previousElementSibling.textContent=l[10]}
    if(+k===10&&l[10]<l[9]){l[9]=l[10];const y=el.querySelector('[data-k="9"]');y.value=l[9];y.previousElementSibling.textContent=l[9]}
    if(+k===3){el.querySelector('.gdSceneColorB').hidden=l[3]!==3;gdTimelineRender()}
   }else return;
   if(x.type==='range')x.previousElementSibling.textContent=x.value;
   gdSceneChanged();
  };
  el.onclick=e=>{
   const op=e.target.dataset.op;
   if(!op)return;
   const j=op==='up'?i-1:i+1;
   for(const a of [s.layers,s.from,s.to]){
    if(op==='remove')a.splice(i,1);else [a[i],a[j]]=[a[j],a[i]];
   }
   if(s.timeline){
    if(op==='remove')s.timeline.keys=s.timeline.keys.filter(k=>k.layer!==i);
    for(const k of s.timeline.keys){
     if(op==='remove'){if(k.layer>i)k.layer--}
     else if(k.layer===i)k.layer=j;else if(k.layer===j)k.layer=i;
    }
    s.timeline.keys.sort(gdTimelineSort);gdTimelineLayer=Math.min(gdTimelineLayer,s.layers.length-1);
    if(!s.timeline.keys.includes(gdTimelineSelected))gdTimelineSelected=null;
   }
   gdSceneForgetUndo();gdSceneDirty=true;gdSceneRender();gdQueueLive();
  };
 }
 gdTimelineRender();
 if(gdSceneDirty)gdSceneMessage('Unsaved changes');
}
async function gdSceneSave(clear){
 if(gdSceneBusy)return;
 const gen=gdGen,slot=gdSceneSlot;
 if(!clear&&gdSceneSlots[slot]&&gdSceneDirty&&!confirm('Replace saved scene “'+gdSceneSlots[slot].name+'” in slot '+(slot+1)+'?'))return;
 await gdFlushLive();if(gen!==gdGen)return;
 gdSceneLock(true);gdSceneMessage('Saving to controller…');
 try{
  if(!clear&&gdSceneDraft.timeline&&gdSceneVersion!==2)throw Error('Install timeline-capable firmware before saving this scene.');
  const data=gdSceneEncode(clear?null:gdSceneDraft),existing=gdSceneBaseline,latest=await gdSceneFetch();
  if(latest.slots[slot]!==existing)throw Error('This slot changed elsewhere. Reopen the editor before saving.');
  await gdWriteScene(slot,data,existing,gen);
  if(!clear&&gdLiveSupported){
   const state=await gdGetState(gen);
   const targets=gdSceneTargetSegs(gdEditorTargets,state.seg,state.mainseg).filter(g=>g.fx===232&&g.c3===8);
   if(targets.length)await gdApplyState(targets.map(g=>({id:g.id,fx:232,c3:slot,fxdef:false})),gen);
  }
  gdSceneSelect(slot);gdSceneMessage(clear?'Slot cleared.':'Scene saved. Play saved to recall it.');
 }catch(e){if(gen===gdGen)gdSceneMessage(e.message)}
 finally{if(gen===gdGen)gdSceneLock(false)}
}

setInterval(()=>{
 const dlg=gId('gdSceneDialog');
 if(!dlg?.open||!gdSceneDraft||d.hidden)return;
 const cv=gId('gdSceneCanvas'),ctx=cv.getContext('2d'),n=+gId('gdSceneLength').value;
 gId('gdSceneLengthOut').textContent=n;
 const s=gdSceneDraft;
 let f;
 if(s.timeline){
  const raw=gdTimelineRaw();
  if(gdTimelineClock.playing&&s.timeline.mode===2&&raw>=s.timeline.duration*100){
   gdTimelineClock={playing:false,offset:s.timeline.duration*100,start:0,local:true};
  }
  gdTimelineUpdateCursor();
  f=gdSceneFrame(s,gdTimelineRaw()/1000,gdTimelineClock.local);
 }else f=gdLayerPrepareScene(s,gdMotion.matches?.35:performance.now()/1000);
 ctx.clearRect(0,0,cv.width,cv.height);
 const step=cv.width/n;
 for(let i=0;i<n;i++){
  ctx.fillStyle='rgb('+gdSceneDisplay(gdSceneRGBA(s,f,i,n))+')';
  ctx.beginPath();ctx.arc((i+.5)*step,cv.height/2,Math.max(1,Math.min(12,step*.40)),0,Math.PI*2);ctx.fill();
 }
},80);
