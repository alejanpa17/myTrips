import {
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Music2,
  VolumeX,
} from "lucide-react";
import type { Film } from "@/story/timeline";
import { vehicles } from "@/render/vehicles";
import { useStore, changeOptions, setPlayback } from "@/state/store";
import { clock } from "@/app/video";
import { Icon } from "./ui";
export function Player({
  film,
  position,
  readyToPlay,
  seek,
  toggle,
}: {
  film: Film;
  position: ReturnType<Film["position"]>;
  readyToPlay: boolean;
  seek: (n: number) => void;
  toggle: () => void;
}) {
  const playing = useStore((s) => s.playing);
  const rate = useStore((s) => s.rate);
  const sound = useStore((s) => s.trip.options.sound);
  const { fps } = film;
  const { time: now, segment: active } = position;
  const percent = film.duration ? (100 * now) / film.duration : 0;
  return (
    <div className="player">
      <div className="controls row">
        <div className="timer">
          {clock(now)} <span>/</span> <span>{clock(film.duration)}</span>
        </div>
        {active && (
          <span className="currentPhase">
            {active.kind === "travel"
              ? "Leg " + (active.legIndex + 1)
              : active.kind === "intro"
                ? "Intro"
                : active.kind === "overview"
                  ? "Overview"
                  : "Change"}
          </span>
        )}
        <div className="transport">
          <Icon
            title="Previous leg"
            disabled={!readyToPlay}
            onClick={() => {
              const target = film.segments.findLast(
                (s) => s.kind === "travel" && s.first / fps < now - 0.15,
              );
              seek(target ? target.first / fps : 0);
            }}
          >
            <SkipBack />
          </Icon>
          <button
            className="play"
            aria-label={playing ? "Pause" : "Play"}
            disabled={!readyToPlay}
            onClick={toggle}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <Icon
            title="Next leg"
            disabled={!readyToPlay}
            onClick={() =>
              seek(
                (film.segments.find(
                  (s) => s.kind === "travel" && s.first / fps > now,
                ) ?? film.segments.at(-1))!.first / fps,
              )
            }
          >
            <SkipForward />
          </Icon>
        </div>
        <div className="flex gap-2 items-center">
          <button
            className="rate"
            title="Playback speed"
            onClick={() =>
              setPlayback({
                rate:
                  rate === 1 ? 1.5 : rate === 1.5 ? 2 : rate === 2 ? 0.5 : 1,
              })
            }
          >
            {rate}×
          </button>
          <Icon
            title={sound ? "Mute music" : "Enable music"}
            onClick={() => changeOptions({ sound: !sound })}
          >
            {sound ? <Music2 /> : <VolumeX />}
          </Icon>
        </div>
      </div>
      <div className="scrubber">
        <div className="track">
          <div style={{ width: percent + "%" }} />
          {film.segments.length <= 80 &&
            film.segments
              .slice(1)
              .map((s) => (
                <i
                  key={s.first}
                  style={{ left: (100 * s.first) / film.frameCount + "%" }}
                />
              ))}
        </div>
        <div className="chapters" role="group" aria-label="Video chapters">
          {film.segments.map((s) => {
            const { a, b } = film.legs[s.legIndex];
            const Symbol = vehicles[b.mode].icon;
            const label =
              s.kind === "travel"
                ? a.name + " → " + b.name
                : s.kind === "intro"
                  ? "Intro"
                  : s.kind === "transition"
                    ? "Transition at " + a.name
                    : "Overview";
            return (
              <button
                key={s.first}
                type="button"
                disabled={!readyToPlay}
                title={label + " · " + clock(s.first / fps)}
                aria-label={label}
                aria-current={active === s ? "step" : undefined}
                className={s.kind + (active === s ? " current" : "")}
                style={{
                  left: (100 * s.first) / film.frameCount + "%",
                  width: (100 * s.frames) / film.frameCount + "%",
                }}
                onClick={() => seek(s.first / fps)}
              >
                {s.kind === "travel" ? (
                  <>
                    <span>{a.code || a.name}</span>
                    <Symbol size={15} />
                    <span>{b.code || b.name}</span>
                  </>
                ) : (
                  <span>{s.kind === "transition" ? "Transition" : label}</span>
                )}
              </button>
            );
          })}
        </div>
        <input
          aria-label="Timeline"
          type="range"
          min={0}
          step="any"
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              seek(now + (e.key === "ArrowLeft" ? -1 : 1) / fps);
            }
          }}
          max={film.duration || 1}
          value={now}
          disabled={!readyToPlay}
          aria-valuetext={clock(now) + " of " + clock(film.duration)}
          onChange={(e) => seek(+e.target.value)}
        />
        <b className="head" style={{ left: percent + "%" }} />
      </div>
    </div>
  );
}
