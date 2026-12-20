// Run with Node 20+, OpenSSL and Playwright Chromium.
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {execFileSync} = require('node:child_process');
const {createHash, createPublicKey} = require('node:crypto');
const {createServer} = require('node:http');
const {chromium} = require('playwright');

test('GlowDeck HTTPS install, controller traffic and offline launch', async t => {
  const {companion} = await import('./server.mjs');
  const ip = '127.0.0.1';
  const pem = execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048',
    '-subj', '/CN=' + ip, '-addext', 'subjectAltName=IP:' + ip, '-days', '1', '-keyout', '-', '-out', '-'],
    {stdio: ['ignore', 'pipe', 'ignore']});
  const publicKey = createPublicKey(pem).export({type: 'spki', format: 'der'});
  const pin = createHash('sha256').update(publicKey).digest('base64');
  const posts = [];
  const device = createServer(async (req, res) => {
    if (req.method === 'POST') {
      let body = '';
      for await (const data of req) body += data;
      posts.push({origin: req.headers.origin, body});
      return res.end('ok');
    }
    if (req.url.startsWith('/json')) return res.end('{"on":true}');
    res.writeHead(200, {'Content-Type':'text/html'}).end(`<!doctype html>
      <link rel="manifest" href="/glowdeck.webmanifest">
      <title>GlowDeck</title><script>navigator.serviceWorker.register('/gd-sw.js')</script>`);
  }).listen(0, ip);
  device.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] +
      '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n' +
      'Connection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n\x81\x02ok', 'latin1');
    socket.on('data', () => socket.end());
  });
  t.after(() => device.close());
  await once(device, 'listening');
  const controller = ip + ':' + device.address().port;
  const options = {controller, cert: pem, key: pem, port: 0};
  assert.throws(() => companion({...options, bind: '0.0.0.0'}));
  assert.throws(() => companion({...options, controller: 'example.org'}));
  const server = companion(options);
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'https://' + ip + ':' + server.address().port;
  const browser = await chromium.launchPersistentContext('', {executablePath: process.env.CHROMIUM,
    args: ['--ignore-certificate-errors-spki-list=' + pin]});
  t.after(() => browser.close());
  const page = await browser.newPage();
  const session = await page.context().newCDPSession(page);
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const manifest = await session.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  const app = JSON.parse(manifest.data);
  assert.equal(app.display, 'standalone');
  assert.equal(app.start_url, '/');
  for (const {src, sizes} of app.icons) {
    const width = await page.evaluate(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth;
    }, src);
    if (sizes !== 'any') assert.equal(sizes, width + 'x' + width);
  }
  assert.deepEqual((await session.send('Page.getInstallabilityErrors')).installabilityErrors, []);

  const post = () => page.evaluate(() => fetch('/json/state',
    {method:'POST', body:'{"on":false}'}).then(r => r.text()));
  assert.equal(await post(), 'ok');
  assert.deepEqual(posts, [{origin: 'http://' + controller, body:'{"on":false}'}]);
  const denied = await page.request.post(origin + '/json/state', {
    ignoreHTTPSErrors:true, headers: {Origin:'https://example.org'}});
  assert.equal(denied.status(), 403);
  assert.equal(await page.evaluate(() => new Promise((resolve, reject) => {
    const socket = new WebSocket('wss://' + location.host + '/ws');
    socket.onerror = () => reject(Error('WebSocket failed'));
    socket.onmessage = event => { socket.close(); resolve(event.data); };
  })), 'ok');

  await page.reload();
  assert.equal(await page.evaluate(() => fetch('/json/info').then(r => r.json()).then(i => i.on)), true);
  await page.context().setOffline(true);
  await page.reload();
  assert.equal(await page.title(), 'GlowDeck offline');
  await assert.rejects(() => page.evaluate(() => fetch('/json/info')));
  await assert.rejects(post);
  await page.context().setOffline(false);
  await page.getByRole('button', {name:'Try again'}).click();
  await page.waitForFunction(() => document.title === 'GlowDeck');
  assert.equal(posts.length, 1);
  device.close();
  await page.reload();
  assert.equal(await page.title(), 'GlowDeck offline');
});
