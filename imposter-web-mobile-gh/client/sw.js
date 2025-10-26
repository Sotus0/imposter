
self.addEventListener('install', (e)=>{
  e.waitUntil(
    caches.open('imposter-web-v1').then(cache=>cache.addAll([
      './','./index.html','./style.css','./client.js','./manifest.json',
      'https://cdn.socket.io/4.7.5/socket.io.min.js'
    ]))
  );
});
self.addEventListener('fetch', (e)=>{
  e.respondWith(
    caches.match(e.request).then(resp=>resp || fetch(e.request))
  );
});
