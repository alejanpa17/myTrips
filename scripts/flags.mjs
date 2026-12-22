import { chromium } from "playwright";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const names = readdirSync("public/flags")
  .filter((n) => n.endsWith(".svg"))
  .sort();
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage();
  const data = await page.evaluate(
    async (images) => {
      const atlas = document.createElement("canvas");
      atlas.width = 16 * 100;
      atlas.height = Math.ceil(images.length / 16) * 76;
      const ctx = atlas.getContext("2d");
      await Promise.all(
        images.map(async (src, i) => {
          const img = new Image(96, 72);
          img.src = "data:image/svg+xml;base64," + src;
          await img.decode();
          ctx.drawImage(
            img,
            (i % 16) * 100 + 2,
            Math.floor(i / 16) * 76 + 2,
            96,
            72,
          );
        }),
      );
      return atlas.toDataURL().split(",")[1];
    },
    names.map((n) => readFileSync("public/flags/" + n).toString("base64")),
  );
  writeFileSync("public/flags.png", Buffer.from(data, "base64"));
  writeFileSync(
    "src/data/flags.json",
    JSON.stringify(names.map((n) => n.slice(0, -4).toUpperCase())),
  );
} finally {
  await browser.close();
}
