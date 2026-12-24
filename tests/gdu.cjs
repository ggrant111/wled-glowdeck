// Run against an actual minified package after the UI build.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { gunzipSync } = require('node:zlib');
const { makeDevice, attach } = require('./segments.cjs');

async function run() {
  const data = fs.readFileSync(process.argv[2] || 'dist/ui/gd_esp32_4m.gdu');
  const split = 64 + data.readUInt32LE(56);
  const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    const dev = makeDevice();
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    await attach(p, dev);
    await p.route('http://wled.local/', route => route.fulfill({
      contentType:'text/html', body:gunzipSync(data.subarray(64,split))
    }));
    await p.route('**/sports*', route => route.fulfill({
      contentType:'text/html', body:gunzipSync(data.subarray(split,-32))
    }));
    await p.route('**/presets.json', route => route.fulfill({json:{1:{n:'Aurora'},2:{n:'Ocean'}}}));
    await p.route('**/gd/status', route => route.fulfill({json:{fw:'2.11.0',version:'2.11.1'}}));
    await p.goto('http://wled.local/');
    await p.waitForSelector('#gdQP button');
    const tap = selector => p.locator(selector).first().tap();
    const tab = name => p.locator('#bot button',{hasText:name}).tap();
    const attr = (selector, name) => p.getAttribute(selector,name);
    const command = async act => {
      const response = p.waitForResponse(r => r.url().endsWith('/json/si') && r.request().method()==='POST');
      await act();
      return (await response).request().postDataJSON();
    };

    assert.match(await attr('link[rel=manifest]','href'), /^data:application\/manifest/);
    assert.equal((await command(()=>tap('#buttonPower'))).on, false);
    assert.equal((await command(()=>tap('#buttonPower'))).on, true);
    await command(()=>p.press('#sliderBri','ArrowLeft'));
    assert.match(await p.textContent('#gdBriPct'), /%$/);
    await tap('#csl1');
    const quick = await command(()=>tap('button[aria-label=Blue]'));
    assert.deepEqual(quick.seg.col[1].slice(0,3),[48,122,255]);
    assert.deepEqual(quick.seg.col[0],[]);
    assert.equal(quick.seg.fx,undefined);
    await p.fill('#hexc','00FF00');
    const hex = await command(()=>tap('#hexcnf'));
    assert.deepEqual(hex.seg.col[1].slice(0,3),[0,255,0]);
    await tap('#channels button:last-child');
    await p.waitForSelector('#sliderR');
    await tap('#palpick');
    await p.waitForSelector('dialog[open] #pallist');
    await tap('dialog[open] .sheeth button');
    await tab('Effects');
    await p.fill('#gdSearch','Blink');
    await tap('#gdGrid [data-fx="1"] button+button');
    assert.equal(await attr('#gdGrid [data-fx="1"] button+button','aria-pressed'),'true');
    await command(()=>tap('#gdGrid [data-fx="1"] button'));
    await p.waitForSelector('#gdAdjust[open]');
    await tab('Sports');
    const frame = p.frameLocator('#gdPanel iframe');
    await frame.locator('#save').waitFor({state:'attached'});
    assert.equal(await frame.locator('header').count(),0);
    assert.equal(await p.isVisible('#gdAdjust'),false);
    await tap('#gdMenu');
    await tap('#gdTheme');
    await frame.locator('html.light').waitFor({state:'attached'});
    await tap('.gdNavX');
    await tab('Presets');
    assert.equal(await p.locator('#gdPanel iframe').count(),0);
    assert.equal((await command(()=>tap('#p2o .pname'))).pd,2);
    await tab('Segments');
    await p.waitForSelector('.gsC');
    await tab('Colors');
    await tap('#gdMenu');
    await tap('#installApp');
    await p.waitForSelector('#installTips[open]');
    await tap('#installTips button');
    for(const width of [320,430,800,900,1200,1440]){
      await p.setViewportSize({width,height:800});
      await p.waitForTimeout(400);
      const over = await p.evaluate(()=>['.device','#wheelCard','#tune','#bot'].filter(s=>{
        const el=document.querySelector(s);
        return el.scrollWidth>el.clientWidth+1;
      }));
      assert.deepEqual(over,[], 'Unexpected overflow at '+width+'px: '+over);
      if(width===1200) {
        await tap('#gdMenu');
        await tap('#gdWideSw');
        await tap('.gdNavX');
        assert.ok((await p.locator('#picker').boundingBox()).width>190);
        await tap('#gdMenu');
        await tap('#gdWideSw');
        await tap('.gdNavX');
      }
    }
    // Info shows GlowDeck versions and leaves controller switching to the menu.
    await p.evaluate(() => toggleInfo());
    await p.waitForSelector('#gdVer', {state:'visible'});
    assert.equal(await p.textContent('#gdVer td+td'), 'firmware 2.11.0, interface 2.11.1');
    const infoButtons = await p.locator('#info .ibtn').allTextContents();
    assert.ok(infoButtons.includes('Restart controller') && infoButtons.includes('Updates'));
    assert.ok(!infoButtons.some(t => /Instance|Reboot/.test(t)));
    assert.equal(await p.evaluate(() => typeof checkVersionUpgrade), 'undefined');
    assert.deepEqual(errors,[]);
    // The default layout from the same package. Its script has shortened names, so walk every
    // screen and the dialogs that inline handlers and generated markup open.
    const q = await browser.newPage({viewport:{width:390,height:844}});
    q.setDefaultTimeout(6000);
    q.on('pageerror', error => errors.push(error.message));
    const easy = makeDevice(90);
    easy.easy = true;
    easy.info.vid = 2605010;
    easy.presets = {0:{},1:{n:'Aurora',seg:[{id:0,start:0,stop:90,fx:9,pal:0,col:[[255,0,0]]}]},2:{n:'Mix',playlist:{ps:[1],dur:[100]}}};
    await attach(q, easy);
    await q.route('http://wled.local/', route => route.fulfill({contentType:'text/html', body:gunzipSync(data.subarray(64,split))}));
    await q.route('**/sports*', route => route.fulfill({contentType:'text/html', body:gunzipSync(data.subarray(split,-32))}));
    await q.goto('http://wled.local/');
    await q.locator('#ezPre [data-p="1"]').click();
    await q.waitForTimeout(400);
    assert.match(await q.innerText('#ezNow'), /Aurora/);
    await q.click('[data-z=edit]');
    await q.click('#ezStrip button >> nth=1');
    await q.click('#gdGrid [data-fx="2"] button');
    await q.waitForTimeout(400);
    assert.deepEqual(easy.state.seg.map(x => x.fx).filter(x => x===2).length, 1);
    await q.click('#ezTabs [data-t=color]');
    await q.click('#ezSw [aria-label=Red]');
    await q.click('#palpick');
    await q.click('dialog[open] .sheeth button');
    await q.click('[data-z=themes]');
    await q.click('#gdThemeClose');
    await q.click('#ezUndo');
    await q.click('#ezSave');
    await q.click('#gdSave .sheeth button');
    await q.click('#ezBack');
    await q.click('[data-z=presets]');
    await q.click('#pcont .e-icon');
    await q.locator('#pcont .expanded, #pcont .presin input').first().waitFor();
    await q.click('#putil button >> nth=0');
    await q.click('#ezBack');
    await q.click('#ezNav [data-go=schedule]');
    await q.click('#scPane [data-e=add], #scPane [data-tpl]');
    await q.click('#scEdit [data-x]');
    await q.click('#ezNav [data-go=sports]');
    await q.frameLocator('#gdPanel iframe').locator('#rows').waitFor();
    await q.click('#ezNav [data-go=settings]');
    await q.click('#ezRows [data-z=zones]');
    await q.click('#ezSplit [data-n="2"]');
    await q.click('[data-z=apply]');
    await q.waitForTimeout(400);
    assert.deepEqual(easy.state.seg.map(x => [x.start,x.stop]), [[0,45],[45,90]]);
    await q.click('[data-z=segments]');
    await q.click('.gsC [data-a=edit]');
    await q.click('#gsEdit [data-x]');
    assert.deepEqual(errors,[]);
    console.log('Packaged touch controls, Sports integration and responsive layouts passed');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1});
