import { useEffect, useCallback } from "react";
import { perf } from "@/perf/perf";
import { type Film, geo } from "@/story/timeline";
import { useStore, setPlayback } from "@/state/store";
import { score } from "@/export/audio";
export function usePlayback(film: Film, loading: string, busy: boolean) {
  const playing = useStore((s) => s.playing);
  const rate = useStore((s) => s.rate);
  const sound = useStore((s) => s.trip.options.sound);
  const volume = useStore((s) => s.trip.options.volume);
  const seek = useCallback(
    (n: number) => {
      setPlayback({
        playing: false,
        orbit: undefined,
        time: film.position(n, true).time,
      });
    },
    [film],
  );
  const pick = useCallback(() => {
    const now = film.position(useStore.getState().time).time;
    setPlayback({
      playing: false,
      orbit: { ...geo(film.frame(now).normal), distance: 1.75 },
    });
  }, [film]);
  function toggle() {
    if (loading || busy || !film.duration) return;
    const { time, playing } = useStore.getState();
    setPlayback({
      orbit: undefined,
      time: film.position(time).time >= film.duration ? 0 : time,
      playing: !playing,
    });
  }
  useEffect(() => {
    if (!playing || loading) return;
    let id = 0;
    // Sample the playhead once. Depending on each tick would restart audio and animation.
    const start = performance.now(),
      from = film.position(useStore.getState().time).time;
    function animate(t: number) {
      perf?.tick();
      const elapsed = (Math.max(0, t - start) / 1000) * rate + from;
      if (elapsed >= film.duration) {
        setPlayback({ time: film.duration, playing: false });
      } else {
        setPlayback({ time: elapsed });
        id = requestAnimationFrame(animate);
      }
    }
    id = requestAnimationFrame(animate);
    let audio: AudioContext | undefined;
    if (sound) {
      audio = new AudioContext();
      const source = audio.createBufferSource();
      const scoreStart = perf?.clock();
      source.buffer = score(film.duration, volume);
      if (perf && scoreStart !== undefined) {
        if (perf.scores.length >= 120) perf.scores.shift();
        perf.scores.push(performance.now() - scoreStart);
      }
      source.playbackRate.value = rate;
      source.connect(audio.destination);
      source.start(0, from);
    }
    return () => {
      cancelAnimationFrame(id);
      void audio?.close();
    };
  }, [playing, loading, film, rate, sound, volume]);
  return { seek, pick, toggle };
}
