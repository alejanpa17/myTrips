import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import {
  defaults,
  minLegRange,
  zoomRange,
  themes,
  type Options,
  type Sources,
} from "@/state/config";
import { defaultMotion } from "@/story/timeline";
import { endpoints } from "@/state/routing";
import { change, configure, useStore } from "@/state/store";
import { Modal } from "./ui";
import type { Studio } from "@/render/studio";
export function Slider({
  label,
  value,
  set,
  max = 1,
  min = 0,
  step = 0.05,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  max?: number;
  min?: number;
  step?: number;
}) {
  return (
    <label className="slider">
      <span className="row">
        {label}
        <span>{Number(value.toFixed(2))}</span>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
export function Toggle({
  children,
  value,
  set,
}: {
  children: ReactNode;
  value: boolean;
  set: (n: boolean) => void;
}) {
  return (
    <label className="toggle row">
      {children}
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  );
}
export function Look({ motion, studio }: { motion: boolean; studio?: Studio }) {
  const o = useStore((s) => s.trip.options),
    t = o.theme;
  const [cc, pick] = useState("US");
  const update = (patch: Partial<Options>) =>
    change({ options: { ...o, ...patch } });
  const tune = (patch: Partial<typeof t>) =>
    update({ theme: { ...t, ...patch } });
  if (motion)
    return (
      <div className="settings">
        <div className="row">
          <h2>Motion</h2>
          <button
            className="secondary"
            title="Reset motion and vehicle settings"
            onClick={() =>
              update({
                ...defaultMotion,
                overviewTitle: defaults.overviewTitle,
                zoom: defaults.zoom,
                pitch: defaults.pitch,
                rotation: defaults.rotation,
                scale: defaults.scale,
                altitude: defaults.altitude,
                paint: defaults.paint,
                contrails: defaults.contrails,
                reveal: defaults.reveal,
                theme: { ...t, labelOpacity: themes[t.style].labelOpacity },
              })
            }
          >
            Reset to defaults
          </button>
        </div>
        <Slider
          label="Travel speed"
          value={o.pace}
          min={0.4}
          max={16}
          set={(pace) => update({ pace })}
        />
        <Slider
          label="Minimum leg duration (s)"
          value={o.minLeg}
          min={minLegRange.min}
          max={minLegRange.max}
          step={0.1}
          set={(minLeg) =>
            update({ minLeg, maxLeg: Math.max(minLeg, o.maxLeg) })
          }
        />
        <Slider
          label="Maximum leg duration (s)"
          value={o.maxLeg}
          min={1}
          max={16}
          step={0.1}
          set={(maxLeg) =>
            update({ maxLeg, minLeg: Math.min(maxLeg, o.minLeg) })
          }
        />
        <Slider
          label="Gap between legs (s)"
          value={o.transition}
          min={0.1}
          max={1.5}
          set={(transition) => update({ transition })}
        />
        <Slider
          label="Intro length (s)"
          value={o.intro}
          max={3}
          set={(intro) => update({ intro })}
        />
        <Slider
          label="Outro length (s)"
          value={o.outro}
          min={0}
          max={10}
          step={0.1}
          set={(outro) => update({ outro })}
        />
        <label className="field">
          Overview Title
          <input
            type="text"
            value={o.overviewTitle}
            placeholder="Leave blank to hide the title"
            onChange={(e) => update({ overviewTitle: e.target.value })}
          />
        </label>
        <h3>Arrivals & departures</h3>
        <label className="field">
          Landing burst intensity
          <select
            value={o.burst}
            onChange={(e) =>
              update({ burst: e.target.value as Options["burst"] })
            }
          >
            <option value="off">Off</option>
            <option value="subtle">Subtle</option>
            <option value="strong">Strong</option>
          </select>
        </label>
        <Slider
          label="Vehicle fade-in duration (s)"
          value={o.vehicleFade}
          min={0.1}
          max={1}
          set={(vehicleFade) => update({ vehicleFade })}
        />
        <Slider
          label="Label background opacity (%)"
          value={Math.round(t.labelOpacity * 100)}
          min={0}
          max={100}
          step={1}
          set={(n) => tune({ labelOpacity: n / 100 })}
        />
        <h3>Camera</h3>
        <Slider
          label="Camera zoom"
          value={o.zoom}
          min={zoomRange.min}
          max={zoomRange.max}
          set={(zoom) => update({ zoom })}
        />
        <Slider
          label="Camera tilt"
          value={o.pitch}
          max={1.5}
          set={(pitch) => update({ pitch })}
        />
        <Slider
          label="Opening & closing rotation"
          value={o.rotation}
          min={-60}
          max={60}
          step={1}
          set={(rotation) => update({ rotation })}
        />
        <Slider
          label="Reveal destination (% remaining)"
          value={Math.round(o.reveal * 100)}
          min={5}
          max={60}
          step={5}
          set={(n) => update({ reveal: n / 100 })}
        />
        <h3>Country highlight</h3>
        {(["fadeIn", "hold", "fadeOut"] as const).map((key, i) => (
          <Slider
            key={key}
            label={["Fade in (s)", "Hold (s)", "Fade out (s)"][i]}
            value={o.highlight[key]}
            min={0.1}
            max={key === "hold" ? 6 : 2}
            step={0.1}
            set={(value) =>
              update({ highlight: { ...o.highlight, [key]: value } })
            }
          />
        ))}
        <h3>Vehicle</h3>
        <div className="row">
          Paint
          <div className="flex items-center gap-2">
            {["#ffffff", "#ff550f", "#1686ff", "#282b42", "#f2ca30"].map(
              (paint) => (
                <button
                  key={paint}
                  aria-label={"Paint " + paint}
                  style={{ background: paint }}
                  className="swatch"
                  onClick={() => update({ paint })}
                >
                  {o.paint === paint && <Check size={14} />}
                </button>
              ),
            )}
            <input
              type="color"
              aria-label="Custom paint"
              value={o.paint}
              onChange={(e) => update({ paint: e.target.value })}
            />
          </div>
        </div>
        <Slider
          label="Vehicle size"
          value={o.scale}
          min={0.45}
          max={2}
          set={(scale) => update({ scale })}
        />
        <Slider
          label="Flight altitude"
          value={o.altitude}
          max={2}
          set={(altitude) => update({ altitude })}
        />
        <Toggle value={o.contrails} set={(contrails) => update({ contrails })}>
          Contrails
        </Toggle>
        <h3>Soundtrack</h3>
        <Toggle value={o.sound} set={(sound) => update({ sound })}>
          Window Seat · Instrumental
        </Toggle>
        <Slider
          label="Music volume"
          value={o.volume}
          set={(volume) => update({ volume })}
        />
      </div>
    );
  return (
    <div className="settings">
      <h2>Map style</h2>
      <div className="themes">
        {themes.map((theme) => (
          <button
            key={theme.name}
            className={theme.style === t.style ? "selected" : ""}
            onClick={() => update({ theme })}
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
              {theme.style === t.style && <Check size={18} />}
            </div>
            {theme.name}
          </button>
        ))}
      </div>
      <h3>Terrain</h3>
      <select
        aria-label="Terrain"
        value={t.relief}
        onChange={(e) => tune({ relief: +e.target.value })}
      >
        {Object.entries({
          Flat: 0,
          "Realistic · 1×": 1,
          "Enhanced · 1.5×": 1.5,
          "Cinematic · 2.85×": 2.85,
          "Miniature · 3×": 3,
          Custom: t.relief,
        }).map(([name, value]) => (
          <option key={name} value={value}>
            {name}
          </option>
        ))}
      </select>
      <Slider
        label="Vertical exaggeration"
        value={t.relief}
        max={5}
        set={(relief) => tune({ relief })}
      />
      <Slider
        label="Sun direction"
        value={t.sun}
        min={-180}
        max={180}
        step={1}
        set={(sun) => tune({ sun })}
      />
      <h3>Layers</h3>
      {(
        ["borders", "nations", "cities", "admin", "rivers", "lakes"] as const
      ).map((k, i) => (
        <Toggle key={k} value={o[k]} set={(v) => update({ [k]: v })}>
          {
            [
              "Country borders",
              "Country labels",
              "City labels",
              "Administrative boundaries",
              "Rivers",
              "Lakes",
            ][i]
          }
        </Toggle>
      ))}
      <h3>Label background</h3>
      <label className="row">
        Tint
        <input
          type="color"
          value={t.labelTint}
          onChange={(e) => tune({ labelTint: e.target.value })}
        />
      </label>
      <Slider
        label="Corner radius"
        value={t.labelRadius}
        max={30}
        step={1}
        set={(labelRadius) => tune({ labelRadius })}
      />
      <Slider
        label="Padding"
        value={t.labelPadding}
        min={5}
        max={24}
        step={1}
        set={(labelPadding) => tune({ labelPadding })}
      />
      <h3>Palette</h3>
      {(["ocean", "land", "route", "labels", "border", "visited"] as const).map(
        (k) => (
          <label key={k} className="row capitalize">
            {k}
            <input
              type="color"
              value={t[k]}
              onChange={(e) => tune({ [k]: e.target.value })}
            />
          </label>
        ),
      )}
      {t.style === 5 && (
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
            value={o.countries[cc] ?? t.land}
            onChange={(e) =>
              update({ countries: { ...o.countries, [cc]: e.target.value } })
            }
          />
        </div>
      )}
      <Slider
        label="Border opacity"
        value={t.outline}
        set={(outline) => tune({ outline })}
      />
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
          value={t[k]}
          set={(v) => tune({ [k]: v })}
        />
      ))}
      <button
        className="secondary"
        onClick={() => update({ theme: themes[t.style], countries: {} })}
      >
        Reset theme
      </button>
    </div>
  );
}
export function AntiAliasing({
  enabled,
  onChange,
  disabled = false,
}: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="field">
      <label htmlFor="antialias">Anti-aliasing</label>
      <select
        id="antialias"
        aria-describedby="antialias-hint"
        value={enabled ? "quality" : "fast"}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "quality")}
      >
        <option value="quality">High quality</option>
        <option value="fast">Fast</option>
      </select>
      <p id="antialias-hint">
        {enabled
          ? "Smooths vehicle edges and route lines in previews and exports."
          : "Turns off edge smoothing for faster previews and exports. Fine lines may look jagged."}
      </p>
    </div>
  );
}

