// Colors → Save as preset: save what is showing as a new preset, or update the loaded one.
// Usage: node tests/save.cjs [WLED checkout, default .build/WLED] (supplies iro.js and rangetouch.js)
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const {makeDevice,attach}=require('./segments.cjs');
async function open(browser,opts,presets,setup){
 const ctx=await browser.newContext(opts),page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const dev=makeDevice(45);
 dev.presets=presets;
 setup?.(dev);
 await attach(page,dev);
 if(opts.wide)await page.addInitScript(()=>localStorage.setItem('gdWide','true'));
 await page.goto('http://wled.local/');
 await page.waitForTimeout(2500);
 return {ctx,page,dev,errors};
}
const saves=dev=>dev.log.filter(b=>b.psave);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 try{
  for(const [name,opts] of [['phone',{...devices['iPhone 13'],deviceScaleFactor:1}],['desktop',{viewport:{width:1280,height:860}}],['wide layout',{viewport:{width:1500,height:900},wide:true}]]){
   const {ctx,page,dev,errors}=await open(browser,opts,{0:{},1:{n:'Rainbow',seg:[{col:[[255,0,0]],fx:9,pal:0}]},3:{n:'Calm',seg:[{col:[[0,0,255]],fx:2,pal:0}]}});
   const row=page.locator('#links .gdSaveRow');
   assert(await row.isVisible(),name+': Save as preset is on Colors');
   // New preset: named after the effect, numbered when taken, saved to the lowest free ID.
   await row.click();
   await page.waitForTimeout(300);
   assert(await page.evaluate(()=>gId('gdSave').matches(':modal')));
   assert.equal(await page.inputValue('#gdSaveN'),'Rainbow 2');
   assert(await page.isHidden('#gdSaveMode'),name+': no update choice without a loaded preset');
   assert.match(await page.textContent('#gdSaveLook'),/Rainbow · 3 segments/);
   await page.fill('#gdSaveN','calm');
   assert.match(await page.textContent('#gdSaveWarn'),/already have a preset named “calm”/);
   await page.fill('#gdSaveN','Evening');
   assert(await page.isHidden('#gdSaveWarn'));
   await page.keyboard.press('Enter');
   await page.waitForTimeout(400);
   let s=saves(dev).at(-1);
   assert.deepEqual([s.psave,s.n,s.ib,s.sb,'ql' in s,'bootps' in s],[2,'Evening',true,true,false,false],name+': saved as preset 2 with brightness and layout');
   assert(!(await page.evaluate(()=>gId('gdSave').open)),name+': the sheet closes');
   assert.match(await page.textContent('#toast'),/Saved “Evening”/);
   assert((await page.$$eval('#gdQP button',a=>a.map(b=>b.textContent))).includes('Evening'),name+': the new chip appears at once');
   assert(await page.$('#gdQP [data-p="2"] .presetDot'),name+': with its look');
   await page.waitForTimeout(900);
   assert.equal(await page.evaluate(()=>pJson[2]?.n),'Evening',name+': reloaded from the controller');
   // More options go with the save.
   await row.click();
   await page.waitForTimeout(300);
   await page.click('.gdSaveMore summary');
   await page.uncheck('#gdSaveBri');
   await page.uncheck('#gdSaveSb');
   await page.check('#gdSaveBoot');
   await page.click('#gdSave .gdSaveGo');
   await page.waitForTimeout(400);
   s=saves(dev).at(-1);
   assert.deepEqual([s.psave,s.ib,s.sb,s.bootps],[4,false,false,4],name+': options and boot preset');
   // Escape and Cancel close without saving.
   const count=saves(dev).length;
   await row.click();await page.waitForTimeout(200);
   await page.keyboard.press('Escape');await page.waitForTimeout(200);
   await row.click();await page.waitForTimeout(200);
   await page.click('#gdSave .gdSegFoot [data-x]');await page.waitForTimeout(200);
   assert.equal(saves(dev).length,count);
   // A loaded preset can be updated in place.
   dev.state.ps=3;
   await page.evaluate(()=>requestJson());
   await page.waitForTimeout(500);
   await row.click();
   await page.waitForTimeout(300);
   assert(await page.isVisible('#gdSaveMode'));
   assert.match(await page.textContent('#gdSaveMode'),/Update Calm/);
   assert.equal(await page.inputValue('#gdSaveN'),'Rainbow 3',name+': new is the default, numbered past the earlier save');
   await page.click('#gdSaveMode label:nth-child(2)');
   assert.equal(await page.inputValue('#gdSaveN'),'Calm');
   assert.equal(await page.textContent('#gdSave .gdSaveGo'),'Update');
   await page.click('#gdSave .gdSaveGo');
   await page.waitForTimeout(400);
   s=saves(dev).at(-1);
   assert.deepEqual([s.psave,s.n],[3,'Calm'],name+': updates the loaded preset');
   assert.match(await page.textContent('#toast'),/Updated “Calm”/);
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  // With quick-load presets the quick row shows only those, so offer to add the new one.
  {
   const {ctx,page,dev,errors}=await open(browser,{viewport:{width:1000,height:800}},{0:{},1:{n:'Warm',ql:'W',seg:[{col:[[255,170,90]],fx:0}]},2:{n:'Cold',seg:[{col:[[0,0,255]],fx:0}]}});
   await page.click('#links .gdSaveRow');
   await page.waitForTimeout(300);
   assert(await page.isVisible('#gdSaveQL'));
   assert(await page.isChecked('#gdSaveQL'));
   await page.fill('#gdSaveN','Ocean glow');
   await page.click('#gdSave .gdSaveGo');
   await page.waitForTimeout(400);
   assert.equal(saves(dev).at(-1).ql,'Oc','quick-load label from the name');
   assert.deepEqual(await page.$$eval('#gdQP button',a=>a.map(b=>b.textContent)),['Warm','Ocean glow']);
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  // No free slot: only updating is possible.
  {
   const full={0:{}};for(let i=1;i<=250;i++)full[i]={n:'P'+i,seg:[{col:[[i,0,0]],fx:0}]};
   const {ctx,page,errors}=await open(browser,{viewport:{width:1000,height:800}},full);
   await page.click('#links .gdSaveRow');
   await page.waitForTimeout(300);
   assert.match(await page.textContent('#gdSaveWarn'),/All 250 preset slots/);
   assert(await page.isDisabled('#gdSave .gdSaveGo'));
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log('Save preset checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
