import fs from "node:fs";
import path from "node:path";

const dist = path.resolve("dist");
const html = path.join(dist, "index.html");
const routes = [
  "explore",
  "queue",
  "planner",
  "map",
  "login",
  "vendor",
  "admin",
  "stall/pizza",
  "stall/cocoa",
  "stall/photo",
  "stall/waffles",
  "stall/bonfire",
  "stall/crafts",
];

for (const route of routes) {
  const dir = path.join(dist, route);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(html, path.join(dir, "index.html"));
}
fs.copyFileSync(html, path.join(dist, "404.html"));
console.log(`Generated SPA entry points for ${routes.length} routes + 404.html`);
