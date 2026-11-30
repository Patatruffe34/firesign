// Dev helper: log in as owner and screenshot a page. Usage: node e2e/peek.mjs <path> <out.png>
import { chromium } from "@playwright/test";
const [, , path = "/", out = "peek.png"] = process.argv;
const browser = await chromium.launch({ channel: "chrome" }); // uses the installed Google Chrome
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const logs = [];
page.on("console", (m) => m.type() === "error" && logs.push(m.text()));
page.on("pageerror", (e) => logs.push("PAGEERROR " + e.message));
await page.goto("http://localhost:5180/login");
await page.getByRole("button", { name: "Entrer" }).click();
await page.waitForURL("http://localhost:5180/");
await page.goto("http://localhost:5180" + path);
await page.waitForTimeout(3500);
await page.screenshot({ path: out });
console.log(JSON.stringify({ pages: await page.locator("[data-page]").count(), logs: logs.slice(0, 5) }));
await browser.close();
