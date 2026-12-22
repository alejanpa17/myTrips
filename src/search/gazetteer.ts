import type { Point } from "@/story/timeline";
import { fold, valid, type Place } from "./places";

export type Metadata = {
  countries: [string, string, string, string, number, number, number][];
  regions: [string, string][];
};
export type Airport = [
  string,
  string,
  number,
  number,
  string,
  string,
  string,
  string,
  number,
  number,
];
export type Sources = {
  metadata: Metadata;
  cities: string;
  airports: Airport[];
};

const variants: Record<string, string[]> = {
  CZ: ["Czechia", "Czech Republic"],
  TR: ["Turkey", "Türkiye"],
  CI: ["Ivory Coast", "Côte d’Ivoire", "Cote d'Ivoire"],
  NL: ["Netherlands", "Holland"],
  US: ["United States", "United States of America", "USA", "U.S.A."],
  GB: ["United Kingdom", "UK", "Great Britain", "Britain"],
  LI: ["Lichtenstein"],
  VA: ["Vatican", "Vatican City", "Holy See"],
};
const languages = ["en", "es", "de", "fr", "it", "pt", "nl", "ca"].map(
  (lang) => new Intl.DisplayNames([lang], { type: "region" }),
);

function post<T>(index: Map<string, T[]>, key: string, item: T) {
  if (!key) return;
  const list = index.get(key);
  if (list) list.push(item);
  else index.set(key, [item]);
}

// Banded Levenshtein. Reuse two rows for all candidates of a query.
function edits(q: string, limit: number) {
  let a = new Uint16Array(q.length + 1),
    b = new Uint16Array(q.length + 1);
  return (s: string) => {
    if (Math.abs(s.length - q.length) > limit) return limit + 1;
    for (let j = 0; j <= q.length; j++) a[j] = j;
    for (let i = 1; i <= s.length; i++) {
      const start = Math.max(1, i - limit),
        end = Math.min(q.length, i + limit);
      b[0] = i;
      if (start > 1) b[start - 1] = limit + 1;
      let min = limit + 1;
      for (let j = start; j <= end; j++) {
        const cost = s[i - 1] === q[j - 1] ? 0 : 1;
        b[j] = Math.min(a[j] + 1, b[j - 1] + 1, a[j - 1] + cost);
        min = Math.min(min, b[j]);
      }
      if (min > limit) return limit + 1;
      if (end < q.length) b[end + 1] = limit + 1;
      const tmp = a;
      a = b;
      b = tmp;
    }
    return a[q.length];
  };
}
function distance(p: Point, from: Point) {
  const rad = Math.PI / 180;
  return (
    Math.sin(((p.lat - from.lat) * rad) / 2) ** 2 +
    Math.cos(p.lat * rad) *
      Math.cos(from.lat * rad) *
      Math.sin(((p.lon - from.lon) * rad) / 2) ** 2
  );
}

export function shardId(q: string) {
  let id = 0;
  for (const ch of Array.from(q).slice(0, 3))
    id = (id * 31 + ch.codePointAt(0)!) & 255;
  return id;
}

