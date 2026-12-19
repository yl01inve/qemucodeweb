// Step-by-step screenshot capture for the deployed qemucodeweb demo.
// Drives the LIVE page, waits until each step is REALLY reached (serial/status),
// then saves a PNG + caption. Aborts (no screenshot) if a step is not verified.
//
//   node boottest/capture-steps.mjs
//
// Env: BASE_URL (default live demo), RELAY_URL (default local self-signed wss),
//      STEP_DIR (output dir)
import puppeteer from "puppeteer";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.BASE_URL || "https://yl01inve.github.io/qemucodeweb/demo";
const RELAY_URL = process.env.RELAY_URL || "wss://127.0.0.1:8443";
const STEP_DIR = process.env.STEP_DIR || "demo-evidence/steps";
const sslip = "http://192.168.127.254:8080/v1";
const mockBase = sslip;
fs.mkdirSync(STEP_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\x1b\][^\x07]*\x07/g, "").replace(/\x1b[()][A-Z0-9]/g, "").replace(/\r/g, "");
const lastLine = (s) => { const a = strip(s).split("\n"); return a[a.length - 1] || ""; };
const isPrompt = (s) => { const l = lastLine(s); return l.length > 0 && l.length <= 80 && /[#$]\s*$/.test(l) && !/^\s*\[/.test(l); };

const captions = [];
function record(file, step, caption, source, verified) {
  captions.push({ file, step, caption, source, verified });
  console.log(`[step] ${step.padEnd(24)} -> ${file} (${source})`);
}

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
         "--no-zygote", "--enable-features=SharedArrayBuffer", "--window-size=1600,1000",
         "--ignore-certificate-errors",
         "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1.5 });
page.on("console", (m) => { const t = m.text(); if (/websocket|ERR_|Failed to fetch/i.test(t)) console.log("[browser]", t); });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));

const getSerial = () => page.evaluate(() => window.__serial || "").catch(() => "");
const getStatus = () => page.evaluate(() => (document.getElementById("status") || {}).textContent || "").catch(() => "");
const send = (s) => page.evaluate((x) => window.__send(x), s).catch(() => {});

async function waitSerial(re, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await getSerial();
    if (re.test(strip(s))) return s;
    await sleep(400);
  }
  throw new Error("timeout waiting for serial: " + label);
}
async function waitPrompt(timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (isPrompt(await getSerial())) return true;
    await sleep(400);
  }
  throw new Error("timeout waiting for prompt: " + label);
}
async function waitStatus(re, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await getStatus();
    if (re.test(s)) return s;
    await sleep(150);
  }
  throw new Error("timeout waiting for status: " + label);
}
async function shot(name, fullPage = false) {
  const p = path.join(STEP_DIR, name);
  await page.screenshot({ path: p, fullPage });
  return fs.statSync(p).size;
}

