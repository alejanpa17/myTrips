import { test, expect } from "vitest";
import { lookup, split, reverse, reorder, importTrip } from "./places";
import { readFileSync } from "node:fs";
const db = lookup(JSON.parse(readFileSync("public/places.json", "utf8")));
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
