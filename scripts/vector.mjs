import fs from "node:fs";
import geojsonvt from "geojson-vt";
import vtpbf from "vt-pbf";
import { gzipSync } from "node:zlib";
const layers = {};
for (const key of ["countries", "admin", "rivers", "lakes"]) {
  const data = JSON.parse(fs.readFileSync(".cache/" + key + ".json"));
  // Use map units to separate overseas territories. Keep one feature per ISO code.
  if (key === "countries") {
    const units = JSON.parse(fs.readFileSync(".cache/units.json")).features;
    const groups = new Map();
    for (const f of units) {
      const p = f.properties;
      const code = { SOL: "SO", CYN: "CY" }[p.GU_A3] ?? p.ISO_A2_EH;
      if (!groups.has(code)) {
        const original = data.features.find(
          (c) => c.properties.ISO_A2_EH === code,
        );
        groups.set(code, {
          type: "Feature",
          properties: { ...(original ?? f).properties, ISO_A2_EH: code },
          geometry: { type: "MultiPolygon", coordinates: [] },
        });
      }
      const g = f.geometry;
      groups
        .get(code)
        .geometry.coordinates.push(
          ...(g.type === "Polygon" ? [g.coordinates] : g.coordinates),
        );
    }
    data.features = [...groups.values()];
  }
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
