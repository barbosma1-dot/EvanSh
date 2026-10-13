// EvanSh — service worker (PWA). v2: rede primeiro, para o app nunca ficar preso numa versão antiga.
// Antes (v1): index.html ficava em cache para sempre e todo deploy novo ficava invisível no celular.
// Agora: a página e os arquivos do app vêm SEMPRE da rede quando há conexão; o cache só serve de reserva sem internet.
// Nunca interceptamos: pedidos que não são GET, outros domínios (Supabase, mapas) e /api/ (Functions).
const CACHE_NAME = 'evangelize-cache-v4-kit';

// Notificações push (tratadores 'push' e 'notificationclick').
importScripts('/push-sw.js');

self.addEventListener('install', () => {
  self.skipWaiting(); // a versão nova assume sem esperar fechar todas as abas
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    // página: rede primeiro; guarda uma cópia só para abrir sem internet
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // arquivos do app (JS, CSS, imagens): rede primeiro; sem internet, usa a cópia guardada
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
