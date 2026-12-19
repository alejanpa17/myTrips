import fs from "node:fs";
import geojsonvt from "geojson-vt";
import vtpbf from "vt-pbf";
import { gzipSync } from "node:zlib";
const layers = {};
for (const key of ["countries", "admin", "rivers", "lakes"]) {
  const data = JSON.parse(fs.readFileSync(".cache/" + key + ".json"));
  for (const f of data.features) {
    const p = f.properties;
    f.properties =
      key === "countries"
        ? {
            id: p.ISO_A2_EH,
            name: p.NAME,
            lat: p.LABEL_Y,
            lon: p.LABEL_X,
            rank: p.LABELRANK,
          }
        : {};
  }
  layers[key] = new geojsonvt(data, {
    maxZoom: 0,
    extent: 262144,
    tolerance: 1,
    buffer: 0,
  }).getTile(0, 0, 0);
}
fs.writeFileSync(
  ".cache/world.pbf",
  gzipSync(vtpbf.fromGeojsonVt(layers, { version: 2, extent: 262144 })),
);
