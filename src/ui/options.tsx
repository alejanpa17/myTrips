import { memo, useState } from "react";
import type { Sources } from "@/state/config";
import { endpoints } from "@/state/routing";
import { changeOptions, configure, useStore } from "@/state/store";
import { Modal } from "./ui";
import type { Studio } from "@/render/studio";
import { Toggle, useOption } from "./optionControls";
import { MotionSettings } from "./MotionSettings";
import { StyleSettings } from "./StyleSettings";

export const Look = memo(function Look({
  motion,
  studio,
}: {
  motion: boolean;
  studio?: Studio;
}) {
  return (
    <div className="settings">
      {motion ? <MotionSettings /> : <StyleSettings studio={studio} />}
    </div>
  );
});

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
  const savedMiles = useOption("miles");
  const [miles, units] = useState(savedMiles);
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
          if (miles !== savedMiles) changeOptions({ miles });
          configure(s);
          close();
        }}
      >
        Save settings
      </button>
    </Modal>
  );
}
