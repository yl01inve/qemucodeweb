// Live end-to-end test for the static demo page (works against localhost or the deployed Pages site).
//
//   BASE_URL  e.g. http://127.0.0.1:8100   (or https://<user>.github.io/vs86oc)
//   RELAY_URL e.g. ws://127.0.0.1:9999      (or wss://relay.example/)
//   MOCK_BASE e.g. http://192.168.127.254:8080/v1
//   MODEL     e.g. local/mock
//   OUT / SHOT   evidence paths
//
// Performs: boot -> shell -> opencode --version -> opencode model call via the mock.
import puppeteer from "puppeteer";
import fs from "node:fs";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:8100";
const RELAY_URL = process.env.RELAY_URL || "ws://127.0.0.1:9999";
const MOCK_BASE = process.env.MOCK_BASE || "http://192.168.127.254:8080/v1";
const MODEL = process.env.MODEL || "local/mock";
const NETMODE = process.env.NETMODE || "relay";
const EXPECT = process.env.EXPECT || "MOCK_OK";
const OUT = process.env.OUT || "e2e-serial.txt";
import path from "node:path";
const SHOT = process.env.SHOT || "e2e-screenshot.png";
const BOOT_MS = Number(process.env.BOOT_MS || 240000);
const CMD_MS = Number(process.env.CMD_MS || 420000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const url = BASE_URL.replace(/\/$/, "") + "/?netmode=" + NETMODE
  + "&relay=" + encodeURIComponent(RELAY_URL)
  + "&autoboot=1";

console.log("[e2e] url =", url);
const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
         "--no-zygote", "--enable-features=SharedArrayBuffer", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
page.on("console", (m) => { const t = m.text(); if (!/favicon/.test(t)) console.log("[browser." + m.type() + "]", t); });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });

const serial = () => page.evaluate(() => window.__serial || "").catch(() => "");
const send = (s) => page.evaluate((x) => window.__send(x), s);
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\x1b\][^\x07]*\x07/g, "").replace(/\r/g, "");
const lastLine = (s) => { const a = strip(s).split("\n"); return a[a.length - 1] || ""; };
const isPrompt = (s) => { const l = lastLine(s); return l.length > 0 && l.length <= 80 && /[#$]\s*$/.test(l) && !/^\s*\[/.test(l); };

let shown = 0;
function pump(s) { if (s.length > shown) { process.stdout.write(s.slice(shown)); shown = s.length; } }

async function waitFor(re, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await serial();
    pump(s);
    const ok = (typeof re === "function") ? re(s) : re.test(strip(s));
    if (ok) return true;
    const err = await page.evaluate(() => window.__error || "").catch(() => "");
    if (err) { console.log("\n[e2e] module error:", err); return false; }
    await sleep(1500);
  }
  console.log("\n[e2e] TIMEOUT waiting for " + (label || re));
  return false;
}

async function cmd(c, re, timeoutMs, label) {
  console.log("\n[e2e] $ " + c);
  await send(c + "\r");
  return waitFor(re, timeoutMs, label || c);
}

let pass = false;
try {
  if (!(await waitFor(isPromptMatch, BOOT_MS, "shell prompt"))) throw new Error("no shell");
  console.log("\n[e2e] shell ready");
  await cmd("export HOME=/root", /#\s*$/, 60000, "home");
  // Deterministically write the provider config from the test (do not race the page).
  const cfg = {
    "$schema": "https://opencode.ai/config.json",
    "provider": {
      "local": {
        "npm": "@ai-sdk/openai-compatible",
        "name": "Local (mock)",
        "options": { "baseURL": MOCK_BASE, "apiKey": "sk-mock" },
        "models": { "mock": { "name": "mock" } },
      },
    },
  };
  const b64 = Buffer.from(JSON.stringify(cfg)).toString("base64");
  await send("mkdir -p /root/.config/opencode && echo " + b64
    + " | base64 -d > /root/.config/opencode/opencode.json"
    + " && export OPENAI_API_KEY=sk-mock"
    + " && test -f /root/.config/opencode/opencode.json && echo CONFIG_OK\r");
  await waitFor(/CONFIG_OK/, 120000, "config write");
  const ver = await cmd("opencode --version", /opencode v?\d+\.\d+\.\d+/, CMD_MS, "version");
  console.log("\n[e2e] version ok =", ver);
  // Real model call through the relay + local mock.
  await send("opencode --print-logs --standalone run -m " + MODEL + " \"hello from the browser VM\"\r");
  pass = await waitFor(new RegExp(EXPECT), CMD_MS, "mock completion");
} catch (e) {
  console.log("[e2e] exception:", e && e.stack || e);
}

try {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.mkdirSync(path.dirname(SHOT), { recursive: true });
} catch (e) {}
try { await page.screenshot({ path: SHOT, fullPage: false }); console.log("[e2e] screenshot -> " + SHOT); } catch (e) {}
fs.writeFileSync(OUT, await serial());
console.log("[e2e] serial -> " + OUT);
console.log(pass ? "[e2e] RESULT: PASS" : "[e2e] RESULT: FAIL");
await browser.close();
process.exit(pass ? 0 : 1);

function isPromptMatch(s) {
  return isPrompt(s) && s.length > 1200;
}
