// Service worker de MAQSISTEM: lo que Chrome pide para ofrecer "Instalar app" en tablets, celulares y PC.
// No guarda nada en caché (todo va directo al servidor, así siempre se ve la versión más nueva).
// Solo si no hay internet al abrir una pantalla, muestra un aviso en lugar de la página de error del navegador.

const SIN_INTERNET = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>MAQSISTEM · Sin conexión</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#fff;color:#111;text-align:center;padding:24px}
.c{border:2px solid #111;box-shadow:6px 6px 0 #111;padding:28px 26px;max-width:360px}h1{font-size:20px;margin:0 0 8px}p{color:#555;margin:0 0 18px}
button{background:#111;color:#fff;border:0;padding:12px 22px;font-weight:700;font-size:15px;cursor:pointer}</style></head>
<body><div class="c"><h1>Sin conexión a internet</h1><p>MAQSISTEM necesita internet. Revisa tu conexión e intenta de nuevo.</p>
<button onclick="location.reload()">Reintentar</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return; // imágenes, datos, etc.: el navegador normal
  e.respondWith(
    fetch(e.request).catch(() => new Response(SIN_INTERNET, { headers: { "Content-Type": "text/html; charset=utf-8" } }))
  );
});
