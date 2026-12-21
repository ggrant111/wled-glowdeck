// The quick preset row under the power card scrolls sideways: faded edges show there is more,
// arrows and the mouse wheel scroll it on desktop, and the loaded preset stays in view.
// Usage: node tests/quickrow.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const {makeDevice,attach}=require('./segments.cjs');
const device=n=>{const dev=makeDevice(45);dev.presets={0:{}};for(let i=1;i<=n;i++)dev.presets[i]={n:'Preset look '+String(i).padStart(2,'0'),seg:[{col:[[i*12,80,200]],fx:0}]};return dev};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try{
  const st=p=>p.evaluate(()=>{const r=gId('gdQP'),w=gId('gdQPw');return {sl:r.scrollLeft,max:r.scrollWidth-r.clientWidth,l:w.hasAttribute('data-l'),r:w.hasAttribute('data-r'),arrows:[...w.querySelectorAll('.gdQPa')].map(a=>getComputedStyle(a).display!=='none'),chips:[...r.children].map(b=>b.textContent)}});
  {
   const ctx=await browser.newContext({viewport:{width:1280,height:800}}),page=await ctx.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const dev=device(20);await attach(page,dev);
   await page.goto('http://wled.local/');await page.waitForTimeout(2500);
   let s=await st(page);
   assert.equal(s.chips.length,13,'12 presets and All presets');
   assert.equal(s.chips.at(-1),'All presets');
   assert(s.max>0&&!s.l&&s.r,'more to the right only');
   assert.deepEqual(s.arrows,[false,true],'a forward arrow with a mouse');
   assert.notEqual(await page.$eval('#gdQP',r=>getComputedStyle(r).maskImage),'none','the cut-off edge fades');
   // The mouse wheel scrolls the row, and the page again once the row reaches its end.
   const box=await page.locator('#gdQP').boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await page.mouse.wheel(0,200);await page.waitForTimeout(300);
   s=await st(page);
   assert(s.sl>100&&s.l&&s.r,'wheel scrolls sideways');
   assert.deepEqual(s.arrows,[true,true]);
   await page.click('.gdQPa[data-d="1"]');await page.waitForTimeout(800);
   s=await st(page);
   assert(s.sl>=s.max-1&&!s.r,'arrow scrolls to the end');
   assert.deepEqual(s.arrows,[true,false]);
   const scrolled=await page.evaluate(()=>{const e=new WheelEvent('wheel',{deltaY:100,bubbles:true,cancelable:true});gId('gdQP').dispatchEvent(e);return e.defaultPrevented});
   assert(!scrolled,'at the end the wheel is left to the page');
   await page.click('.gdQPa[data-d="-1"]');await page.waitForTimeout(800);
   assert((await st(page)).sl<s.max,'back arrow');
   // All presets opens the Presets tab.
   await page.click('#gdQP .gdQPmore');await page.waitForTimeout(400);
   assert.equal(await page.evaluate(()=>iSlide),3);
   await page.evaluate(()=>openTab(0));
   // Loading a preset at the far end brings its chip into view.
   await page.evaluate(()=>gId('gdQP').scrollLeft=0);
   dev.state.ps=12;await page.evaluate(()=>requestJson());await page.waitForTimeout(600);
   const seen=await page.evaluate(()=>{const b=gId('gdQP').querySelector('.gdOn'),r=gId('gdQP').getBoundingClientRect(),c=b.getBoundingClientRect();return [b.dataset.p,c.left>=r.left-1&&c.right<=r.right+1]});
   assert.deepEqual(seen,['12',true],'the loaded preset is scrolled into view');
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  {
   // A row that fits has no fades or arrows.
   const ctx=await browser.newContext({viewport:{width:1280,height:800}}),page=await ctx.newPage();
   await attach(page,device(3));await page.goto('http://wled.local/');await page.waitForTimeout(2500);
   const s=await st(page);
   assert(s.max<=0&&!s.l&&!s.r&&s.arrows.every(a=>!a)&&s.chips.length===3);
   await ctx.close();
  }
  {
   // Touch: fades but no arrows; the row still swipes.
   const ctx=await browser.newContext({...devices['iPhone 13'],deviceScaleFactor:1}),page=await ctx.newPage();
   await attach(page,device(20));await page.goto('http://wled.local/');await page.waitForTimeout(2500);
   const s=await st(page);
   assert(s.r&&s.arrows.every(a=>!a),'phones get the fade, not arrows');
   assert.equal(await page.$eval('#gdQP',r=>getComputedStyle(r).overflowX),'auto');
   await ctx.close();
  }
  console.log('Quick preset row checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
