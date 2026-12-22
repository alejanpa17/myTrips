# Research and visual comparisons

## Design references

The initial review informed camera movement, route editing and offline export. Travel Wrapped uses its own implementation, vehicle designs and interface. The [credits](/CREDITS.md) list the data and artwork supplied by third parties.

### Camera and composition

The [Mult](https://mult.dev) [examples](https://mult.dev/examples) and [editor preview](https://mult.dev/promo) show two scales. In the world view, a satellite globe fills the screen against black. Outlined arcs, bright stops and translucent flag labels stand out against a dark horizon. The low views around Mestia use ridge silhouettes, soft contact shadows and selective focus to make the vehicle look like a miniature. At roughly a tenth of the frame width, it stays easy to follow along the road.

Travel Wrapped starts wide, follows the moving vehicle and retreats for the recap. An amber trail reveals the route progressively. The [visual audit](/docs/research.md#visual-audit) compares the result at five scales. Published stills provided no exact camera transforms, acceleration curves or timing measurements.

### Editor and rendering choices

| Reference                                                            | Observation and decision                                                                                                                                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Flight Wrapped](https://flightwrapped.app)                          | Public metadata described a short annual recap and passport. Portrait films fit the recap use case. The live editor was unavailable for review.                                       |
| [MapRecap](https://maprecap.com/travel-map-animation)                | Separating stop selection, transport, preview and local H.264 export makes the workflow easy to follow. Travel Wrapped asks permission before sending road coordinates to a provider. |
| [Travel Map Animator](https://travel-map-animator.vercel.app)        | Reordering and importing stops belong near playback. Detailed styling has a separate panel.                                                                                           |
| [TripTrail](https://github.com/Fangyuan025/triptrail)                | Its sequence of geocoded legs, stop pulses and wide finale informed the single seekable timeline. Bundled imagery keeps the default experience available offline.                     |
| [Flight Map Studio](https://github.com/Dayamaya-K/flight-map-studio) | Simulated time and preloading keep encoding independent of render speed. Travel Wrapped applies those ideas to a Three.js scene with terrain depth.                                   |
| [Map Animator](https://github.com/rampeled1/map-animator)            | Its combination of elevation, independent camera movement and Mediabunny illustrates how to smooth camera motion while preserving GPS switchbacks.                                    |
| [B0LLEX](https://github.com/B0LLEX/travel-map-animator)              | Acquiring tiles separately from revealing the route keeps downloads out of the frame loop. Browser encoding removes the need to install desktop FFmpeg.                               |
| [Map My Trip](https://github.com/sachinontrip/map-my-trip)           | A frame function and explicit tile readiness informed the export design. Country highlights leave the map visible during arrivals.                                                    |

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

Timing starts at `postMessage` with a previous stop and ends on the first answer for that request, including both message hops. It excludes initial construction, React rendering and later results from optional downloads. The browser suite separately checks actual rendered matches after a cold offline reload, a cached village lookup, keyboard interaction, mobile layout, bulk review, project storage and manual geocoder caching. See [credits and redistribution](/CREDITS.md).

## First projection experiment

In Chromium with WebGL2 and MapLibre GL JS 6.22.0, create an 800 × 600 map with a v8 style, empty sources and layers, projection type globe. After load, call jumpTo with center [0,89] successively at zoom 2, 6, 9 and 12. At 2, project([0,89]) gives (400,300). At 6, getCenter().lat becomes 85.051129 and project gives (400,−3290.65). At 9 the y value is −14335.06. The [globe transition](https://github.com/maplibre/maplibre-gl-js/blob/main/src/geo/projection/globe_projection.ts) into Mercator loses a polar subject at close range. Forcing vertical perspective alone still leaves Mercator elevation coverage incomplete at the poles. This blocks continuous close tracking of short polar hops and exact endpoint framing. The editor therefore uses a Three.js globe with spherical coordinates independent of tile projection.

## Visual audit

The audit compared published [Mult examples](https://mult.dev/examples) and the [editor showcase](https://mult.dev/promo) with scenes framed using the orbit camera. Geography and approximate scale match, but pitch, routes and field of view vary.

### Initial differences ranked by visibility

1. Terrain near Mestia at 43.04° N, 42.71° E loses the ridgelines and has a washed-out white surface beside the detailed mountain valleys.
2. The Africa overview leaves the globe too small, with fine, almost invisible routes and no visual hierarchy for trip results.
3. The Baltics lack the translucent country fill, lit outline and contrast between active and surrounding land.
4. The Scandinavia view looks yellow-green and flat, with noisy ocean depth bands and soft double borders along the coast.
5. The Brazil view has an electric blue halo, pale forests and weak contrast between shaded and sunlit areas.
6. Route strokes get lost over bright terrain, and white labels compete with the tiny stop dots.
7. The moving subject needs stronger silhouette details and a shadow that anchors it to the surface.

### Second comparison

The second pass used the same five references. The Brazil and Scandinavia views use the orbit camera. The other three use the story camera.

| Scale and source                                                                                                                    | What changed in Travel Wrapped                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Planet over Brazil](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-p2-classic-vs-air-fifty.jpg)  | The bright halo is thinner, forest greens are deeper and coastlines transition from teal to dark blue.                                                   |
| [Continent around Scandinavia](https://i.ytimg.com/vi/Eq_DvPoCMmM/sddefault.jpg)                                                    | Smoother depth shading and lower border contrast separate water, snow and vegetation. The coastal shelf is brighter than in the reference.               |
| [Baltic countries](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-p2-design-countries-random.jpg) | The first visit lights up Lithuania. Terrain remains visible through the gold fill and the outline tracks the land surface.                              |
| [Mestia terrain](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-hero-mestia.jpg)                  | The mountain pass has distinct slopes, shadows, rock bands and snow. The miniature view still has softer surface detail than the photographic reference. |
| [Final globe](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-world-tour-far-a.jpg)                | The globe fills the available space beside the stats. Gold routes and visited countries stay visible during the final hold.                              |

Reviewing the decoded portrait frames for Madrid → Munich → Bangkok → Munich led to wider framing around the moving plane. The final count uses unique stop coordinates, including the origin. Munich appears once and the two flights on the Munich–Bangkok corridor share a line.

This is a visual review of comparable scenes. The public stills do not supply exact camera transforms. The local sheets and generated MP4 are excluded from Git and the deployed site.
