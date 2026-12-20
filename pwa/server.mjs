// Optional HTTPS entry point for one trusted local GlowDeck controller.
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { isIPv4 } from 'node:net';
import { pathToFileURL } from 'node:url';

const assets = new Map([
  ['/glowdeck.webmanifest', 'application/manifest+json'],
  ['/gd-sw.js', 'text/javascript'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
  ['/icon.svg', 'image/svg+xml']
].map(([path, type]) => [path, { type, body: readFileSync(new URL('.' + path, import.meta.url)) }]));

function localIP(ip) {
  return isIPv4(ip) && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

function pick(headers, names) {
  return Object.fromEntries(names.filter(name => name in headers).map(name => [name, headers[name]]));
}

export function companion({controller, cert, key, bind = '127.0.0.1', host = bind, port = 8443}) {
  const device = new URL('http://' + controller);
  if (controller !== device.host || !localIP(device.hostname) || !localIP(bind))
    throw new Error('Use a private or loopback IPv4 address for controller and bind.');
  if (!/^[a-z\d.-]+$/i.test(host)) throw new Error('Invalid HTTPS host.');
  const server = createServer({cert, key});

  // WLED accepts state changes via GET as well as POST. Reject other browser
  // origins before mapping a valid Origin to the controller's HTTP address.
  function allowed(req, upgrade = false) {
    const h = req.headers;
    const origin = new URL('https://' + host + ':' + server.address().port);
    return h.host === origin.host && /^\/(?!\/)/.test(req.url)
      && (!h['sec-fetch-site'] || ['same-origin', 'none'].includes(h['sec-fetch-site']))
      && (!h.referer || h.referer.startsWith(origin.href))
      && (h.origin === origin.origin ||
        (!upgrade && !h.origin && ['GET', 'HEAD'].includes(req.method)));
  }

  function upstream(req, extra) {
    const headers = pick(req.headers, ['accept', 'accept-encoding', 'authorization', 'cookie',
      'content-type', 'content-length', 'sec-fetch-site', 'x-glowdeck']);
    if (req.headers.origin) headers.origin = device.origin;
    if (req.headers.referer) headers.referer = device.href;
    const out = request(device, {agent: false, method: req.method, path: req.url,
      headers: {...headers, ...extra}});
    out.setTimeout(15000, () => out.destroy());
    return out;
  }

  server.on('request', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    if (!allowed(req)) return res.writeHead(403).end();
    const asset = assets.get(req.url.split('?')[0]);
    if (asset) return res.writeHead(200, {'Content-Type': asset.type}).end(asset.body);
    if (req.headers['service-worker']) return res.writeHead(403).end();

    const out = upstream(req);
    out.on('response', reply => {
      const headers = pick(reply.headers, ['content-type', 'content-encoding', 'content-length',
        'content-disposition', 'location', 'set-cookie', 'www-authenticate']);
      if (headers.location?.startsWith(device.href)) headers.location = headers.location.slice(device.origin.length);
      res.writeHead(reply.statusCode, headers);
      reply.on('error', () => res.destroy()).pipe(res);
    });
    out.on('error', () => res.headersSent ? res.destroy() : res.writeHead(502).end('Controller unavailable'));
    res.on('close', () => out.destroy());
    req.pipe(out);
  });

  server.on('upgrade', (req, client, head) => {
    client.on('error', () => client.destroy());
    if (!allowed(req, true) || req.url !== '/ws' || req.method !== 'GET' ||
        req.headers.upgrade?.toLowerCase() !== 'websocket') return client.destroy();

    const out = upstream(req, {connection: 'Upgrade', upgrade: 'websocket',
      ...pick(req.headers, ['sec-websocket-key', 'sec-websocket-version'])});
    out.on('error', () => client.destroy());
    out.on('response', reply => { reply.destroy(); client.destroy(); });
    client.on('close', () => out.destroy());
    out.on('upgrade', (reply, ws, first) => {
      const accept = reply.headers['sec-websocket-accept'];
      if (!accept || client.destroyed) { ws.destroy(); client.destroy(); return; }
      ws.setTimeout(0);
      ws.on('error', () => ws.destroy());
      ws.on('close', () => client.destroy());
      client.on('close', () => ws.destroy());
      client.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\n' +
        'Upgrade: websocket\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
      // WLED can send its first state frame with the upgrade response.
      client.write(first);
      ws.write(head);
      client.pipe(ws).pipe(client);
    });
    out.end();
  });

  return server.listen(port, bind);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , controller, certFile, keyFile] = process.argv;
  if (!keyFile) throw new Error('Usage: node pwa/server.mjs <controller-ip> <certificate.pem> <private-key.pem>');
  const {GD_BIND: bind = '127.0.0.1', GD_HOST: host = bind, GD_PORT = '8443'} = process.env;
  const server = companion({controller, cert: readFileSync(certFile), key: readFileSync(keyFile),
    bind, host, port: Number(GD_PORT)});
  server.on('listening', () => console.log('GlowDeck at https://' + host + ':' + server.address().port + '/'));
}
