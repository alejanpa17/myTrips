# Reference notes and early renderer decision

Reviewed before implementation. These are design observations and engineering choices. No source, models, UI art or textures from these projects are incorporated.

- [Mult](https://mult.dev), [examples](https://mult.dev/examples), [editor promo](https://mult.dev/promo). The world-tour still uses a very large satellite Earth against black, a dark limb, soft light, outlined pastel arcs, bright circular anchors and big translucent flag labels. The Mestia and van stills go low and oblique, showing ridge silhouettes, snow, soft contact shading, contrasting cased paths and selective near/far defocus. A vehicle around a tenth of frame width reads as a miniature, aligned with the route. Adopt that scale separation, targeted focus, progressive line reveal and pauses. Use one amber trail and uncluttered type to avoid overlapping arcs. The promo describes follow/look/swing, zoom at stops and independent opening and closing distances. Examples include 30 places in one minute. Full video playback and exact acceleration, shadows, intro/outro and timing curves were not measured. Our approach eases out of an establishing shot, climbs to a tracking view, settles at stops and retreats at the end.
- [Flight Wrapped](https://flightwrapped.app) describes a short-form annual recap and passport in page metadata. Keep portrait output. The live editor couldn't be inspected, skip the separate passport.
- [MapRecap](https://maprecap.com/travel-map-animation) clearly separates stops, transport, preview and local H.264 export. Keep the leg choices and aspect ratios. Avoid automatic network routing for privacy.
- [Travel Map Animator](https://travel-map-animator.vercel.app) puts reorder, import and playback close together. Keep those, separate detailed styling from the list for space.
- [TripTrail](https://github.com/Fangyuan025/triptrail) documents a sequence of geocoded legs, look-ahead, stop pulses and a wide finale with WebCodecs and mp4-muxer. Use a single seekable timeline with cumulative leg offsets. Skip hosted default imagery and embedded photos to keep offline setup predictable.
- [Flight Map Studio](https://github.com/Dayamaya-K/flight-map-studio) uses simulated time, route distance and prefetch before WebCodecs plus mp4-muxer. Adopt fixed frame times and settle data first. Its Canvas 2D strategy cannot give us terrain depth.
- [Map Animator](https://github.com/rampeled1/map-animator) pairs MapLibre elevation, distinct camera moves and Mediabunny H.264. Use independent camera curves and terrain exaggeration, skip destructive smoothing of GPX switchbacks.
- [B0LLEX](https://github.com/B0LLEX/travel-map-animator) separates tile acquisition from progressive route reveal. Keep that separation, drop the PIL and desktop FFmpeg dependency for users.
- [Map My Trip](https://github.com/sachinontrip/map-my-trip) describes a pure frame function with tile waits, Three models and mp4-muxer. Adopt the readiness barrier and country emphasis. Avoid the departure-board overlay for more map space.

## Destination search

### Coverage and sources

The build first checks the actual [GeoNames downloads](https://download.geonames.org/export/dump/readme.txt) (CC BY 4.0). Of the named destinations, Hallstatt, Corniglia and Manarola were missing from the 237,873 entries in `cities500`. The builder therefore scanned feature class P in `allCountries`. It keeps the cities500 IDs, national capitals, places with at least 500 residents, smaller populated places with many aliases and the named destinations in the first download. The remaining records are grouped by a hash of the first three folded characters, across national borders.

GeoNames place 2776943 puts Hallstatt at 47.56231° N, 13.64912° E with 281 inhabitants in that locality. For ranking, the build uses the municipality count of **755** on 31 October 2025 from [Statistics Austria, municipality 40709](https://www.statistik.at/blickgem/fa1/g40709.pdf). The original location is unchanged.

GeoNames countryInfo and admin1CodesASCII provide populations, country identifiers and regions. Search uses the capital's coordinates, with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public domain label points or GeoNames territory coordinates where there is no capital. Browser `Intl.DisplayNames` supplies country names in English, Spanish, German, French, Italian, Portuguese, Dutch and Catalan. The core retains primary names, ASCII forms and deduplicated Latin aliases without a count limit. Additional scripts for alternate spellings were omitted for size. Village files use native names and ASCII transliterations.

[OurAirports](https://ourairports.com/data/) provides public domain facility records. The builder links municipalities to nearby same-name places within the country. For airports without a matched admin1 name it looks up the OurAirports subdivision separately because the two sources use different codes. The 97 records with no matched region and an unassigned subdivision show the municipality or facility and country. Normal searches include IATA facilities and medium or large airports with ICAO codes. Heliports, seaplane bases, balloonports and closed facilities are available only by exact IATA or ICAO code.

### Transfer and caching

| Production search asset | Contents                                                           |            Bytes |
| ----------------------- | ------------------------------------------------------------------ | ---------------: |
| `cities.tsv.gz`         | 243,856 populated places, including 3,083 in Austria               |        6,718,753 |
| `airports.json.gz`      | 9,702 records including code-only matches                          |          325,053 |
| `places.json`           | 250 countries and territories plus region lookup                   |          135,487 |
| **First download**      | **Three data files**                                               |    **7,179,293** |
| `villages/*.gz`         | 5,205,161 name keys in 256 optional files, largest 2,352,706 bytes | 80,719,789 total |

A fresh Chromium profile requested each core data file once from Vite preview. The table counts stored bytes before any further server compression. The 7,252-byte search worker script was requested twice, once for execution and once during service worker installation. Even with both requests the total stayed under 7.2 MB. The existing map, terrain, models and editor are separate from this budget. The service worker caches the directory first and lets indexing overlap the rest of the install. A first visit must finish installing before an offline reload.

When the core misses an exact match, three or more characters can trigger an additional same-origin request for a numbered village file. The application caches those files on demand. A prefix can reveal which file was requested. The browser sends the full query to a geocoder only on an explicit click with online search enabled. The [Photon demo](https://github.com/komoot/photon#demo-server) is for occasional use. Successful manual responses use IndexedDB. UI tests mock the provider to avoid sending test queries or depending on its uptime.

### Ranking and timing

The Web Worker indexes the core once per page. Exact airport codes come first, then countries, full place names, prefixes, aliases and internal words. Population orders results within each tier, with distance from the preceding stop breaking ties. For example, an airport serving Salzburg has a municipality match, while the city has a full name match. When direct results are sparse, a two-character index narrows candidates for bounded Levenshtein matching. The limits are one edit for 4–6 characters and two for longer names. Population-ordered prefix lists avoid sorting thousands of matches for the first letter. The main thread receives up to eight results and a separate set of 9,000 map labels.

After `npm run build`, run `node scripts/search-bench.mjs` with Playwright Chromium installed. On the test laptop (Intel Core i7-1165G7, Chromium 161.0.8219.4), the production worker took 3.58 s to start, load, decompress, index and return map labels on localhost. A separate fresh launch of the complete app took 9.3 s from navigation to the first visible Hallstatt result, including app startup and initial caching. Both startup figures are individual runs and vary with the machine and network.

| Offline worker round trip    |  Result |
| ---------------------------- | ------: |
| Keystrokes across 16 queries |     150 |
| Median                       |  2.6 ms |
| 95th percentile              | 23.3 ms |
| Maximum                      | 34.6 ms |
| At or above 50 ms            |       0 |

Timing starts at `postMessage` with a previous stop and ends on the first answer for that request, including both message hops. It excludes initial construction, React rendering and later results from optional downloads. The browser suite separately checks actual rendered matches after a cold offline reload, a cached village lookup, keyboard interaction, mobile layout, bulk review, project storage and manual geocoder caching. See [credits and redistribution](CREDITS.md).

## First projection experiment

In Chromium with WebGL2 and MapLibre GL JS 6.22.0, create an 800 × 600 map with a v8 style, empty sources and layers, projection type globe. After load, call jumpTo with center [0,89] successively at zoom 2, 6, 9 and 12. At 2, project([0,89]) gives (400,300). At 6, getCenter().lat becomes 85.051129 and project gives (400,−3290.65). At 9 the y value is −14335.06. The [globe transition](https://github.com/maplibre/maplibre-gl-js/blob/main/src/geo/projection/globe_projection.ts) into Mercator loses a polar subject at close range. Forcing vertical perspective alone still leaves Mercator elevation coverage incomplete at the poles. This blocks continuous close tracking of short polar hops and exact endpoint framing. Use the specified single custom Three.js fallback from the start, with spherical coordinates independent of tile projection. No second renderer.
