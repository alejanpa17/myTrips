# Visual audit

I inspected [Mult](https://mult.dev/), its [examples](https://mult.dev/examples) and the [editor showcase](https://mult.dev/promo). The local comparison sheet in `.cache/audit.jpg` pairs published stills on the left with the original studio on the right. I matched geography and approximate scale using the orbit camera. Camera pitch, route and exact field of view differ. Reference captures stay local.

## Initial differences ranked by visibility

1. Terrain near Mestia at 43.04° N, 42.71° E loses the ridgelines and has a washed-out white surface beside the detailed mountain valleys.
2. The Africa overview leaves the globe too small, with fine, almost invisible routes and no visual hierarchy for trip results.
3. The Baltics lack the translucent country fill, lit outline and contrast between active and surrounding land.
4. The Scandinavia view looks yellow-green and flat, with noisy ocean depth bands and soft double borders along the coast.
5. The Brazil view has an electric blue halo, pale forests and weak contrast between shaded and sunlit areas.
6. Route strokes get lost over bright terrain, and white labels compete with the tiny stop dots.
7. The moving subject needs stronger silhouette details and a shadow that anchors it to the surface.

## Second comparison

The [before](.cache/audit.jpg) and [after](.cache/compared.jpg) sheets use the same five references. The after sheet uses the orbit camera for the first two views and the story camera for the other three. The external image links below let readers inspect the original references without bundling them with the app.

| Scale and source                                                                                                                    | What changed in Travel Wrapped                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Planet over Brazil](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-p2-classic-vs-air-fifty.jpg)  | The bright halo is thinner, forest greens are deeper and coastlines transition from teal to dark blue.                                                   |
| [Continent around Scandinavia](https://i.ytimg.com/vi/Eq_DvPoCMmM/sddefault.jpg)                                                    | Smoother depth shading and lower border contrast separate water, snow and vegetation. The coastal shelf is brighter than in the reference.               |
| [Baltic countries](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-p2-design-countries-random.jpg) | The first visit lights up Lithuania. Terrain remains visible through the gold fill and the outline tracks the land surface.                              |
| [Mestia terrain](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-hero-mestia.jpg)                  | The mountain pass has distinct slopes, shadows, rock bands and snow. The miniature view still has softer surface detail than the photographic reference. |
| [Final globe](https://storage.googleapis.com/mult-promo-email-assets/new-editor-2026-11/img/r2-world-tour-far-a.jpg)                | The globe fills the available space beside the stats. Gold routes and visited countries stay visible during the final hold.                              |

The [decoded portrait frames](samples/Madrid-Munich-Bangkok-Munich.jpg) show the requested route. I widened the framing around the moving plane after inspecting the first export. The final count uses unique stop coordinates, including the origin. Munich appears once and the two flights on the Munich–Bangkok corridor share a line.

This is a visual review of comparable scenes. The public stills do not supply exact camera transforms. The local sheets and generated MP4 are excluded from Git and the deployed site.
