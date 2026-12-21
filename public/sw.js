// Service worker de MAQSISTEM: lo que Chrome pide para ofrecer "Instalar app" en tablets, celulares y PC,
// y lo que deja ABRIR la app sin internet (sobre todo "Soy operador" en obras sin señal):
// - Pantallas: primero el servidor (así siempre se ve la versión más nueva); si no hay internet,
//   la última copia guardada de la app. Si nunca se abrió con internet, un aviso de "Sin conexión".
// - Archivos de la app (/assets/…, cambian de nombre en cada versión): se guardan la primera vez que se usan.
// Los datos (Supabase, /api/…) nunca se guardan aquí: la app "Soy operador" guarda lo pendiente por su cuenta.

const CACHE = "maqsistem-app-v2";
const PAGINA = "/index.html";

const SIN_INTERNET = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>MAQSISTEM · Sin conexión</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#fff;color:#111;text-align:center;padding:24px}
.c{border:2px solid #111;box-shadow:6px 6px 0 #111;padding:28px 26px;max-width:360px}h1{font-size:20px;margin:0 0 8px}p{color:#555;margin:0 0 18px}
button{background:#111;color:#fff;border:0;padding:12px 22px;font-weight:700;font-size:15px;cursor:pointer}</style></head>
<body><div class="c"><h1>Sin conexión a internet</h1><p>MAQSISTEM necesita internet. Revisa tu conexión e intenta de nuevo.</p>
<button onclick="location.reload()">Reintentar</button></div></body></html>`;

self.addEventListener("install", (e) => {
  self.skipWaiting();
  // deja lista la app desde que se instala (si falla, se guarda en la siguiente visita)
  e.waitUntil(caches.open(CACHE).then((c) => c.add(PAGINA)).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("maqsistem-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok && (r.headers.get("content-type") || "").includes("text/html")) {
            const copia = r.clone();
            caches.open(CACHE).then((c) => c.put(PAGINA, copia)).catch(() => {});
          }
          return r;
        })
        .catch(async () => (await caches.match(PAGINA)) || new Response(SIN_INTERNET, { headers: { "Content-Type": "text/html; charset=utf-8" } }))
    );
    return;
  }

  // archivos de la app y el manifiesto/íconos: de la copia si ya están, si no del servidor (y se guardan)
  if (url.pathname.startsWith("/assets/") || /\.(png|svg|ico|webmanifest)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((guardado) => guardado || fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(req, copia)).catch(() => {}); }
        return r;
      }))
    );
  }
});
