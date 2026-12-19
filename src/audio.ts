// An original eight-bar repeating score. Use sample positions for preview and export.
export function score(duration: number, volume: number) {
  const rate = 44100;
  const audio = new AudioBuffer({
    numberOfChannels: 1,
    length: Math.ceil(duration * rate),
    sampleRate: rate,
  });
  const pcm = audio.getChannelData(0);
  const chords = [
    [50, 57, 61, 64],
    [45, 52, 57, 61],
    [52, 59, 62, 66],
    [47, 54, 59, 62],
  ];
  const tau = 2 * Math.PI;
  for (let beat = 0; beat * 0.375 < duration; beat++) {
    const chord = chords[Math.floor(beat / 8) % 4];
    const f =
      440 * 2 ** ((chord[[0, 2, 1, 3, 2, 1, 3, 2][beat % 8]] - 69) / 12);
    const start = Math.floor(beat * 0.375 * rate);
    for (let i = 0; i < rate * 1.65 && start + i < pcm.length; i++) {
      const t = i / rate,
        x = tau * f * t;
      const env =
        Math.min(t * 70, 1) *
        Math.exp(-3.1 * t) *
        Math.min(1, (duration - (start + i) / rate) * 1.6);
      pcm[start + i] +=
        volume *
        env *
        (0.27 * Math.sin(x) +
          0.11 * Math.sin(2.002 * x) +
          0.06 * Math.sin(3 * x));
    }
  }
  return audio;
}
