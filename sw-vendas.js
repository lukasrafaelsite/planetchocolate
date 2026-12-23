/* Aplicativo de vendas (celular do dono): recebe o aviso de pedido concluído e mostra no celular,
   mesmo com o aplicativo fechado. Também guarda as telas do aplicativo para abrir sem internet. */
const CACHE = "pc-vendas-1";
const TELAS = ["/painel-vendas", "/painel-vendas.css", "/painel-vendas.js", "/base.js", "/banco.js", "/img/app-192.png", "/img/app-badge.png", "/img/logo-nome.png"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(TELAS)).catch(() => {}));
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
// sempre da internet primeiro (os números e o código novo); sem internet, a última cópia guardada
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || !TELAS.includes(u.pathname)) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(u.pathname, c)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(u.pathname).then(m => m || Response.error())));
});

// aviso de pedido concluído: { titulo, corpo, tag, url } (api/_aviso.js)
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { corpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.titulo || "Planet Chocolate", {
      body: d.corpo || "", icon: "/img/app-192.png", badge: "/img/app-badge.png",
      tag: d.tag || undefined, renotify: !!d.tag, vibrate: [180, 80, 180], timestamp: Date.now(),
      data: { url: d.url || "/painel-vendas" },
    }),
    // aplicativo aberto: atualiza os números na hora
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => l.forEach(c => c.postMessage({ tipo: "aviso", dados: d }))),
  ]));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/painel-vendas", location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => {
    const c = l.find(x => x.url.startsWith(location.origin + "/painel-vendas"));
    return c ? c.focus() : self.clients.openWindow(url);
  }));
});
