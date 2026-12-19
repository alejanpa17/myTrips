import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const b = await chromium.launch();
try {
  const page = await b.newPage();
  for (const n of [192, 512]) {
    await page.setContent(
      "<style>body{margin:0}svg{width:" +
        n +
        "px}</style>" +
        readFileSync("public/mark.svg", "utf8"),
    );
    await page
      .locator("svg")
      .screenshot({ omitBackground: true, path: "public/" + n + ".png" });
  }
} finally {
  await b.close();
}
