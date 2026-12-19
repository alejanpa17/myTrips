import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name !== "sw.js")
  .map((e) =>
    (e.parentPath + "/" + e.name)
      .replaceAll("\\", "/")
      .replace(/^dist\//, "./"),
  );
const hash = createHash("sha256");
for (const file of files) hash.update(readFileSync("dist/" + file));
hash.update(readFileSync(new URL("./pwa.mjs", import.meta.url)));
const key = "travel-wrapped-" + hash.digest("hex").slice(0, 16);
writeFileSync(
  "dist/sw.js",
  `
const prefix='travel-wrapped-'+self.registration.scope+'-'
const key=prefix+'${key}',files=${JSON.stringify(files)}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const store=await caches.open(key)
 for(let i=0;i<files.length;i+=18)await store.addAll(files.slice(i,i+18).map(file=>new Request(file,{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const old of await caches.keys())if(old.startsWith(prefix)&&old!==key)await caches.delete(old)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return
 event.respondWith((async()=>{
 const store=await caches.open(key)
 const hit=await store.match(event.request.mode==='navigate'&&new URL(event.request.url).pathname.endsWith('/')?'./index.html':event.request,{ignoreVary:true})
 return hit||fetch(event.request)
 })())
})
`,
);