export function Settings({ close }: { close: () => void }) {
  const settings = useStore((s) => s.settings);
  const [s, set] = useState<Sources>(settings);
  const options = useStore((state) => state.trip.options);
  const [miles, units] = useState(options.miles);
  return (
    <Modal title="Settings" close={close}>
      <label className="field">
        Preview resolution
        <select
          value={s.preview}
          onChange={(e) => set({ ...s, preview: +e.target.value })}
        >
          {[540, 720, 900, 1080].map((v) => (
            <option key={v} value={v}>
              {v}p
            </option>
          ))}
        </select>
      </label>
      <AntiAliasing
        enabled={s.antialias}
        onChange={(antialias) => set({ ...s, antialias })}
      />
      <Toggle value={miles} set={units}>
        Use miles for this project
      </Toggle>
      <h3>Road routing</h3>
      <Toggle value={s.roads !== false} set={(roads) => set({ ...s, roads })}>
        Use real roads automatically
      </Toggle>
      <p>
        Only leg endpoints are shared after permission. Leave a field blank to
        use FOSSGIS. Routes are cached locally.
      </p>
      {(["routing", "cycling", "walking"] as const).map((key, i) => (
        <label className="field" key={key}>
          {["Driving", "Cycling", "Walking"][i]} OSRM base URL
          <input
            placeholder={endpoints[key]}
            value={s[key]}
            onChange={(e) => set({ ...s, [key]: e.target.value.trim() })}
          />
        </label>
      ))}
      <h3>Optional data sources</h3>
      <p>
        Default flights work locally. Online terrain sends viewed tile
        coordinates. External search sends the query you enter. Use providers
        licensed for your output.
      </p>
      <Toggle value={s.detail} set={(detail) => set({ ...s, detail })}>
        Stream detailed terrain
      </Toggle>
      <Toggle
        value={!!s.search}
        set={(on) =>
          set({
            ...s,
            search: on ? "https://photon.komoot.io/api/?limit=8&q={q}" : "",
          })
        }
      >
        Enable manual online search
      </Toggle>
      <p>
        Photon is for occasional searches. For frequent use, enter your own
        endpoint. Only the Search online button sends text.
      </p>
      {(["dem", "imagery", "search", "key", "credit"] as const).map((k, i) => (
        <label className="field" key={k}>
          {
            [
              "Terrarium URL · {z}/{x}/{y}",
              "Earth image URL · equirectangular",
              "Geocoder URL · Photon or Nominatim JSON with {q}",
              "API key · replaces {key} in URLs",
              "Custom source attribution",
            ][i]
          }
          <input
            type={k === "key" ? "password" : "text"}
            value={s[k]}
            onChange={(e) => set({ ...s, [k]: e.target.value })}
          />
        </label>
      ))}
      <p>
        Settings and keys are stored in this browser in plain text. Your sources
        must allow cross-origin requests.
      </p>
      <button
        className="primary"
        onClick={() => {
          if (miles !== options.miles)
            change({ options: { ...options, miles } });
          configure(s);
          close();
        }}
      >
        Save settings
      </button>
    </Modal>
  );
}
