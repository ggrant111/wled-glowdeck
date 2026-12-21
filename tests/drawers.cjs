// The Effect and Segments rows on the Colors tab open drawers instead of jumping to another tab.
// Usage: node tests/drawers.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {makeDevice,attach}=require('./segments.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try{
  for(const [name,viewport] of [['phone',{width:390,height:844}],['desktop',{width:1100,height:820}]]){
   const page=await browser.newPage({viewport});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const dev=makeDevice(45);
   await attach(page,dev);
   await page.goto('http://wled.local/');
   await page.waitForTimeout(2500);
   const fxRow=page.locator('#links .jump').first(), segRow=page.locator('#links .jump[onclick="gdSegSheet()"]');
   const sheet=()=>page.evaluate(()=>{const d=gId('gdAdjust');return {
    open:d.open,modal:d.matches(':modal'),title:gId('gdAdjustT').textContent,tab:iSlide,
    sliders:[...d.querySelectorAll('.slider:not(.hide)')].length,none:!d.querySelector('.gdNoSet').hidden,
    change:getComputedStyle(d.querySelector('.gdChange')).display!='none'}});

   // Effect drawer: the playing effect and its sliders, without leaving Colors.
   await fxRow.click();await page.waitForTimeout(400);
   let s=await sheet();
   assert(s.open&&s.modal,name+': effect drawer opens as a modal sheet');
   assert.equal(s.tab,0,name+': stays on Colors');
   assert.equal(s.title,'Rainbow');
   assert(s.sliders>=2&&!s.none&&s.change,name+': sliders and Change effect shown');
   const speed=page.locator('#gdAdjust #sliderSpeed');
   await speed.evaluate(e=>{e.value=200;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))});
   await page.waitForTimeout(600);
   assert.equal(dev.state.seg[0].sx,200,name+': a slider in the drawer changes the effect');
   // An effect with nothing to adjust says so.
   await page.evaluate(()=>requestJson({seg:{fx:0}}));await page.waitForTimeout(800);
   s=await sheet();
   assert.equal(s.title,'Solid');
   assert(s.none,name+': Solid has no settings note');
   await page.keyboard.press('Escape');await page.waitForTimeout(300);
   assert(!(await sheet()).open,name+': Escape closes the drawer');
   // Change effect goes to the effect list with the playing effect in view, and the docked sheet is back to normal.
   await page.evaluate(()=>requestJson({seg:{fx:9}}));await page.waitForTimeout(800);
   await fxRow.click();await page.waitForTimeout(300);
   await page.click('#gdAdjust .gdChange');await page.waitForTimeout(800);
   s=await sheet();
   assert.equal(s.tab,1,name+': Change effect opens Effects');
   assert(!s.modal,name+': the drawer is no longer modal');
   const tile=page.locator('#gdGrid [data-fx="9"]');
   assert(await tile.isVisible(),name+': the playing effect is in the list');
   const box=await tile.boundingBox();
   assert(box.y>=0&&box.y+box.height<=viewport.height,name+': the playing effect is scrolled into view');
   await page.evaluate(()=>openTab(0));await page.waitForTimeout(400);

   // Segments drawer: pick which segments edits go to and switch them on or off.
   await segRow.click();await page.waitForTimeout(400);
   const rows=page.locator('#gdSegList input');
   assert.equal(await rows.count(),3,name+': one row per segment');
   assert(await page.evaluate(()=>gId('gdSegs').matches(':modal')));
   assert.equal(await page.evaluate(()=>iSlide),0);
   await rows.nth(1).check();await page.waitForTimeout(700);
   assert.deepEqual(dev.state.seg.map(x=>x.sel),[true,true,false],name+': ticking adds a segment');
   assert.equal(await page.textContent('#segName'),'2 selected');
   const was=dev.state.seg[2].on;
   await page.locator('.gdSegPw').nth(2).click();await page.waitForTimeout(700);
   assert.equal(dev.state.seg[2].on,!was,name+': power toggles one segment');
   assert.equal(await page.locator('.gdSegPw').nth(2).getAttribute('aria-pressed'),String(!was));
   await rows.nth(0).uncheck();await page.waitForTimeout(500);
   await rows.nth(1).click();await page.waitForTimeout(700);
   assert.deepEqual(dev.state.seg.map(x=>x.sel),[false,true,false],name+': the last segment stays selected');
   assert(await rows.nth(1).isChecked());
   await page.click('#gdSegs [data-a=all]');await page.waitForTimeout(700);
   assert.deepEqual(dev.state.seg.map(x=>x.sel),[true,true,true],name+': Select all');
   await page.click('#gdSegs [data-a=edit]');await page.waitForTimeout(500);
   assert(!(await page.evaluate(()=>gId('gdSegs').open)));
   assert.equal(await page.evaluate(()=>iSlide),2,name+': Edit segments opens the builder');
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('Drawer checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
