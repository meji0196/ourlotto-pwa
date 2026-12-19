/* 奧爾樂透選號 PWA V1.0: static application shell only. No API draw results are cached here. */
'use strict';
const VERSION='pwa-1.0.0-v14-dc';
const CACHE='aoer-pwa-shell-'+VERSION;
const PRECACHE=[
  './', './index.html', './pwa.js', './pwa.css', './manifest.webmanifest',
  './icons/icon-192.png','./icons/icon-512.png',
  './icons/icon-maskable-512.png','./icons/apple-touch-icon.png'
];
const SHELL_PATHS=new Set(PRECACHE.map(p=>new URL(p,self.registration.scope).pathname));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PRECACHE)));
  // Do not skipWaiting automatically: users choose when to reload to the next version.
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(n=>n.startsWith('aoer-pwa-shell-')&&n!==CACHE).map(n=>caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{
  if(event.data&&event.data.type==='AOER_ACTIVATE_UPDATE')self.skipWaiting();
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(!SHELL_PATHS.has(url.pathname))return;
  if(req.mode==='navigate' || req.destination==='document'){
    event.respondWith((async()=>{
      const cached=await caches.match(new URL('./index.html',self.registration.scope));
      if(cached)return cached;
      try{return await fetch(req)}catch{return Response.error()}
    })());
    return;
  }
  event.respondWith(caches.match(req).then(hit=>hit||fetch(req)));
});
