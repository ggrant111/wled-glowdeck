// Give installed apps a safe way back when the controller or companion is
// unreachable. Never store or replay commands, API data or an old interface.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !['/', '/sports'].includes(url.pathname)) return;
  event.respondWith(fetch(request).then(response =>
    [502, 503, 504].includes(response.status) ? offline() : response, offline));
});

function offline() {
  return new Response(`<!doctype html><html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0c0d10">
<title>GlowDeck offline</title>
<style>
body{margin:0;background:#0c0d10;color:#fff;font:16px/1.45 system-ui;display:grid;place-items:center;min-height:100svh}
main{max-width:315px;padding:26px;text-align:center}
b{font:italic 900 20px Arial;letter-spacing:-1px}span{color:#bbf763}
b:before{content:"";display:inline-block;width:4px;height:14px;transform:skew(-18deg);background:#bbf763;box-shadow:6px 0 #bbf763,12px 0 #bbf763;margin-right:18px}
h1{font-size:27px;letter-spacing:-.8px;margin:28px 0 10px}
p{margin:0;color:#a3a5af}
button{margin-top:24px;border:0;background:#bbf763;border-radius:24px;padding:13px 26px;color:#0c0d10;font:600 16px system-ui}
</style>
<main>
<b>GLOW<span>DECK</span></b>
<h1>Can’t reach your lights</h1>
<p>Check your Wi-Fi and make sure the controller and GlowDeck companion are on.</p>
<button onclick="location.reload()">Try again</button>
</main></html>`, {headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});
}
