import { useState, useRef, useEffect } from "react";
import { get, set } from "idb-keyval";
import { Search, Plus, Crosshair, Globe2 } from "lucide-react";
import { country, stopOf, valid, type Place } from "@/search/places";
import type { Stop } from "@/story/timeline";
import type { DB } from "@/search/directory";
import type { Sources } from "@/state/config";

export function Flag({ cc }: { cc: string }) {
  const [failed, set] = useState(false);
  return cc && !failed ? (
    <img
      className="flag"
      alt={cc}
      onError={() => set(true)}
      src={"./flags/" + cc.toLowerCase() + ".svg"}
    />
  ) : (
    <Globe2 />
  );
}

function detail(p: Place) {
  if (p.kind === "Country")
    return p.capital ? "Goes to " + p.capital : "Territory · map location";
  if (p.kind === "Coordinates" || p.kind === "Online")
    return p.description ?? p.lat.toFixed(4) + ", " + p.lon.toFixed(4);
  return [
    ...new Set(
      [p.kind === "Airport" ? p.name : "", p.region, country(p.cc)].filter(
        Boolean,
      ),
    ),
  ].join(", ");
}
const title = (p: Place) => (p.kind === "Airport" ? p.description : p.name);
const codes = (p: Place) => [p.iata, p.icao].filter(Boolean).join(" / ");
export function optionName(p: Place) {
  return [title(p), codes(p), p.kind, detail(p)].filter(Boolean).join(" · ");
}

async function remote(settings: Sources, query: string) {
  const key = ["geocoder", settings.search, query.trim()];
  const cached = await get<Place[]>(key).catch(() => undefined);
  if (cached) return cached;
  if (!navigator.onLine || !settings.search.includes("{q}")) throw Error();
  const url = new URL(
    settings.search
      .replace("{q}", encodeURIComponent(query))
      .replace("{key}", encodeURIComponent(settings.key)),
  );
  if (!["https:", "http:"].includes(url.protocol)) throw Error();
  const response = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    referrerPolicy: "no-referrer",
    credentials: "omit",
  });
  if (!response.ok) throw Error();
  const data = await response.json();
  type Feature = {
    geometry: { coordinates: [number, number] };
    properties: {
      name: string;
      city?: string;
      state?: string;
      country?: string;
      countrycode?: string;
    };
  };
  type Row = { display_name: string; lon: string; lat: string; cc?: string };
  const rows: Row[] = Array.isArray(data)
    ? data
    : data.features.map(({ geometry, properties: p }: Feature) => ({
        display_name: [
          ...new Set([p.name, p.city, p.state, p.country].filter(Boolean)),
        ].join(", "),
        lat: geometry.coordinates[1],
        lon: geometry.coordinates[0],
        cc: p.countrycode,
      }));
  const result = rows
    .map((r): Place => ({
      kind: "Online",
      name: r.display_name.split(",")[0],
      description: r.display_name,
      lat: +r.lat,
      lon: +r.lon,
      cc: r.cc?.toUpperCase() ?? "",
      mode: "plane",
    }))
    .filter((p) => p.name && valid(p))
    .slice(0, 8);
  if (!result.length) throw Error();
  await set(key, result).catch(() => {});
  return result;
}

export function DestinationSearch({
  db,
  previous,
  settings,
  add,
  pick,
}: {
  db?: DB;
  previous?: Stop;
  settings: Sources;
  add: (p: Stop) => void;
  pick: () => void;
}) {
  const [q, setQ] = useState(""),
    [matches, show] = useState<Place[]>([]),
    [pending, waiting] = useState(false),
    [active, select] = useState(0);
  const [online, setOnline] = useState<Place[]>(),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const items = online ?? matches;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!db || !q.trim()) return;
    return db.search([q], previous, false, ([results], partial) => {
      show(results);
      waiting(partial);
    });
  }, [db, q, previous]);
  const current = Math.min(active, items.length - 1);
  useEffect(() => {
    list.current?.children[current]?.scrollIntoView({ block: "nearest" });
  }, [current]);
  async function searchOnline() {
    setBusy(true);
    fail("");
    try {
      setOnline(await remote(settings, q));
      select(0);
    } catch {
      fail("Online search unavailable. Local matches are still available.");
    } finally {
      setBusy(false);
    }
  }
  let provider = "";
  if (settings.search)
    try {
      provider = new URL(settings.search).hostname;
    } catch {
      provider = "your configured provider";
    }
  return (
    <>
      <label className="search">
        <Search size={18} />
        <input
          autoFocus
          readOnly={busy}
          placeholder="City, airport, IATA or lat, lon"
          aria-label="Search destinations"
          role="combobox"
          aria-controls="destinations"
          aria-expanded={items.length > 0}
          aria-autocomplete="list"
          aria-activedescendant={current >= 0 ? "match-" + current : undefined}
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            show([]);
            waiting(!!e.target.value.trim());
            select(0);
            setOnline(undefined);
            fail("");
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !items.length) return;
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              select(
                (current + (e.key === "ArrowUp" ? -1 : 1) + items.length) %
                  items.length,
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              add(stopOf(items[current]));
            }
          }}
        />
      </label>
      <div
        ref={list}
        id="destinations"
        className="results places"
        role="listbox"
        aria-label="Matches"
      >
        {items.map((p, i) => (
          <button
            type="button"
            role="option"
            aria-selected={current === i}
            id={"match-" + i}
            key={[p.name, p.cc, p.lat, p.lon, p.kind, i].join("-")}
            onClick={() => add(stopOf(p))}
          >
            <Flag cc={p.cc} />
            <span className="placeText">
              <strong>
                {title(p)}
                {p.code && <em> {codes(p)}</em>}
              </strong>
              <small>{detail(p)}</small>
            </span>
            <span className="placeKind">{p.kind}</span>
            <Plus size={15} />
          </button>
        ))}
      </div>
      {!items.length &&
        (!db || pending ? (
          <p role="status">
            {!db ? "Loading offline directory…" : "Searching…"}
          </p>
        ) : q.trim() ? (
          <div className="emptySearch">
            <strong>No matches found</strong>
            <p>
              Check the spelling, try “City, Country” or enter coordinates like
              47.56, 13.65. You can also click the globe or map to place a stop.
            </p>
            <button className="secondary" onClick={pick}>
              <Crosshair size={16} />
              Pick on map
            </button>
          </div>
        ) : (
          <p>
            Search offline by town, city, country, airport name or code. Add a
            region to narrow the results.
          </p>
        ))}
      {provider && q.trim() && (
        <>
          <p>
            Searching online sends this text to {provider}. Results are saved in
            this browser.
          </p>
          <button className="secondary" disabled={busy} onClick={searchOnline}>
            {busy ? "Searching online…" : "Search online for “" + q + "”"}
          </button>
          {online && (
            <button onClick={() => setOnline(undefined)}>
              Back to offline results
            </button>
          )}
        </>
      )}
      {online && provider === "photon.komoot.io" && (
        <p>
          Photon · ©{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap contributors
          </a>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
