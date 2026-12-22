import {
  readdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  existsSync,
} from "node:fs";
copyFileSync("CREDITS.md", "public/credits.txt");
const modules = JSON.parse(readFileSync("package-lock.json", "utf8")).packages;
const notices = [];
for (const [dir, info] of Object.entries(modules)) {
  // Exclude local tooling workspaces and their links from runtime credits.
  if (
    !dir.startsWith("node_modules/") ||
    info.link ||
    info.dev ||
    !existsSync(dir)
  )
    continue;
  const license = readdirSync(dir).find((n) => /^licen[sc]e(\.\w+)?$/i.test(n));
  notices.push(
    dir +
      " " +
      info.version +
      " " +
      info.license +
      "\n" +
      (license ? readFileSync(dir + "/" + license, "utf8") : ""),
  );
}
writeFileSync("public/third-party.txt", notices.join("\n\n"));
