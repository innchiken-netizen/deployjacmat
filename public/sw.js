// Offline fallback only. Do not cache commercial, account or payment requests.
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 const r=event.request;if(r.method!=="GET"||r.mode!=="navigate")return;
 const u=new URL(r.url);if(u.origin!==self.location.origin)return;
 event.respondWith(fetch(r).catch(()=>new Response('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Jacmat — Hors connexion</title><body style="font:16px system-ui;background:#f7f7f5;color:#101010;padding:40px 24px"><h1>JACMAT STORE</h1><p>Vous êtes hors connexion. Reconnectez-vous pour retrouver le catalogue et les prix actuels.</p><a href="/" style="color:#111">Réessayer</a></body></html>',{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})));
});