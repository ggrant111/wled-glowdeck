# Install GlowDeck as a web app

Install the matching [GlowDeck interface](../README.md) at `/gd` first. For a quick iPhone shortcut, visit the controller directly in Safari and choose **Share → Add to Home Screen**. Local HTTP on a controller cannot register a service worker.

For full PWA support, run this optional HTTPS companion on a trusted computer on the same Wi-Fi. It serves the app manifest, icons and offline page, and streams the controller's current interface, API and WebSocket through a single origin. It needs Node.js 20 or later and no npm packages.

## Setup

1. Give the computer and controller stable private IPv4 addresses. Choose a hostname that resolves to the computer on your phone, or use the computer's IP.
2. Supply a PEM certificate chain and matching private key for that hostname or IP. Use a certificate your devices already trust, or ask your network administrator for a local certificate. The certificate must cover the exact address you open. Keep the key private, outside this folder. A certificate warning prevents reliable installation.
3. From the repository root, substitute your addresses and certificate paths in the example below. Here `192.168.1.10` is the computer, `lights.home.arpa` is its local DNS name, and `192.168.1.50` is the controller.

   ```sh
   GD_BIND=192.168.1.10 GD_HOST=lights.home.arpa \
     node pwa/server.mjs 192.168.1.50 /path/to/fullchain.pem /path/to/key.pem
   ```

   Without `GD_BIND`, only the computer itself can connect via `127.0.0.1`. Omit `GD_HOST` when the certificate covers the bind IP. To change the HTTPS port, set `GD_PORT` (default `8443`).
4. Open **https://lights.home.arpa:8443/** using the name and port you configured. In iPhone Safari, tap **Share → Add to Home Screen**, turn on **Open as Web App** if offered, then tap **Add**. In Chrome, choose **Install GlowDeck** or **Add to Home screen → Install**. Launch from the new icon.

## What to expect

- Keep the computer, companion process and controller running. After the first successful load, opening the app while disconnected shows a retry screen. The worker never caches or queues lighting commands, controller data or old interfaces. When a new `.gdu` is installed, reload the app to see it.
- Only expose this service on a trusted private network. Restrict the port to trusted devices with your firewall. Never port-forward it or expose it publicly. HTTPS protects the phone-to-computer hop. The computer still connects to the controller over HTTP. The companion adds no login and exposes the controller's settings and update pages to anyone with network access to it.
- The companion connects only to the configured controller. Browsers can block requests from HTTPS to other HTTP devices. Use the controller's own HTTP address for receiver discovery and direct control of other WLED nodes. Existing game monitoring and configured receivers continue to run on the controller.
- Browser preferences, favorites and layouts live under the address where you saved them. Moving from HTTP to HTTPS creates a separate browser storage area. Save a copy of any custom layouts first.

## Verify locally

With OpenSSL and Playwright Chromium installed, run `node --test pwa/test.cjs`. Set `CHROMIUM` to the browser executable path if using a system installation. The test uses a temporary Chromium profile, a test certificate and a simulated controller on loopback. It checks the manifest, browser installability, icons, HTTP and WebSocket forwarding, cross-origin rejection, offline behavior and recovery.
