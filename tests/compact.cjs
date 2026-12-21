// The controller card shrinks to one row as soon as the open tab's content starts scrolling under
// it, on phones and on wider screens, and comes back at the top.
// Usage: node tests/compact.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {makeDevice,attach}=require('./segments.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try{
  const state=p=>p.evaluate(()=>{
   const tab=document.getElementsByClassName('tabcontent')[iSlide];
   return {compact:document.body.classList.contains('gdCompact'),top:tab.getBoundingClientRect().top,st:tab.scrollTop};
  });
  const wheel=async(p,dy)=>{await p.mouse.wheel(0,dy);await p.waitForTimeout(300);return state(p)};
  for(const [name,viewport,hash,wide] of [
   ['phone',{width:390,height:844},'',false],
   ['desktop',{width:1400,height:900},'#Effects',false],
   ['wide layout',{width:1500,height:900},'#Effects',true],
  ]){
   const page=await browser.newPage({viewport});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await attach(page,makeDevice(45));
   if(wide)await page.addInitScript(()=>localStorage.setItem('gdWide','true'));
   await page.goto('http://wled.local/'+hash);
   await page.waitForTimeout(2500);
   const box=await page.locator(wide?'#Effects':'.tabcontent >> nth=0').boundingBox();
   await page.mouse.move(wide?box.x+box.width/2:viewport.width/2,viewport.height*.75);
   const start=await state(page);
   assert(!start.compact,name+': full card at the top');
   assert(!(await wheel(page,3)).compact,name+': a nudge keeps the full card');
   const on=await wheel(page,6);
   assert(on.compact,name+': compact as soon as the content scrolls');
   assert(on.top<start.top-50,name+': the content follows the smaller card up');
   assert((await wheel(page,40)).compact);
   assert((await wheel(page,-30)).compact,name+': stays compact while scrolled');
   assert(!(await wheel(page,-100)).compact,name+': full card back at the top');
   assert.deepEqual(errors,[]);
   await page.close();
  }
  // A tab that would stop scrolling once the card shrinks keeps the full card instead of flickering.
  const page=await browser.newPage({viewport:{width:1000,height:860}});
  await attach(page,makeDevice(45));
  await page.goto('http://wled.local/');
  await page.waitForTimeout(2500);
  await page.mouse.move(500,600);
  for(const dy of [10,10,30])assert(!(await wheel(page,dy)).compact,'short tab keeps the full card');
  console.log('Compact card checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
