// Lane F: the six sample videos on /jobs. Run: node e2e/qa-stress/F-sample-videos.mjs
import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const out = [];
for (const [name, w, h] of [["390", 390, 844], ["1280", 1280, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  await page.goto("https://tryblueprint.io/jobs", { waitUntil: "networkidle" });
  const tabs = ["Pack orders", "Portion meals", "Sequence parts", "Palletize cases", "Move totes", "Feed the sorter"];
  for (let i = 0; i < tabs.length; i++) {
    await page.getByRole("button", { name: tabs[i], exact: true }).or(page.getByRole("tab", { name: tabs[i], exact: true })).first().click();
    await page.waitForTimeout(600);
    const play = page.getByRole("button", { name: /^Play video/ });
    const hasPlay = await play.count();
    let label = null, src = null, text = "";
    if (hasPlay) {
      label = await play.first().getAttribute("aria-label");
      await play.first().scrollIntoViewIfNeeded();
      await play.first().click();
      await page.waitForTimeout(6000);
      src = await page.locator("iframe").first().getAttribute("src").catch(() => null);
      text = await page.frameLocator("iframe").first().locator("body").innerText({ timeout: 3000 }).catch(() => "(frame unreadable)");
    }
    await page.screenshot({ path: `test-results/F/jobs-video-${name}-${i + 1}.png` });
    out.push({ vp: name, tab: tabs[i], hasPlay, label, src: src && src.slice(0, 70), frame: text.slice(0, 100).replace(/\n/g, " | ") });
  }
  out.push({ vp: name, consoleErrors: errs });
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
