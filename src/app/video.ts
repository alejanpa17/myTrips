export const clock = (t: number) => {
  const ms = Math.round(t * 1000);
  return (
    [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
};
export const videoSize = (aspect: string, short: number) => {
  const [x, y] = aspect.split(":").map(Number);
  const even = (n: number) => Math.round(n / 2) * 2;
  return {
    width: even((short * x) / Math.min(x, y)),
    height: even((short * y) / Math.min(x, y)),
  };
};
