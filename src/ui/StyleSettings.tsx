import { useState } from "react";
import { Check } from "lucide-react";
import { changeOptions, useStore } from "@/state/store";
import { Slider, Toggle, tune, useOption } from "./optionControls";
import { themes } from "@/state/config";
import type { Studio } from "@/render/studio";

export function StyleSettings({ studio }: { studio?: Studio }) {
  return (
    <>
      <MapStyleSettings />
      <TerrainSettings />
      <LayersSettings />
      <LabelBackgroundSettings />
      <PaletteSettings studio={studio} />
      <EffectsSettings />
    </>
  );
}

function MapStyleSettings() {
  const style = useStore((s) => s.trip.options.theme.style);

  return (
    <>
      <h2>Map style</h2>
      <div className="themes">
        {themes.map((theme) => (
          <button
            key={theme.name}
            className={theme.style === style ? "selected" : ""}
            onClick={() => changeOptions({ theme })}
          >
            <div style={{ background: theme.ocean }}>
              <img
                src="./earth.jpg"
                style={{
                  filter: [
                    "saturate(1.35)",
                    "none",
                    "saturate(1.55) contrast(1.14)",
                    "brightness(.42) grayscale(.7)",
                    "grayscale(1) brightness(1.8)",
                    "hue-rotate(55deg)",
                  ][theme.style],
                }}
              />
              <i style={{ borderColor: theme.route }} />
              {theme.style === style && <Check size={18} />}
            </div>
            {theme.name}
          </button>
        ))}
      </div>
    </>
  );
}

function TerrainSettings() {
  const relief = useStore((s) => s.trip.options.theme.relief);
  const sun = useStore((s) => s.trip.options.theme.sun);

  return (
    <>
      <h3>Terrain</h3>
      <select
        aria-label="Terrain"
        value={relief}
        onChange={(e) => tune({ relief: +e.target.value })}
      >
        {Object.entries({
          Flat: 0,
          "Realistic · 1×": 1,
          "Enhanced · 1.5×": 1.5,
          "Cinematic · 2.85×": 2.85,
          "Miniature · 3×": 3,
          Custom: relief,
        }).map(([name, value]) => (
          <option key={name} value={value}>
            {name}
          </option>
        ))}
      </select>
      <Slider
        label="Vertical exaggeration"
        value={relief}
        max={5}
        set={(relief) => tune({ relief })}
      />
      <Slider
        label="Sun direction"
        value={sun}
        min={-180}
        max={180}
        step={1}
        set={(sun) => tune({ sun })}
      />
    </>
  );
}

const layerLabels = {
  borders: "Country borders",
  nations: "Country labels",
  cities: "City labels",
  admin: "Administrative boundaries",
  rivers: "Rivers",
  lakes: "Lakes",
};
type Layer = keyof typeof layerLabels;

function LayerToggle({ field }: { field: Layer }) {
  const value = useOption(field);
  return (
    <Toggle value={value} set={(v) => changeOptions({ [field]: v })}>
      {layerLabels[field]}
    </Toggle>
  );
}

function LayersSettings() {
  return (
    <>
      <h3>Layers</h3>
      {(Object.keys(layerLabels) as Layer[]).map((field) => (
        <LayerToggle key={field} field={field} />
      ))}
    </>
  );
}

function LabelBackgroundSettings() {
  const labelTint = useStore((s) => s.trip.options.theme.labelTint);
  const labelRadius = useStore((s) => s.trip.options.theme.labelRadius);
  const labelPadding = useStore((s) => s.trip.options.theme.labelPadding);

  return (
    <>
      <h3>Label background</h3>
      <label className="row">
        Tint
        <input
          type="color"
          value={labelTint}
          onChange={(e) => tune({ labelTint: e.target.value })}
        />
      </label>
      <Slider
        label="Corner radius"
        value={labelRadius}
        max={30}
        step={1}
        set={(labelRadius) => tune({ labelRadius })}
      />
      <Slider
        label="Padding"
        value={labelPadding}
        min={5}
        max={24}
        step={1}
        set={(labelPadding) => tune({ labelPadding })}
      />
    </>
  );
}

function PaletteSettings({ studio }: { studio?: Studio }) {
  const [cc, pick] = useState("US");
  const countries = useOption("countries");
  const theme = useOption("theme");

  return (
    <>
      <h3>Palette</h3>
      {(["ocean", "land", "route", "labels", "border", "visited"] as const).map(
        (k) => (
          <label key={k} className="row capitalize">
            {k}
            <input
              type="color"
              value={theme[k]}
              onChange={(e) => tune({ [k]: e.target.value })}
            />
          </label>
        ),
      )}
      {theme.style === 5 && (
        <div className="flex gap-2">
          <select
            aria-label="Country"
            value={cc}
            onChange={(e) => pick(e.target.value)}
          >
            {studio?.nations
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c, i) => (
                <option key={i} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <input
            aria-label="Country fill"
            type="color"
            value={countries[cc] ?? theme.land}
            onChange={(e) =>
              changeOptions({
                countries: { ...countries, [cc]: e.target.value },
              })
            }
          />
        </div>
      )}
      <Slider
        label="Border opacity"
        value={theme.outline}
        set={(outline) => tune({ outline })}
      />
    </>
  );
}

function EffectsSettings() {
  const theme = useOption("theme");

  return (
    <>
      <h3>Effects</h3>
      {(
        [
          "ao",
          "focus",
          "tilt",
          "bloom",
          "blur",
          "vignette",
          "clouds",
          "lights",
        ] as const
      ).map((k, i) => (
        <Slider
          key={k}
          label={
            [
              "Ambient occlusion",
              "Depth of field",
              "Tilt-shift",
              "Bloom",
              "Motion blur",
              "Vignette",
              "Animated clouds",
              "Night lights",
            ][i]
          }
          value={theme[k]}
          set={(v) => tune({ [k]: v })}
        />
      ))}
      <button
        className="secondary"
        onClick={() =>
          changeOptions({ theme: themes[theme.style], countries: {} })
        }
      >
        Reset theme
      </button>
    </>
  );
}
