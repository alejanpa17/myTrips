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
const key=prefix+'${key}',files=${JSON.stringify(files.filter((f) => !f.startsWith("./villages/")))}
// The first page may start indexing as soon as these three responses are
// cached, while installation of map tiles, textures and flags continues.
const directory=['./places.json','./cities.tsv.gz','./airports.json.gz']
const assets=files.filter(f=>!directory.includes(f))
let directoryReady
self.addEventListener('message',event=>{
 if(event.data==='directory'&&event.ports[0]){
  event.waitUntil(Promise.resolve(directoryReady).then(()=>event.ports[0].postMessage(key)))
 }
})
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const store=caches.open(key)
 const add=async batch=>(await store).addAll(batch.map(file=>new Request(file,{cache:'reload'})))
 directoryReady=add(directory)
 await directoryReady
 for(let i=0;i<assets.length;i+=18)await add(assets.slice(i,i+18))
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
 if(hit)return hit
 const response=await fetch(event.request)
 if(response.ok&&event.request.url.startsWith(self.registration.scope+"villages/")){
  await store.put(event.request,response.clone()).catch(()=>{})
 }
 return response
 })())
})
`,
);
