import { CanvasTexture } from "three";
import { expect, test, vi } from "vitest";
import { TextureCache } from "./overlay";

function texture() {
  const map = new CanvasTexture({ width: 8, height: 8 } as HTMLCanvasElement);
  vi.spyOn(map, "dispose");
  return map;
}

test("GPU textures survive movement and are evicted in least-recently-used order", () => {
  const cache = new TextureCache(128);
  const a = texture(),
    b = texture(),
    c = texture();
  cache.add("Munich", a);
  cache.add("Berlin", b);
  expect(cache.get("Munich")).toBe(a);
  cache.add("Madrid", c);
  cache.trim();
  expect(cache.get("Berlin")).toBeUndefined();
  expect(b.dispose).toHaveBeenCalledOnce();
  expect(cache.get("Madrid")).toBe(c);
  expect(cache.get("Munich")).toBe(a);
  cache.trim(0);
  expect(a.dispose).toHaveBeenCalledOnce();
  expect(c.dispose).toHaveBeenCalledOnce();
  expect(cache.get("Madrid")).toBeUndefined();
});

test("oversized frames can finish drawing before releasing their textures", () => {
  const cache = new TextureCache(1);
  const map = texture();
  cache.add("stats", map);
  expect(cache.get("stats")).toBe(map);
  cache.trim();
  expect(map.dispose).toHaveBeenCalledOnce();
});
