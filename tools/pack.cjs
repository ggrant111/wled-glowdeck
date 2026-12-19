// Use the dependencies already pinned by the WLED checkout.
const fs = require('node:fs');
const load = require('node:module').createRequire(process.cwd()+'/package.json');
const minify = load('html-minifier-terser').minify;
const zopfli = load('@gfx/zopfli');
(async () => {
 const source = fs.readFileSync(__dirname+'/../web/sports.htm','utf8');
 const html = await minify(source, {
   collapseWhitespace:true, conservativeCollapse:true, removeComments:true,
   minifyCSS:true, minifyJS:{toplevel:true,mangle:{reserved:['poll']},compress:{passes:2}}
 });
 const page = Buffer.from(html);
 const zipped = await zopfli.gzipAsync(page,{numiterations:15});
 if (!require('node:zlib').gunzipSync(zipped).equals(page)) throw Error('Compression mismatch');
 process.stdout.write(Buffer.from(zipped).toString('base64'));
})().catch(e=>{console.error(e);process.exitCode=1});
