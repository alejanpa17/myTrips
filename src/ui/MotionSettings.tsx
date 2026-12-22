import { Check } from "lucide-react";
import { changeOptions, useStore } from "@/state/store";
import { Slider, Toggle, tune, useOption } from "./optionControls";
import {
  defaults,
  minLegRange,
  zoomRange,
  themes,
  type Options,
} from "@/state/config";
import { defaultMotion } from "@/story/timeline";

export function MotionSettings() {
  return (
    <>
      <TimingSettings />
      <ArrivalsSettings />
      <CameraSettings />
      <CountryHighlightSettings />
      <VehicleSettings />
      <SoundtrackSettings />
    </>
  );
}

function TimingSettings() {
  const pace = useOption("pace");
  const minLeg = useOption("minLeg");
  const maxLeg = useOption("maxLeg");
  const transition = useOption("transition");
  const intro = useOption("intro");
  const outro = useOption("outro");
  const overviewTitle = useOption("overviewTitle");
  const theme = useOption("theme");

  return (
    <>
      <div className="row">
        <h2>Motion</h2>
        <button
          className="secondary"
          title="Reset motion and vehicle settings"
          onClick={() =>
            changeOptions({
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
              theme: {
                ...theme,
                labelOpacity: themes[theme.style].labelOpacity,
              },
            })
          }
        >
          Reset to defaults
        </button>
      </div>
      <Slider
        label="Travel speed"
        value={pace}
        min={0.4}
        max={16}
        set={(pace) => changeOptions({ pace })}
      />
      <Slider
        label="Minimum leg duration (s)"
        value={minLeg}
        min={minLegRange.min}
        max={minLegRange.max}
        step={0.1}
        set={(minLeg) =>
          changeOptions({ minLeg, maxLeg: Math.max(minLeg, maxLeg) })
        }
      />
      <Slider
        label="Maximum leg duration (s)"
        value={maxLeg}
        min={1}
        max={16}
        step={0.1}
        set={(maxLeg) =>
          changeOptions({ maxLeg, minLeg: Math.min(maxLeg, minLeg) })
        }
      />
      <Slider
        label="Gap between legs (s)"
        value={transition}
        min={0.1}
        max={1.5}
        set={(transition) => changeOptions({ transition })}
      />
      <Slider
        label="Intro length (s)"
        value={intro}
        max={3}
        set={(intro) => changeOptions({ intro })}
      />
      <Slider
        label="Outro length (s)"
        value={outro}
        min={0}
        max={10}
        step={0.1}
        set={(outro) => changeOptions({ outro })}
      />
      <label className="field">
        Overview Title
        <input
          type="text"
          value={overviewTitle}
          placeholder="Leave blank to hide the title"
          onChange={(e) => changeOptions({ overviewTitle: e.target.value })}
        />
      </label>
    </>
  );
}

function ArrivalsSettings() {
  const burst = useOption("burst");
  const vehicleFade = useOption("vehicleFade");
  const labelOpacity = useStore((s) => s.trip.options.theme.labelOpacity);

  return (
    <>
      <h3>Arrivals & departures</h3>
      <label className="field">
        Landing burst intensity
        <select
          value={burst}
          onChange={(e) =>
            changeOptions({ burst: e.target.value as Options["burst"] })
          }
        >
          <option value="off">Off</option>
          <option value="subtle">Subtle</option>
          <option value="strong">Strong</option>
        </select>
      </label>
      <Slider
        label="Vehicle fade-in duration (s)"
        value={vehicleFade}
        min={0.1}
        max={1}
        set={(vehicleFade) => changeOptions({ vehicleFade })}
      />
      <Slider
        label="Label background opacity (%)"
        value={Math.round(labelOpacity * 100)}
        min={0}
        max={100}
        step={1}
        set={(n) => tune({ labelOpacity: n / 100 })}
      />
    </>
  );
}

function CameraSettings() {
  const zoom = useOption("zoom");
  const pitch = useOption("pitch");
  const rotation = useOption("rotation");
  const reveal = useOption("reveal");

  return (
    <>
      <h3>Camera</h3>
      <Slider
        label="Camera zoom"
        value={zoom}
        min={zoomRange.min}
        max={zoomRange.max}
        set={(zoom) => changeOptions({ zoom })}
      />
      <Slider
        label="Camera tilt"
        value={pitch}
        max={1.5}
        set={(pitch) => changeOptions({ pitch })}
      />
      <Slider
        label="Opening & closing rotation"
        value={rotation}
        min={-60}
        max={60}
        step={1}
        set={(rotation) => changeOptions({ rotation })}
      />
      <Slider
        label="Reveal destination (% remaining)"
        value={Math.round(reveal * 100)}
        min={5}
        max={60}
        step={5}
        set={(n) => changeOptions({ reveal: n / 100 })}
      />
    </>
  );
}

function CountryHighlightSettings() {
  const highlight = useOption("highlight");

  return (
    <>
      <h3>Country highlight</h3>
      {(["fadeIn", "hold", "fadeOut"] as const).map((key, i) => (
        <Slider
          key={key}
          label={["Fade in (s)", "Hold (s)", "Fade out (s)"][i]}
          value={highlight[key]}
          min={0.1}
          max={key === "hold" ? 6 : 2}
          step={0.1}
          set={(value) =>
            changeOptions({ highlight: { ...highlight, [key]: value } })
          }
        />
      ))}
    </>
  );
}

function VehicleSettings() {
  const selectedPaint = useOption("paint");
  const scale = useOption("scale");
  const altitude = useOption("altitude");
  const contrails = useOption("contrails");

  return (
    <>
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
                onClick={() => changeOptions({ paint })}
              >
                {selectedPaint === paint && <Check size={14} />}
              </button>
            ),
          )}
          <input
            type="color"
            aria-label="Custom paint"
            value={selectedPaint}
            onChange={(e) => changeOptions({ paint: e.target.value })}
          />
        </div>
      </div>
      <Slider
        label="Vehicle size"
        value={scale}
        min={0.45}
        max={2}
        set={(scale) => changeOptions({ scale })}
      />
      <Slider
        label="Flight altitude"
        value={altitude}
        max={2}
        set={(altitude) => changeOptions({ altitude })}
      />
      <Toggle
        value={contrails}
        set={(contrails) => changeOptions({ contrails })}
      >
        Contrails
      </Toggle>
    </>
  );
}

function SoundtrackSettings() {
  const sound = useOption("sound");
  const volume = useOption("volume");

  return (
    <>
      <h3>Soundtrack</h3>
      <Toggle value={sound} set={(sound) => changeOptions({ sound })}>
        Window Seat · Instrumental
      </Toggle>
      <Slider
        label="Music volume"
        value={volume}
        set={(volume) => changeOptions({ volume })}
      />
    </>
  );
}