async function main() {
  const url = BASE_URL.replace(/\/$/, "") + "/?netmode=relay&relay=" + encodeURIComponent(RELAY_URL) + "&autoboot=0";
  console.log("[capture] url =", url);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });

  // Wait for the COI service worker reload to settle (best effort).
  for (let i = 0; i < 40; i++) {
    const iso = await page.evaluate(() => window.crossOriginIsolated === true).catch(() => false);
    if (iso) break;
    await sleep(500);
  }
  await page.waitForSelector("#boot", { timeout: 30000 });
  await sleep(1500);

  // 01 — page loaded, before boot
  await shot("01-open.png");
  record("01-open.png", "01 開啟頁面", "頁面載入、未開機。", "LIVE Pages", true);

  // click Boot
  await page.click("#boot");
  // 02 — download progress
  await waitStatus(/downloading (disk|initramfs)/i, 120000, "download progress");
  await sleep(400);
  await shot("02-download-progress.png");
  record("02-download-progress.png", "02 下載映像", "下載 313 MiB rootfs 分塊。", "LIVE Pages", true);

  // 03 — boot log
  await waitSerial(/SeaBIOS|Linux version 6\.12/, 900000, "boot log");
  await sleep(1500);
  await shot("03-boot.png");
  record("03-boot.png", "03 開機記錄", "SeaBIOS + Linux kernel 開機。", "LIVE Pages", true);

  // 04 — shell
  await waitSerial(/qemu-wasm guest ready/, 900000, "guest banner");
  await waitPrompt(300000, "shell prompt");
  await sleep(400);
  await shot("04-shell.png");
  record("04-shell.png", "04 Guest Shell", "進入 root shell（無需登入）。", "LIVE Pages", true);

  // prep shell env
  await send("export HOME=/root\r");
  await waitPrompt(60000, "home export");
  await send("export BUN_JSC_useFTLJIT=0 BUN_JSC_useDFGJIT=0\r");
  await waitPrompt(60000, "jit env");

  // 05 — opencode --version
  await send("opencode --version\r");
  const vser = await waitSerial(/opencode v\d+\.\d+\.\d+/, 600000, "opencode version");
  const verMatch = strip(vser).match(/opencode v\d+\.\d+\.\d+/);
  await sleep(300);
  await shot("05-opencode-version.png");
  record("05-opencode-version.png", "05 opencode --version", verMatch ? verMatch[0] : "opencode --version", "LIVE Pages (no relay needed)", true);
  await waitPrompt(300000, "prompt after version");

  // 06 — opencode --help (first screen)
  await send("opencode --help\r");
  await waitSerial(/OpenCode command line interface|USAGE/, 300000, "opencode help");
  await sleep(300);
  await shot("06-opencode-help.png");
  record("06-opencode-help.png", "06 opencode --help", "顯示 CLI 說明第一頁。", "LIVE Pages (no relay needed)", true);
  await waitPrompt(300000, "prompt after help");

  // 07 — guest network healthy (needs relay + mock)
  await send("ip -o addr show eth0; ip route; echo GW_PING; ping -c1 -W2 192.168.127.1; "
    + "echo MOCK_GET; wget -q -O - http://192.168.127.254:8080/v1/models | head -c 200; echo DONE_NET\r");
  await waitSerial(/DONE_NET/, 240000, "net diagnostics");
  await waitSerial(/"object":"list"/, 120000, "mock model list");
  await sleep(300);
  await shot("07-network.png");
  record("07-network.png", "07 Guest 網路", "eth0 192.168.127.3、default via .1、mock /v1/models 回傳 JSON。", "LIVE Pages + local wss relay", true);
  await waitPrompt(120000, "prompt after net");

  // 08 — real opencode run (relay + local mock)
  const cfg = {
    "$schema": "https://opencode.ai/config.json",
    "provider": { "local": { "npm": "@ai-sdk/openai-compatible", "name": "Local (mock)",
      "options": { "baseURL": mockBase, "apiKey": "sk-mock" },
      "models": { "mock": { "name": "mock" } } } },
  };
  const b64 = Buffer.from(JSON.stringify(cfg)).toString("base64");
  await send("mkdir -p /root/.config/opencode && echo " + b64 + " | base64 -d > /root/.config/opencode/opencode.json && export OPENAI_API_KEY=sk-mock && echo CONFIG_OK\r");
  await waitSerial(/CONFIG_OK/, 120000, "config write");
  await waitPrompt(120000, "prompt after config");
  await send("opencode --print-logs --standalone run -m local/mock \"hello from the browser VM\"\r");
  await waitSerial(/MOCK_OK/, 1500000, "MOCK_OK model completion");
  await sleep(500);
  await shot("08-opencode-run.png");
  record("08-opencode-run.png", "08 opencode run", "真實模型回覆 MOCK_OK（經 relay + 本機 mock）。", "LIVE Pages + local wss relay + local mock", true);

  // 09 — full page
  await page.evaluate(() => { const t = document.getElementById("terminal"); if (t) window.scrollTo(0, 0); });
  await shot("09-fullpage.png", true);
  record("09-fullpage.png", "09 全頁截圖", "demo 頁面完整截圖。", "LIVE Pages + local wss relay", true);

  fs.writeFileSync(path.join(STEP_DIR, "captions.json"), JSON.stringify(captions, null, 2));
  console.log("\n[capture] RESULT: PASS — all steps captured");
}
try {
  await main();
  process.exit(0);
} catch (e) {
  console.error("\n[capture] FAILED:", e && e.stack || e);
  try { fs.writeFileSync(path.join(STEP_DIR, "captions.json"), JSON.stringify(captions, null, 2)); } catch (x) {}
  process.exit(1);
}
