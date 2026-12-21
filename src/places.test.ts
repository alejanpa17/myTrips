import { test, expect } from "vitest";
import { split, reverse, reorder, importTrip } from "./places";
import { readFileSync } from "node:fs";
import { lookup } from "./gazetteer";
import { stopOf } from "./places";
import { gunzipSync } from "node:zlib";
const unpack = (path: string) =>
  gunzipSync(readFileSync("public/" + path)).toString();
const db = lookup({
  metadata: JSON.parse(readFileSync("public/places.json", "utf8")),
  cities: unpack("cities.tsv.gz"),
  airports: JSON.parse(unpack("airports.json.gz")),
});
test.each(["Hallstatt", "Hallstatt, Austria", "Hallstatt Austria", "Hallsatt"])(
  "%s resolves to the Austrian lakeside town",
  (query) => {
    const p = db.find(query)[0];
    expect(p).toMatchObject({
      name: "Hallstatt",
      cc: "AT",
      region: "Upper Austria",
      kind: "City",
      population: 755,
    });
    expect(p.lat).toBeCloseTo(47.56, 2);
    expect(p.lon).toBeCloseTo(13.65, 2);
  },
);
test("countries resolve to the capital and keep ISO codes", () => {
  for (const term of ["Liechtenstein", "Lichtenstein"]) {
    const first = db.find(term)[0];
    expect(first).toMatchObject({
      cc: "LI",
      kind: "Country",
      capital: "Vaduz",
    });
    expect(stopOf(first)).toMatchObject({
      cc: "LI",
      name: "Vaduz",
      lat: 47.14151,
      lon: 9.52154,
    });
  }
  expect(db.find("Vaduz")[0].kind).toBe("City");
  for (const q of [
    "DE",
    "DEU",
    "Germany",
    "Deutschland",
    "Alemania",
    "Allemagne",
    "Germania",
    "Duitsland",
    "Alemanha",
    "Alemanya",
  ]) {
    expect(db.find(q)[0], q).toMatchObject({
      kind: "Country",
      cc: "DE",
      capital: "Berlin",
    });
  }
  for (const q of [
    "Austria",
    "Monaco",
    "San Marino",
    "Vatican",
    "Andorra",
    "Malta",
    "Singapore",
    "Czech Republic",
    "Czechia",
    "Ivory Coast",
    "Côte d’Ivoire",
    "Holland",
    "Netherlands",
    "Turkey",
    "Türkiye",
    "UK",
  ]) {
    expect(db.find(q)[0], q).toMatchObject({
      kind: "Country",
      capital: expect.any(String),
    });
  }
  expect(
    db.find("USA").some((p) => p.kind === "Country" && p.cc === "US"),
  ).toBe(true);
});
test("regions, airport descriptions and exact helipad codes", () => {
  for (const [name, code] of [
    ["Salzburg", "SZG"],
    ["Innsbruck", "INN"],
  ]) {
    const result = db.find(name, { lat: 41.9, lon: 12.5 });
    expect(result[0].kind).toBe("City");
    expect(
      result.some((p) => p.code === code && p.description?.includes("Airport")),
    ).toBeTruthy();
    expect(result.some((p) => p.description?.includes("Heli"))).toBeFalsy();
  }
  expect(db.find("HHN")[0]).toMatchObject({
    kind: "Airport",
    region: "Rhineland-Palatinate",
  });
  expect(db.villagePrefix("Alemania", db.find("Alemania"))).toBeUndefined();
  expect(db.find("LOSL")[0].description).toContain("Helistop");
  expect(db.find("Paris TX")[0]).toMatchObject({
    cc: "US",
    region: "Texas",
    name: "Paris",
  });
  expect(db.find("Santa Cruz, Spain").every((p) => p.cc === "ES")).toBe(true);
  expect(db.find("Santa Cruz España")[0].cc).toBe("ES");
  expect(
    new Set(db.find("Santa Cruz").map((p) => p.region)).size,
  ).toBeGreaterThan(1);
  const ga = db.find("Georgia");
  expect(ga[0]).toMatchObject({ cc: "GE", capital: "Tbilisi" });
  expect(ga.some((p) => p.cc === "US" && p.region === "Georgia")).toBeTruthy();
  expect(db.find("xxyyzzuuqq")).toHaveLength(0);
});
test("small towns and place names ending in country names stay searchable", () => {
  for (const [cc, names] of Object.entries({
    CH: ["Zermatt"],
    NO: ["Reine"],
    TT: ["Port of Spain"],
    IT: [
      "Corniglia",
      "Manarola",
      "Vernazza",
      "Riomaggiore",
      "Monterosso al Mare",
    ],
  }))
    for (const name of names)
      expect(db.find(name)[0], name).toMatchObject({ name, cc, kind: "City" });
});

test("distance breaks equal population ties within a ranking tier", () => {
  const mini = lookup({
    metadata: { countries: [], regions: [["US.TX", "Texas"]] },
    cities: [
      ["0", "3000000", "-9500000", 50, "Lake", ""],
      ["0", "3200000", "-9600000", 60, "Lake", ""],
      ["0", "3100000", "-9600000", 50, "Lake", ""],
      ["0", "3100000", "-9600000", 600, "Lakeside", ""],
    ]
      .map((row) => row.join("\t"))
      .join("\n"),
    airports: [],
  });
  const result = mini.find("Lake", { lat: 31, lon: -96 });
  expect(result.map((p) => p.population)).toEqual([60, 50, 50, 600]);
  expect(result[1].lat).toBe(31);
});

test("bulk keeps stored fields and coordinates", () => {
  const stops = split("MAD > Hallstatt > Liechtenstein > MUC").map((q) =>
    stopOf(db.find(q)[0]),
  );
  expect(stops.map((p) => p.name)).toEqual([
    "Madrid",
    "Hallstatt",
    "Vaduz",
    "Munich",
  ]);
  expect(stops.map((p) => p.cc)).toEqual(["ES", "AT", "LI", "DE"]);
  expect(db.find("47.5, 13.6")[0]).toMatchObject({ lat: 47.5, lon: 13.6 });
  for (const q of ["Muenchen", "München", "Munich", "Múnich"])
    expect(db.find(q)[0].name).toBe("Munich");
});
test("airport, local names and bulk round trip", () => {
  const route = split("MAD > EVE > MAD > MUC > INN > MUC > PRG > MUC");
  expect(route.map((x) => db.find(x)[0].code)).toEqual(route);
  expect(db.find("EDDM")[0].code).toBe("MUC");
  expect(db.find("München")[0]).toEqual(db.find("Múnich")[0]);
  expect(db.find("Munich")[0]).toEqual(db.find("Múnich")[0]);
  expect(db.find("91, 23")).toEqual([]);
});
test("reversing a track reverses intermediate points, reorder detaches it", () => {
  const s = importTrip(
    '{"type":"LineString","coordinates":[[1,2],[3,4],[5,6],[7,8]]}',
    "Alps",
  );
  expect(reverse(s)[1].track?.[0].lon).toBe(5);
  expect(reorder(s, 0, 1)[0].track).toBeUndefined();
});
