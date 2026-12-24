// Assert actual dialog/control bounds, not only CSS overflow visibility.
// Run through effects.cjs with GD_LAYOUT_ONLY=1 and GD_BROWSER=webkit.
const assert=require('node:assert/strict');
async function assertSceneFits(page,name){
 const originalViewport=page.viewportSize();
 try {
  for(const width of name==='phone'?[320,360,375,390,440]:[1280]){
   await page.setViewportSize({width,height:originalViewport.height});
   // Allow dialog entry animation and mobile viewport reflow to complete.
   await page.waitForTimeout(300);
   const overflow=await page.locator('#gdSceneDialog').evaluate(d=>{
    d.querySelectorAll('details').forEach(e=>e.open=true);
    const r=d.getBoundingClientRect(),cs=getComputedStyle(d),left=r.left+parseFloat(cs.borderLeftWidth),right=r.right-parseFloat(cs.borderRightWidth);
    const bad=[...d.querySelectorAll('button,input,select,canvas,label,header,section,fieldset')].filter(e=>{
     const b=e.getBoundingClientRect();
     return b.width>0&&b.height>0&&(b.left<left-1||b.right>right+1);
    }).map(e=>e.id||e.className||e.tagName);
    return {bad,horizontal:d.scrollWidth-d.clientWidth,offscreen:r.left<-.5||r.right>innerWidth+.5};
   });
   assert.deepEqual(overflow.bad,[],name+' '+width+': controls fit horizontally');
   assert(overflow.horizontal<=1&&!overflow.offscreen,name+' '+width+': no scene dialog overflow');
  }
 }finally{
  await page.setViewportSize(originalViewport);
  await page.locator('#gdSceneDialog').evaluate(d=>d.querySelectorAll('details').forEach(e=>e.open=false));
 }
}
module.exports={assertSceneFits};
