// Refresh the source data for scripts/data.py and scripts/vector.mjs.
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync(".cache", { recursive: true });
const inputs = {
  ".cache/dem.tif":
    "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif",
  ".cache/regions.csv":
    "https://davidmegginson.github.io/ourairports-data/regions.csv",
  ".cache/airports.csv":
    "https://davidmegginson.github.io/ourairports-data/airports.csv",
  ...Object.fromEntries(
    [
      "cities500.zip",
      "allCountries.zip",
      "countryInfo.txt",
      "admin1CodesASCII.txt",
    ].map((file) => [
      ".cache/" + file,
      "https://download.geonames.org/export/dump/" + file,
    ]),
  ),
  "public/earth.jpg":
    "https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg",
  "public/terrain.txt":
    "https://raw.githubusercontent.com/tilezen/joerd/master/docs/attribution.md",
};
for (const [file, layer] of Object.entries({
  countries: "admin_0_countries",
  units: "admin_0_map_units",
  admin: "admin_1_states_provinces_lines",
  rivers: "rivers_lake_centerlines",
  lakes: "lakes",
})) {
  inputs[".cache/" + file + ".json"] =
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_" +
    layer +
    ".geojson";
}
for (const [path, url] of Object.entries(inputs)) {
  if (
    process.argv.includes("--places-only") &&
    ![
      ".cache/airports.csv",
      ".cache/regions.csv",
      ".cache/cities500.zip",
      ".cache/allCountries.zip",
      ".cache/countryInfo.txt",
      ".cache/admin1CodesASCII.txt",
      ".cache/countries.json",
      ".cache/units.json",
    ].includes(path)
  )
    continue;
  console.log(path);
  execFileSync(
    "curl",
    ["-fL", "--retry", "2", "--remove-on-error", url, "-o", path],
    { stdio: "inherit" },
  );
}
