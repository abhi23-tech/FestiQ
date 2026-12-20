import { chromium } from "playwright";
import fs from "node:fs";
import assert from "node:assert/strict";

const password = fs.readFileSync("../backend/.demo-password", "utf8").trim();
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  baseURL: process.env.CHECK_URL || "http://127.0.0.1:5173",
  viewport: { width: 1440, height: 900 },
});
const errors = [];
ctx.on("page", (p) => {
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error" && !/ERR_INTERNET_DISCONNECTED/.test(e.text()))
      errors.push(e.text());
  });
});

const p = await ctx.newPage(),
  v = await ctx.newPage();
const see = (page, label) =>
  page.getByText(label, { exact: true }).first().waitFor();
const click = (page, label) =>
  page.getByText(label, { exact: true }).first().click();

async function shot(page, name) {
  await page.waitForLoadState("networkidle");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    `Horizontal scroll detected on ${name}`,
  );
  assert(
    await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((r) => /\.(png|jpg)$/.test(r.name))
        .every((r) => r.responseStatus === 200 || r.responseStatus === 304),
    ),
    `Broken PNG detected on ${name}`,
  );
  await page.screenshot({ path: "../docs/screenshots/" + name + ".png" });
}

async function login(name) {
  await v.goto("/login");
  await v.fill("[name=name]", name);
  await v.fill("[name=password]", password);
  await click(v, "Sign in");
}

try {
  await p.goto("/");
  await see(p, "Pizza Palace");
  await p.getByText(process.env.EXPECT_ENV || "SQLite Development").first().waitFor();
  await p.getByText(/Predictive Queue Congestion/i).waitFor();
  await p.getByRole("button", { name: "+15 min" }).click();
  await p.getByText(/Estimated forecast \(\+15 min\)/).waitFor();
  await p.getByRole("button", { name: "Now", exact: true }).click();
  await shot(p, "desktop");
  await p.setViewportSize({ width: 390, height: 844 });
  await shot(p, "mobile");

  await click(p, "Saved");
  await click(p, "Clear filters");
  await p.getByLabel("Save Pizza Palace").click();
  await click(p, "Saved");
  assert.equal(await p.locator("article").count(), 1);
  await click(p, "All");
  await p.fill("input", "    ");
  assert.equal(await p.locator("article").count(), 6);
  await p.fill("input", "none");
  await click(p, "Clear filters");

  await p.addInitScript(() => {
    window.BarcodeDetector = class {};
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          throw Error("denied");
        },
      },
    });
  });
  await p.goto("/stall/invalid");
  await see(p, "We couldn’t find that stall code.");
  await p.goto("/");
  await click(p, "Scan stall QR");
  await see(
    p,
    "Camera unavailable or denied. Use your phone camera or choose a stall.",
  );
  await click(p, "Close");

  // Join Pizza Palace -> P027, 6 ahead, ~15 min wait
  await click(p, "Join queue");
  await see(p, "P027");
  await p.reload();
  await see(p, "6 ahead");
  await see(p, "~15 min wait");
  await p.getByText(/Potential indoor time:/).first().waitFor();
  await shot(p, "ticket");

  // Open Planner -> WarmWindow cocoa break breakdown + Risk + Personalized recs
  await click(p, "View break plan");
  await p.getByText(/Collect cocoa/).waitFor();
  await p.getByText(/Potential indoor time: 6 min/).first().waitFor();
  await p.getByText(/Missed-turn risk:/).first().waitFor();
  await p.getByText(/Personalized Recommendations/i).waitFor();
  await shot(p, "planner");

  // Open Interactive Smart Festival Map (/map)
  await p.goto("/map");
  await p.getByText(/Find warm breaks/).waitFor();
  await p.getByText(/WarmWindow Risk:/).waitFor();
  await p.locator(".leaflet-container").waitFor();
  await p.waitForTimeout(600);
  await shot(p, "map-mobile");
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(450);
  await shot(p, "map-desktop");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/planner");
  await p.getByText(/Collect cocoa/).waitFor();

  // Vendor login -> optimization suggestion (17 -> 8, 9 min reduction)
  await v.goto("/login");
  await shot(v, "login");
  await login("vendor");
  await v.getByText(/Counter optimization suggestion/).waitFor();
  await click(v, "Open second counter");
  await see(v, "Close second counter");
  await shot(v, "vendor");
  await v.setViewportSize({ width: 390, height: 844 });
  await shot(v, "vendor-mobile");
  await v.setViewportSize({ width: 1440, height: 900 });

  // Focus Planner -> ETA 15 -> 8, cocoa withdrawn, Stay nearby with reason
  await p.bringToFront();
  await p.getByText(/15 min → 8 min/).waitFor();
  await p.getByText(/opened another counter/i).waitFor();
  await see(p, "Stay nearby");
  await shot(p, "nearby");

  // Close counter 2 -> cocoa break restored
  await click(v, "Close second counter");
  await see(v, "Open second counter");
  await p.reload();
  await p.getByText(/Collect cocoa/).waitFor();

  // Process P021..P027
  for (let i = 0; i < 7; i++) {
    await click(v, "Call next");
    await see(v, "Start service");
    if (i === 6) {
      await p.reload();
      await see(p, "Return now");
      await shot(p, "called");
    }
    await click(v, "Start service");
    await click(v, "Complete");
    await v.getByText(new RegExp(i + 1 + " completed")).waitFor();
  }
  await v.getByText(/Queue empty/).waitFor();

  // Admin overview -> 7 total served, 1 observed guest, 6 simulated
  await login("admin");
  await see(v, "Pizza Palace");
  assert.match(await v.innerText("body"), /7\s+total served/);
  assert.match(await v.innerText("body"), /Sim:\s*6/);
  assert.match(await v.innerText("body"), /Guest:\s*1/);
  await shot(v, "admin");
  await v.getByRole("button", { name: /^served$/i }).click();
  assert.equal(await v.locator(".barRow b").first().innerText(), "7");
  await v.setViewportSize({ width: 390, height: 844 });
  await shot(v, "admin-mobile");

  // Offline / stale handling
  await ctx.setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.getByText(/Offline or API/).waitFor();
  await ctx.setOffline(false);
  await click(p, "Retry");
  await see(p, "P027 · COMPLETED");

  assert.deepEqual(errors, []);
  console.log("Two-tab WarmWindow demo passed");
} finally {
  console.log(
    errors,
    (await p.innerText("body")).slice(0, 240),
    (await v.innerText("body")).slice(0, 180),
  );
  await browser.close();
}