export function lookup({ metadata, cities, airports }: Sources) {
  const regions = new Map(metadata.regions);
  const filters = new Map<string, string[]>(),
    countries = new Map<string, Place[]>(),
    codes = new Map<string, Place[]>();
  const primary = new Map<string, number[]>(),
    secondary = new Map<string, number[]>(),
    pairs = new Map<string, number[]>();
  const places: Place[] = [],
    keys: string[] = [],
    alternatives: string[] = [];
  const countryNames: { key: string; place: Place }[] = [];
  const largestInState = new Map<string, Place>();
  const exactNames = new Map<string, Place[]>();
  const airportNames = new Map<string, { key: string; place: Place }[]>();
  for (const [key, name] of regions) {
    const [cc, code] = key.split(".");
    if (name) post(filters, fold(name), key);
    if (code && /^[A-Z]{2,3}$/.test(code))
      post(filters, code.toLowerCase(), key);
    if (cc === "US") post(filters, "us-" + code.toLowerCase(), key);
  }
  for (const [
    cc,
    iso,
    name,
    capital,
    population,
    lat,
    lon,
  ] of metadata.countries) {
    const place: Place = {
      name: cc === "VA" ? "Vatican City" : name,
      kind: "Country",
      cc,
      capital,
      lat,
      lon,
      population,
      mode: "plane",
    };
    const names = new Set(
      [
        name,
        cc,
        iso,
        ...languages.map((lang) => lang.of(cc) ?? name),
        ...(variants[cc] ?? []),
      ].map(fold),
    );
    for (const key of names) {
      post(countries, key, place);
      post(filters, key, cc);
      countryNames.push({ key, place });
    }
  }
  function index(p: Place, alias: string) {
    const key = fold(p.name);
    const id = places.length;
    places.push(p);
    keys.push(key);
    const terms = alias + "|" + key.replace(/[- ]+/g, "|");
    alternatives.push("|" + terms);
    if (key.length <= 2) post(exactNames, key, p);
    if (p.description) {
      const airport = { key: fold(p.description), place: p };
      post(exactNames, airport.key, p);
      post(airportNames, airport.key.slice(0, 1), airport);
      post(airportNames, airport.key.slice(0, 2), airport);
    }
    if (p.cc === "DE" && p.name === "Munich" && p.kind === "City") {
      post(exactNames, "munchen", p);
      post(exactNames, "muenchen", p);
    }
    for (const term of terms.split("|"))
      if (term.length > 1) post(secondary, term.slice(0, 2), id);
    for (let i = 1; i < key.length; i++)
      post(pairs, key.slice(i - 1, i + 1), id);
  }
  for (const line of cities.split("\n")) {
    const [r, lat, lon, pop, name, alias] = line.split("\t");
    const [area, region] = metadata.regions[+r];
    const p: Place = {
      kind: "City",
      name,
      region,
      area,
      cc: area.slice(0, 2),
      lat: +lat / 1e5,
      lon: +lon / 1e5,
      population: +pop,
      mode: "plane",
    };
    index(p, alias);
    if (
      p.cc === "US" &&
      (!largestInState.has(area) ||
        largestInState.get(area)!.population! < +pop)
    )
      largestInState.set(area, p);
  }
  for (const [
    name,
    cc,
    lat,
    lon,
    iata,
    icao,
    description,
    admin,
    population,
    hidden,
  ] of airports) {
    const area = cc + "." + admin;
    const p: Place = {
      name,
      cc,
      lat,
      lon,
      code: iata || icao,
      iata,
      icao,
      description,
      area,
      region: regions.get(area),
      kind: "Airport",
      population,
      mode: "plane",
    };
    for (const code of [iata, icao]) if (code) post(codes, fold(code), p);
    if (!hidden)
      index(
        p,
        [iata, icao, description, ...description.split(/[- ]+/)]
          .map(fold)
          .join("|"),
      );
  }

  // Build population-ordered buckets once, so common prefixes need only
  // the top eight plus ties. Area-qualified searches can still scan deeper.
  const bySize = places
    .map((_, i) => i)
    .sort((a, b) => places[b].population! - places[a].population!);
  const labels: Pick<Place, "name" | "cc" | "lat" | "lon">[] = [];
  for (const id of bySize) {
    const key = keys[id];
    post(primary, key.slice(0, 1), id);
    if (key.length > 1) post(primary, key.slice(0, 2), id);
    if (places[id].kind === "City" && labels.length < 9000) {
      const { name, cc, lat, lon } = places[id];
      labels.push({ name, cc, lat, lon });
    }
  }

  function parse(value: string) {
    const full = fold(value);
    if (countries.has(full)) return { q: full };
    const comma = full.lastIndexOf(",");
    if (comma >= 0)
      return {
        q: full.slice(0, comma).trim(),
        areas: filters.get(full.slice(comma + 1).trim()) ?? [],
      };
    // A suffix can be part of a name, as in Port of Spain.
    if (
      full.includes(" ") &&
      primary.get(full.slice(0, 2))?.some((id) => keys[id] === full)
    )
      return { q: full };
    for (let i = full.indexOf(" "); i >= 0; i = full.indexOf(" ", i + 1)) {
      const areas = filters.get(full.slice(i + 1));
      if (areas) return { q: full.slice(0, i), areas };
    }
    return { q: full };
  }

  function find(value: string, previous?: Point, extra = ""): Place[] {
    const coords = value
      .trim()
      .match(/^([+-]?\d+(?:\.\d+)?)\s*[, ]\s*([+-]?\d+(?:\.\d+)?)$/);
    if (coords) {
      const p: Place = {
        lat: +coords[1],
        lon: +coords[2],
        name: value.trim(),
        cc: "",
        mode: "plane",
        kind: "Coordinates",
      };
      return valid(p) ? [p] : [];
    }
    const { q, areas } = parse(value);
    if (!q || areas?.length === 0) return [];
    const prefix = q.slice(0, 2);
    const ranked = new Map<Place, number>();
    function add(place: Place, rank: number) {
      if (areas && !areas.some((a) => a === place.cc || a === place.area))
        return;
      if ((ranked.get(place) ?? Infinity) > rank) ranked.set(place, rank);
    }
    for (const p of codes.get(q) ?? []) add(p, 0);
    for (const p of countries.get(q) ?? []) add(p, 1);
    for (const { key, place } of countryNames)
      if (key.startsWith(q)) add(place, 3);
    for (const place of exactNames.get(q) ?? []) add(place, 2);
    for (const { key, place } of airportNames.get(prefix) ?? [])
      if (key.startsWith(q)) add(place, 3);
    let count = 0,
      threshold = -1;
    for (const id of primary.get(prefix) ?? []) {
      const key = keys[id],
        p = places[id];
      if (q.length <= 2 && p.population! < threshold) break;
      if (!key.startsWith(q)) continue;
      // The airport's primary key is its municipality. Its full name is indexed separately.
      add(p, key === q && p.kind === "City" ? 2 : 3);
      if (!areas && ++count === 8) threshold = p.population!;
    }
    if (q.length >= 2 && ranked.size < 8) {
      const token = "|" + q;
      for (const id of secondary.get(prefix) ?? []) {
        if (alternatives[id].includes(token)) add(places[id], 4);
      }
    }
    // A US state and a country can have the same name (Georgia).
    for (const area of filters.get(q) ?? []) {
      const p = largestInState.get(area);
      if (p && fold(p.region ?? "") === q) add(p, 2);
    }
    if (extra) {
      // Secondary files are ordered by folded settlement name.
      let from = 0;
      while (from < extra.length) {
        const i = extra.indexOf("\n" + q, from);
        if (i < 0) break;
        const end = extra.indexOf("\n", i + 1);
        const [key, area, lat, lon, pop, name] = extra
          .slice(i + 1, end)
          .split("\t");
        add(
          {
            kind: "City",
            name,
            region: regions.get(area),
            area,
            cc: area.slice(0, 2),
            lat: +lat,
            lon: +lon,
            population: +pop,
            mode: "plane",
          },
          key === q ? 2 : 3,
        );
        from = end;
      }
    }
    if (
      q.length >= 4 &&
      q.length <= 96 &&
      ranked.size < 5 &&
      ![...ranked.values()].some((rank) => rank <= 2)
    ) {
      const limit = q.length <= 6 ? 1 : 2;
      const edit = edits(q, limit);
      for (const { key, place } of countryNames) {
        const d = edit(key);
        if (d <= limit) add(place, 5 + d);
      }
      // One of k+1 disjoint pairs must survive k insertions, deletions or substitutions.
      const checked = new Set<number>();
      for (let j = 0; j <= limit; j++) {
        const start = Math.floor((j * (q.length - 2)) / limit);
        const pair = q.slice(start, start + 2);
        for (const id of pairs.get(pair) ?? []) {
          const key = keys[id];
          if (Math.abs(key.length - q.length) > limit || checked.has(id))
            continue;
          const pos = key.indexOf(pair, Math.max(0, start - limit));
          if (pos < 0 || pos > start + limit) continue;
          checked.add(id);
          const d = edit(key);
          if (d <= limit) add(places[id], 5 + d);
        }
      }
    }
    const ordered = [...ranked.keys()].sort(
      (a, b) =>
        ranked.get(a)! - ranked.get(b)! ||
        (b.population ?? 0) - (a.population ?? 0) ||
        (previous ? distance(a, previous) - distance(b, previous) : 0),
    );
    return ordered.slice(0, 8);
  }
  function villagePrefix(value: string, items: Place[]) {
    const { q, areas } = parse(value);
    if (
      q.length < 3 ||
      areas?.length === 0 ||
      countries.has(q) ||
      exactNames.has(q)
    )
      return;
    if (
      items.some(
        (p) =>
          p.kind === "Coordinates" ||
          p.code?.toLowerCase() === q ||
          p.icao?.toLowerCase() === q ||
          (p.kind === "City" && fold(p.name) === q),
      )
    )
      return;
    return q;
  }
  return { find, cities: labels, villagePrefix };
}
