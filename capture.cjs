const {chromium}=require('playwright'),fs=require('fs');
(async()=>{
const b=await chromium.launch({channel:'chrome'});
try{
const p=await b.newPage({viewport:{width:420,height:870},deviceScaleFactor:1.5});
let status={board:'gd_c3_4m',fw:'2.10.28',room:200000,keep:180000,ota:true,version:'2.10.28',repo:'ggrant111/wled-glowdeck',gh:{phase:0,ok:true,tag:'v2.10.29',size:112640,done:0,total:0,msg:'Checked GitHub'}};
await p.route('**/*',r=>{
const u=new URL(r.request().url()).pathname;
if(u==='/gd/status')return r.fulfill({json:status});
if(u==='/'||u==='/gd')return r.fulfill({contentType:'text/html',body:fs.readFileSync(u==='/'?'web/wled/welcome.htm':'web/recovery.htm')});
return r.abort()
});
const shot=async (name,el=p)=>el.screenshot({path:'shots/'+name+'.png',...(el===p?{fullPage:true}:{})});
await p.goto('http://controller.test/');
await shot('welcome');
await shot('wifi',p.locator('section').first());
await p.goto('http://controller.test/gd');
await p.waitForSelector('#all');
await shot('updates',p.locator('#gh'));
await shot('updates-page');
status.version='';status.fw='2.10.29';
await p.reload();
await p.waitForSelector('#ui');
const buffer=Buffer.alloc(112640);buffer.write('GDU2501!');buffer.write(status.board,8);buffer.write(status.fw,32);
let files=[{name:status.board+'_v2.10.29.gdu',mimeType:'application/octet-stream',buffer}];
const panel=p.locator('section').filter({has:p.locator('#install')});
await p.setInputFiles('#file',files);
await p.waitForSelector('#install:enabled');
await shot('interface',panel);
await shot('interface-page');
files.unshift({name:status.board+'_v2.10.29.ota.bin',mimeType:'application/octet-stream',buffer:Buffer.alloc(1845600,233)});
await p.setInputFiles('#file',files);
await p.waitForSelector('#fwsum');
await shot('pair',panel);
buffer.fill(0,8,32);buffer.write('gd_s3_8m',8);
await p.setInputFiles('#file',{name:'gd_s3_8m_v2.10.29.gdu',mimeType:'application/octet-stream',buffer});
await p.waitForSelector('#install:disabled');
await p.waitForTimeout(300);
await shot('mismatch',panel);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})