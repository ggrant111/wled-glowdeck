// Shrink the main screen that WLED's bundler produced. Its scripts share one scope, so their
// top-level names can be shortened too. Names that also appear inside a string, in the page's
// HTML or as window.name are kept: inline handlers such as onclick="openTab(0)" look them up.
// Usage: node pack_main.cjs < page.gz > page.gz, from the WLED checkout (for its dependencies).
const fs=require('node:fs'),zlib=require('node:zlib');
const load=require('node:module').createRequire(process.cwd()+'/package.json');
const {minify}=load('terser'),acorn=load('acorn'),CleanCSS=load('clean-css'),zopfli=load('@gfx/zopfli');
const words=(text,into)=>{for(const w of text.match(/[A-Za-z_$][\w$]*/g)||[])into.add(w)};
(async()=>{
 const page=zlib.gunzipSync(fs.readFileSync(0)).toString('utf8');
 const scripts=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)],styles=[...page.matchAll(/<style>([\s\S]*?)<\/style>/g)];
 if(scripts.length<2||!styles.length)throw Error('Unexpected main page');
 const code=scripts.map(m=>m[1].replace(/;?\s*$/,';')).join('\n');
 let html=page;
 for(const m of [...scripts,...styles])html=html.replace(m[0],()=>'');
 const keep=new Set();
 words(html,keep);
 for(const t of acorn.tokenizer(code,{ecmaVersion:'latest'}))
  if(t.type.label==='string'||t.type.label==='template')words(String(t.value),keep);
 for(const m of code.matchAll(/window\.([\w$]+)/g))keep.add(m[1]);
 const js=await minify(code,{ecma:2020,mangle:{toplevel:true,reserved:[...keep]},compress:{ecma:2020,passes:2,toplevel:true,top_retain:[...keep]}});
 const css=new CleanCSS({level:{1:{},2:{restructureRules:false}}}).minify(styles.map(m=>m[1]).join('\n'));
 if(css.errors.length)throw Error(css.errors.join('; '));
 // Put the styles back in <head> and the script at the end of <body>, where they were.
 let out=page;
 styles.forEach((m,i)=>{out=out.replace(m[0],()=>i?'':'<style>'+css.styles+'</style>')});
 scripts.forEach((m,i)=>{out=out.replace(m[0],()=>i<scripts.length-1?'':'<script>'+js.code.replace(/<\/script/g,'<\\/script')+'</script>')});
 const data=Buffer.from(out),zipped=Buffer.from(await zopfli.gzipAsync(data,{numiterations:15}));
 if(!zlib.gunzipSync(zipped).equals(data))throw Error('Compression mismatch');
 process.stdout.write(zipped);
})().catch(e=>{console.error(e);process.exitCode=1});
