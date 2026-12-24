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
    const errors = [];
    // The packaged script has shortened names, so walk every
    // screen and the dialogs that inline handlers and generated markup open.
    const p = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    p.setDefaultTimeout(6000);
    p.on('pageerror', error => errors.push(error.message));
    const dev = makeDevice(90);
    dev.info.vid = 2605010;
    dev.presets = {0:{},1:{n:'Aurora',seg:[{id:0,start:0,stop:90,fx:9,pal:0,col:[[255,0,0]]}]},2:{n:'Mix',playlist:{ps:[1],dur:[100]}}};
    await attach(p, dev);
    await p.route('http://wled.local/', route => route.fulfill({contentType:'text/html', body:gunzipSync(data.subarray(64,split))}));
    await p.route('**/sports*', route => route.fulfill({contentType:'text/html', body:gunzipSync(data.subarray(split,-32))}));
    await p.route('**/gd/status', route => route.fulfill({json:{fw:'2.11.0',version:'2.11.1'}}));
    await p.goto('http://wled.local/');
    assert.match(await p.getAttribute('link[rel=manifest]','href'), /^data:application\/manifest/);
    await p.locator('#ezPre [data-p="1"]').click();
    await p.waitForTimeout(400);
    assert.match(await p.innerText('#ezNow'), /Aurora/);
    await p.click('[data-z=edit]');
    await p.click('#ezStrip button >> nth=1');
    await p.click('#gdGrid [data-fx="2"] button');
    await p.waitForTimeout(400);
    assert.deepEqual(dev.state.seg.map(x => x.fx).filter(x => x===2).length, 1);
    await p.click('#ezTabs [data-t=color]');
    await p.click('#ezSw [aria-label=Red]');
    await p.click('[data-z=fine]');
    await p.fill('#hexc','00FF00');
    await p.click('#hexcnf');
    await p.click('#channels button:last-child');
    await p.waitForSelector('#sliderR');
    await p.click('#palpick');
    await p.click('dialog[open] .sheeth button');
    await p.click('[data-z=themes]');
    await p.click('#gdThemeClose');
    await p.click('#ezUndo');
    await p.click('#ezSave');
    await p.click('#gdSave .sheeth button');
    await p.click('#ezBack');
    await p.click('[data-z=presets]');
    await p.click('#pcont .e-icon');
    await p.locator('#pcont .expanded, #pcont .presin input').first().waitFor();
    await p.click('#putil button >> nth=0');
    await p.click('#ezBack');
    await p.click('#ezNav [data-go=schedule]');
    await p.click('#scPane [data-e=add], #scPane [data-tpl]');
    await p.click('#scEdit [data-x]');
    await p.click('#ezNav [data-go=settings]');
    await p.click('[data-z=look2]');
    await p.click('#ezNav [data-go=sports]');
    const frame = p.frameLocator('#gdPanel iframe');
    await frame.locator('#rows').waitFor();
    assert.equal(await frame.locator('header').count(),0);
    await frame.locator('html.light').waitFor({state:'attached'});
    await p.click('#ezNav [data-go=settings]');
    await p.click('#ezRows [data-z=zones]');
    await p.click('#ezSplit [data-n="2"]');
    await p.click('[data-z=apply]');
    await p.waitForTimeout(400);
    assert.deepEqual(dev.state.seg.map(x => [x.start,x.stop]), [[0,45],[45,90]]);
    await p.click('[data-z=segments]');
    await p.click('.gsC [data-a=edit]');
    await p.click('#gsEdit [data-x]');
    await p.click('#ezBack');
    await p.click('#ezBack');
    await p.click('[data-z=install]');
    await p.click('#installTips button');
    await p.click('[data-z=adv]');
    // Info shows GlowDeck versions and leaves controller switching to the picker.
    await p.click('[data-z=info]');
    await p.waitForSelector('#gdVer', {state:'visible'});
    assert.equal(await p.textContent('#gdVer td+td'), 'firmware 2.11.0, interface 2.11.1');
    const infoButtons = await p.locator('#info .ibtn').allTextContents();
    assert.ok(infoButtons.includes('Restart controller') && infoButtons.includes('Updates'));
    assert.ok(!infoButtons.some(t => /Instance|Reboot/.test(t)));
    await p.click('#info .close');
    assert.deepEqual(errors,[]);
    console.log('Packaged screens, dialogs and Sports integration passed');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1});
