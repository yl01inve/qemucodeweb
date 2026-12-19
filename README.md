# qemucodeweb — 在瀏覽器裡跑 opencode 的完整教學（qemu-wasm）

> **名稱由來：`qemucodeweb` = QEMU + opencode + web。**
>
> 一個 **純靜態** GitHub Pages 網站：在瀏覽器裡用 WebAssembly 開機一台
> **x86_64 的 minimal Alpine Linux**，並且在裡面執行
> [opencode](https://opencode.ai)。不需安裝、不需後端；CPU、磁碟、kernel
> 全部以 WebAssembly 執行。

---

## 實機操作步驟（含截圖）

以下步驟全部在**真實瀏覽器**中操作，截圖取自實際執行結果。線上 Demo：
**<https://yl01inve.github.io/qemucodeweb/demo/>**。所有指令都在 guest 的 root shell 輸入。

> **網路說明**：步驟 1–6（開機、進入 shell、`opencode --version`、`opencode --help`）
> **不需要任何 relay**；步驟 7（guest 上網）與步驟 8（真正呼叫模型）需要一個
> `wss://` relay（本頁示範自架的 `c2w-net`，https 頁面必須用 `wss://`）以及一個
> OpenAI-compatible mock。靜態頁面本身無法直接開 raw TCP，詳見第 3 節。

### 1. 開啟頁面（尚未開機）
![開啟頁面](./docs/screenshots/01-open.png)

打開 Demo 網址後會看到控制列（Network / Relay / API key / Base URL / Model）與黑色
終端機，底部狀態列顯示 `idle`。按 **Boot** 開始。

### 2. 下載映像（313 MiB，分成 6 塊）
![下載映像](./docs/screenshots/02-download-progress.png)

頁面依 `images/rootfs.parts.json` 下載 `rootfs.img.part00…05`，底部顯示
「downloading disk X / 313 MiB」。首次約 313 MiB，之後靠瀏覽器 HTTP 快取。

### 3. 開機（SeaBIOS + Linux kernel）
![開機記錄](./docs/screenshots/03-boot.png)

下載完成後 QEMU 啟動，終端機開始滾動 SeaBIOS 與
`Linux version 6.12.43-0-virt` 的開機記錄；`EXT4-fs (vda)` 代表磁碟掛載成功。

### 4. 進入 Guest root shell
![Guest Shell](./docs/screenshots/04-shell.png)

開完機會看到 banner 與 `/ #` 提示字元：
```
 qemu-wasm guest ready (minimal rootfs)
 Try:  opencode --version
```
這是 root shell，**不需要帳號密碼**。

### 5. `opencode --version`
![opencode version](./docs/screenshots/05-opencode-version.png)

在 guest 輸入：
```sh
export HOME=/root
opencode --version
```
應輸出 `opencode v2.6.4`。這證明 opencode 的 x86-64 Bun runtime 真的能在
SSE4.2 + POPCNT 的 wasm CPU 上執行（**此步不需要 relay**）。

### 6. `opencode --help`
![opencode help](./docs/screenshots/06-opencode-help.png)

輸入 `opencode --help`，會列出 CLI 說明與子命令（`run`、`auth`、`serve`…）。
能印出說明即代表 CLI 完整可用（**此步不需要 relay**）。

### 7. Guest 網路（relay + mock）
![Guest 網路](./docs/screenshots/07-network.png)

先在 host（與 mock 同一台）啟動 relay 與 mock：
```sh
node e2e/mock-openai.mjs                 # 127.0.0.1:8080
c2w-net --listen-ws 127.0.0.1:9999       # ws:// relay；https 頁面需 wss://
```
頁面的 Relay 欄填入 relay 位址。接著在 guest 輸入：
```sh
ip -o addr show eth0        # inet 192.168.127.3/24
ip route                    # default via 192.168.127.1
wget -q -O - http://192.168.127.254:8080/v1/models
```
`192.168.127.254` 對應到 relay 主機的 loopback，因此會看到 mock 回傳的
`{"object":"list","data":[{"id":"mock",...}]}` JSON，證明 guest 網路通。

### 8. 真正呼叫模型：`opencode run` → `MOCK_OK`
![opencode run](./docs/screenshots/08-opencode-run.png)

provider 設定寫入 `/root/.config/opencode/opencode.json`（頁面的 API key / Base URL /
Model 欄位也會自動注入），然後：
```sh
opencode --print-logs --standalone run -m local/mock "hello from the browser VM"
# MOCK_OK: hello from the local mock model
```
看到 `MOCK_OK` 就代表 relay → mock → opencode 的模型呼叫端到端成功。

### 9. 全頁截圖
![全頁截圖](./docs/screenshots/09-fullpage.png)

完整頁面（控制列 + 終端機）。截圖由 `demo/capture-steps.mjs` 產生，
每一步都會先驗證真的到達（檢查 serial）才存圖。

---

## 1. 總覽

### 1.1 這是什麼

`qemucodeweb` 是一頁靜態網頁，它把三件事拼在一起：

1. **qemu-wasm**：把 QEMU 8.2 編成 WebAssembly，在瀏覽器裡模擬一整台 PC。
2. **minimal Alpine Linux（313 MiB）**：親手打造的最小 x86_64 rootfs，只裝了
   `libstdc++`、`libgcc`、`ca-certificates`（加上 busybox/musl 與核心模組）。
3. **opencode**：`@opencode/cli-linux-x64-musl-2.6.4`，在 guest 內以 Bun
   runtime 執行。

### 1.2 線上 Demo

**<https://yl01inve.github.io/qemucodeweb/demo/>**

開啟後按 **Boot**，約 40–60 秒會出現 guest shell，接著可以輸入：

```sh
opencode --version
opencode --help
```

若要讓 opencode 真的呼叫模型 API，需要一個 **WebSocket relay**（見第 3 節）；
靜態頁面本身無法直接開 raw TCP socket。

### 1.3 為什麼是 qemu-wasm，而不是 v86？

| | v86 | qemu-wasm（本專案） |
|---|---|---|
| 模擬架構 | **只有 32-bit x86**（i386） | **x86_64** |
| SSE4.2 / POPCNT | 不支援 | `-cpu max` 提供 `sse4_2`、`popcnt` |
| 能否跑 opencode | **不能** | **可以** |

opencode 的 runtime 是 **Bun**，其發佈的執行檔是 **x86-64**，而且 Bun 的
allocator（mimalloc）與部分程式路徑會用到 **SSE4.2 與 POPCNT** 指令。
v86 只模擬 32-bit CPU、沒有這些指令，所以 opencode 根本無法在 v86 內啟動。
因此我們必須用 **x86_64 + `-cpu max`** 的 qemu-wasm。

### 1.4 系統架構

```
┌──────────────────────────────────────────────────────────────┐
│  Browser (static page, COOP/COEP via coi-serviceworker.js)   │
│                                                              │
│  index.html                                                  │
│    ├─ xterm.js / xterm-pty  ── 終端機                    │
│    ├─ 下載 6 個 rootfs chunk → 在記憶體中拼成 /rootfs.img   │
│    └─ engine/out.js  (Emscripten ES6 glue)                  │
│         └─ engine/qemu-system-x86_64.wasm  (QEMU 8.2, fixed)│
│              ├─ kernel: vmlinuz-virt 6.12.43                │
│              ├─ initrd: Alpine boot-initramfs               │
│              ├─ disk:   rootfs-min.img (ext4, 313 MiB)      │
│              └─ net:    virtio-net ─► WebSocket relay        │
└──────────────────────────────────────────────────────────────┘
                                   │ ws(s)://
                                   ▼
                        ┌───────────────────────┐
                        │ c2w-net (gvisor stack)│  ← 使用者自架
                        │ guest 172/192.168.127 │
                        └───────────────────────┘
                                   │ raw TCP / TLS
                                   ▼
                          LLM provider API
```

### 1.5 資料流

1. **開機載入**：頁面讀 `images/rootfs.parts.json`，依序 GET
   `rootfs.img.part00..05`，把 328,204,288 bytes 寫入 Emscripten 的 MEMFS
   `/rootfs.img`（不使用 HTTP Range）。
2. **QEMU 啟動**：`engine/out.js` 初始化 wasm module，QEMU 以
   `-cpu max`、`-m 1024M` 開機，kernel 為 `vmlinuz-virt`。
3. **guest /init**：Alpine boot initramfs 載入 `virtio_blk`/`ext4`，掛載
   `/dev/vda` 為 `/sysroot` 並 `switch_root`；我們的 `/sbin/init` 接手，
   mount `proc/sys/devtmpfs`、`modprobe virtio_net`、設定網路，最後
   `exec /bin/sh` 進入 root shell。
4. **終端 I/O**：guest 的 `ttyS0` ↔ xterm.js；頁面用 `window.__serial` /
   `window.__send` 供自動化測試讀寫。
5. **網路（relay 模式）**：guest 的 `virtio-net` 走
   `-netdev socket,connect=localhost:9999`，QEMU 的 `Module.websocket`
   把它接到 relay 的 `ws(s)://`；relay 用 gvisor 提供真實 TCP/TLS。
6. **opencode 呼叫模型**：guest 內的 opencode 讀
   `/root/.config/opencode/opencode.json` 的 provider 設定，透過 relay
   發 HTTPS 請求到 provider。

---

## 2. 從零打造最小 Alpine Linux 映像（minimal rootfs）

本節以 host 是 **x86_64 Linux** 為前提（可直接 `chroot`，不需 qemu-user）。
所有指令都在專案工作目錄下執行。

### 2.1 取得 Alpine 3.22.8 minirootfs

```sh
mkdir -p alpine && cd alpine
curl -LO https://dl-cdn.alpinelinux.org/alpine/v3.22/releases/x86_64/alpine-minirootfs-3.22.8-x86_64.tar.gz
mkdir -p rootfs-min
tar -xzf alpine-minirootfs-3.22.8-x86_64.tar.gz -C rootfs-min
```

minirootfs 內只有 alpine-baselayout、busybox、musl、apk-tools 等最基本內容。

### 2.2 只安裝真正需要的套件

讓 chroot 內能用網路，先放入 DNS 設定，再 `apk add`：

```sh
cp /etc/resolv.conf rootfs-min/etc/resolv.conf
chroot rootfs-min /bin/sh -c '
  apk update
  apk add --no-cache libstdc++ libgcc ca-certificates
'
```

刻意**不裝**：openrc、alpine-base、agetty、alpine-conf、curl、openssl、login 等。
最後 `/etc/apk/world` 只有：

```
alpine-baselayout
alpine-keys
alpine-release
apk-tools
busybox
ca-certificates
libc-utils
libgcc
libstdc++
```

各套件用途：

| 套件 | 為什麼需要 |
|---|---|
| `libstdc++` | opencode 的 Bun runtime 連結 `libstdc++.so.6` |
| `libgcc` | `libgcc_s.so.1`，C++ unwinder |
| `ca-certificates` | `/etc/ssl/certs/ca-certificates.crt`，HTTPS 信任根 |
| `busybox` / `musl` | shell（`/bin/sh`）、`mount`、`ip`、`modprobe`、`mdev`、`base64` 等 |

### 2.3 手寫 `/init` 當 PID1

**重要陷阱**：Alpine 的 boot initramfs 內 `/init` 是硬寫死的，最後一行是
`exec switch_root /sysroot /sbin/init`，所以核心命令列的 `init=` 會被忽略。
要讓自訂 init 生效，**必須把腳本放在 `/sbin/init`**（同時複製一份到 `/init`）。

`rootfs-min/sbin/init`（與 `rootfs-min/init` 相同）：

```sh
#!/bin/sh
# Minimal PID1: mount pseudo-fs, load virtio-net, configure networking, drop to root shell.
PATH=/usr/local/bin:/usr/bin:/bin:/sbin:/usr/sbin
export PATH HOME=/root TERM=xterm

/bin/busybox mount -t proc     proc     /proc   2>/dev/null
/bin/busybox mount -t sysfs    sysfs    /sys    2>/dev/null
/bin/busybox mount -t devtmpfs devtmpfs /dev    2>/dev/null
/bin/busybox mkdir -p /dev/pts /dev/shm /run /tmp
/bin/busybox mount -t devpts devpts /dev/pts 2>/dev/null
/bin/busybox mount -t tmpfs  tmpfs  /dev/shm 2>/dev/null
/bin/busybox mount -t tmpfs  tmpfs  /run     2>/dev/null
/bin/busybox mdev -s 2>/dev/null
[ -e /dev/console ] || /bin/busybox mknod /dev/console c 5 1 2>/dev/null
[ -e /dev/null ]    || /bin/busybox mknod /dev/null    c 1 3 2>/dev/null

/bin/busybox modprobe virtio_net 2>/dev/null
/bin/busybox ip link set lo up 2>/dev/null
/bin/busybox ip addr add 127.0.0.1/8 dev lo 2>/dev/null
/bin/busybox ip link set eth0 up 2>/dev/null
/bin/busybox ip addr add 192.168.127.3/24 dev eth0 2>/dev/null
/bin/busybox ip route add default via 192.168.127.1 2>/dev/null
printf 'nameserver 192.168.127.1\n' > /etc/resolv.conf

printf '\n========================================\n'
printf ' qemu-wasm guest ready (minimal rootfs)\n'
printf ' Try:  opencode --version\n'
printf '========================================\n\n'
exec /bin/sh
```

重點：

* `lo` 一定要拉起來，否則 opencode 的 standalone server 會失敗：
  `ServeError: EADDRNOTAVAIL: address not available, listen`。
* `eth0` 使用固定 IP `192.168.127.3/24`，gateway/DNS 為 `192.168.127.1`
  （容器網路的慣例，見第 3 節）。
* 不需要 login/getty，直接 `exec /bin/sh` 就是 root shell。

### 2.4 從 boot initramfs 取核心模組

核心模組必須與 boot 用的 kernel（`6.12.43-0-virt`）版本一致，最簡單就是從
Alpine 的 boot initramfs 內複製：

```sh
mkdir -p boot-initramfs
cd boot-initramfs
zcat ../qemucodeweb-repo/demo/images/boot-initramfs.cpio.gz | cpio -idm
cp -a lib/modules/6.12.43-0-virt ../alpine/rootfs-min/lib/modules/
cp -a lib/modules/6.12.43-0-virt/modules.dep ../alpine/rootfs-min/lib/modules/6.12.43-0-virt/ 2>/dev/null || true
```

`modprobe virtio_net` 需要 `modules.dep`；若 initramfs 沒帶，可在 chroot 內用
busybox 的 `depmod -a 6.12.43-0-virt` 產生。

### 2.5 安裝 opencode（CLI, musl, v2.6.4）

```sh
cd alpine/rootfs-min
curl -LO https://registry.npmjs.org/@opencode/cli-linux-x64-musl/-/cli-linux-x64-musl-2.6.4.tgz
tar -xzf cli-linux-x64-musl-2.6.4.tgz
install -m 0755 package/bin/opencode usr/local/bin/opencode
```

* 執行檔約 **269,292,968 bytes**，本身就是 Bun 打包後的單一 binary。
* **千萬不要 `strip`**：strip 會破壞 Bun bundle，執行時只會印出 Bun 版本而非
  opencode。
* musl 版需要的動態函式庫 `libc.musl-x86_64.so.1` 與 `libstdc++.so.6` 已在
  2.2 節安裝。

驗證（可選，需 qemu-user 或直接開機）：

```sh
chroot alpine/rootfs-min /usr/local/bin/opencode --version
# opencode v2.6.4
```

### 2.6 用 `mke2fs -d` 打包 ext4（313 MiB）

不需要 loop mount，`mke2fs` 的 `-d` 可以直接把目錄內容塞進 image：

```sh
# 清掉 chroot 殘留（可選）
rm -rf alpine/rootfs-min/proc/* alpine/rootfs-min/sys/* alpine/rootfs-min/tmp/*
# 產生 ext4
mke2fs -t ext4 -d alpine/rootfs-min -b 4096 -m 0 alpine/rootfs-min.img 313M
ls -l alpine/rootfs-min.img
# 328204288 bytes (313 MiB)
```

這個 image 就是 demo 頁面下載、在 MEMFS 中拼回的 `/rootfs.img`，以
`-drive file=/rootfs.img,format=raw,if=virtio` 掛給 guest。

### 2.7 取得 ctpop 修正版 qemu-wasm 引擎

#### 為什麼 stock qemu-wasm 是壞的

QEMU 的 wasm32 TCG backend 把 guest 的 `POPCNT` 指令編錯了。在
`tcg/wasm32/tcg-target.c.inc` 中：

```c
case INDEX_op_ctpop_i32:
-    tcg_out_ctpop_i32(s, opc, args[1], args[2]);   // 錯：寫進來源、讀不存在的運算元
+    tcg_out_ctpop_i32(s, opc, args[0], args[1]);   // 對：輸出 args[0]，輸入 args[1]
```

（`ctpop_i64` 同理。）後果：guest 每次執行 `POPCNT` 都拿到舊的 register 值。
Alpine kernel 在 genetlink 路徑直接 panic：

```
Kernel panic - not syncing: GENL: Cannot register controller: -22
```

Bun 的 allocator（mimalloc）也依賴 POPCNT，所以就算 kernel 過了也跑不動。
上游 `ktock/qemu-wasm` issues **#52**（open）、PR **#53**（closed 未合併）、
**#54**（open）；截至撰寫時 master 仍有此 bug，且沒有官方重建的 artifact。

修正 patch（`demo/source/0004-wasm-tcg-pass-ctpop-the-right-operands.patch`）：

```diff
--- a/tcg/wasm32/tcg-target.c.inc
+++ b/tcg/wasm32/tcg-target.c.inc
@@ -3688,10 +3688,10 @@
         tcg_out_not(s, opc, args[0], args[1]);
         break;
     case INDEX_op_ctpop_i32:
-        tcg_out_ctpop_i32(s, opc, args[1], args[2]);
+        tcg_out_ctpop_i32(s, opc, args[0], args[1]);
         break;
     case INDEX_op_ctpop_i64:
-        tcg_out_ctpop_i64(s, opc, args[1], args[2]);
+        tcg_out_ctpop_i64(s, opc, args[0], args[1]);
         break;
     case INDEX_op_add2_i32:
     case INDEX_op_add2_i64:
```

#### 我們使用的 prebuilt 引擎

我們沒有自己 build QEMU，而是使用已套用此修正的第三方 prebuilt：

* 來源：**`fzakaria/trynix`** 的 `vendor/qemu-wasm`（MIT wrapper）。
* 基底：`ktock/qemu-wasm` @ `0ef7b4e2814b231705d8371dd7997f5b72e70baf`
  （QEMU 8.2.0）。
* 額外 patch：`0001..0009`，其中 `0004` 就是 ctpop 修正。
* 下載：`https://trynix.dev/qemu/qemu-system-x86_64.wasm?v=8e0f4f173528`
  （以及 `out.js`、`qemu-system-x86_64.worker.js`）。

取得後放進 `demo/engine/`：

```sh
mkdir -p qemucodeweb-repo/demo/engine
curl -Lo qemucodeweb-repo/demo/engine/qemu-system-x86_64.wasm \
  'https://trynix.dev/qemu/qemu-system-x86_64.wasm?v=8e0f4f173528'
curl -Lo qemucodeweb-repo/demo/engine/out.js \
  'https://trynix.dev/qemu/out.js?v=8e0f4f173528'
curl -Lo qemucodeweb-repo/demo/engine/qemu-system-x86_64.worker.js \
  'https://trynix.dev/qemu/qemu-system-x86_64.worker.js?v=8e0f4f173528'
sha256sum qemucodeweb-repo/demo/engine/qemu-system-x86_64.wasm | cut -c1-12
# 8e0f4f173528
```

檔案大小／雜湊前綴：

| 檔案 | bytes | sha256(前 12) |
|---|---:|---|
| `qemu-system-x86_64.wasm` | 13,190,893 | `8e0f4f173528` |
| `out.js` | 229,599 | `64ba604a4ad0` |
| `qemu-system-x86_64.worker.js` | 6,000 | `8efab02a9cb5` |

> **GPL 合規**：`qemu-system-x86_64.wasm` 是 GPL-2.0 的 QEMU 二進位。對應源碼、
> 基底 commit 與所有 patch 的說明放在 `demo/source/BUILD-NOTES.md`，patch 放在
> `demo/source/0004-wasm-tcg-pass-ctpop-the-right-operands.patch`。若你要再散布
> 這個 wasm，請保留 `THIRD-PARTY.md` 與來源連結。

---

## 3. 上線到 GitHub Pages 與網路

### 3.1 映像分塊與 manifest

GitHub 對單一檔案有 **100 MiB 硬上限**，而 disk image 有 313 MiB，所以必須切割：

```sh
cd qemucodeweb-repo/demo/images
split -b 60M --numeric-suffixes=0 --suffix-length=2 \
  ../../../alpine/rootfs-min.img rootfs.img.part
ls -l rootfs.img.part*
# part00..part04 各 62914560 B，part05 為 13631488 B
```

產生 `rootfs.parts.json`（頁面用它知道總大小與順序）：

```json
{ "size": 328204288, "parts": [
  {"name":"rootfs.img.part00","size":62914560},
  {"name":"rootfs.img.part01","size":62914560},
  {"name":"rootfs.img.part02","size":62914560},
  {"name":"rootfs.img.part03","size":62914560},
  {"name":"rootfs.img.part04","size":62914560},
  {"name":"rootfs.img.part05","size":13631488}
]}
```

載入邏輯在 `demo/index.html`：

```js
const manifest = await (await fetch("./images/rootfs.parts.json")).json();
const rootfs = new Uint8Array(manifest.size);
let off = 0;
for (const p of manifest.parts) {
  const r = await fetch("./images/" + p.name);
  const buf = new Uint8Array(await r.arrayBuffer());
  rootfs.set(buf, off); off += buf.length;
}
// 再由 Module.preRun 寫入 MEMFS 的 /rootfs.img
```

**不使用 HTTP Range**：QEMU 直接從 Emscripten 的 MEMFS 讀 disk，所以只需普通
`GET` + `SharedArrayBuffer` 所需的 **COOP/COEP** header。total 下載約 313 MiB。

### 3.2 網路：WebSocket relay（推薦）

靜態頁面**無法**直接開 raw TCP socket，所以 guest 的網路由外部 relay
`c2w-net`（container2wasm v0.8.5，gvisor user-space netstack）代理。

QEMU 端：

```js
Module.websocket = { url: 'wss://relay.example/' };
Module.arguments.push(
  "-netdev", "socket,id=vmnic,connect=localhost:9999",
  "-device", "virtio-net-pci,netdev=vmnic,mac=02:00:00:00:00:01");
```

**一行指令自架 relay：**

```sh
# http 頁面 / 本地開發：
c2w-net --listen-ws 127.0.0.1:9999
#   → 頁面填 ws://127.0.0.1:9999

# https 頁面（GitHub Pages）：必須用 wss:// + 有效憑證
c2w-net --listen-ws :443 --enable-tls \
        --ws-cert /etc/letsencrypt/live/relay.example/fullchain.pem \
        --ws-key  /etc/letsencrypt/live/relay.example/privkey.pem
#   → 頁面填 wss://relay.example/
```

因為是 https 頁面，瀏覽器會擋 mixed content，所以 relay **必須是 `wss://`**
且憑證需有效（Let's Encrypt 或自備指向的 DNS 名稱）。

Guest 網路設定（已寫入 `/sbin/init`）：

| 項目 | 值 |
|---|---|
| guest IP | `192.168.127.3/24` |
| gateway | `192.168.127.1` |
| DNS | `192.168.127.1` |
| **host loopback** | **`192.168.127.254`** |

`192.168.127.254` 會對應到 **relay 主機的 `127.0.0.1`**。例如把一個
OpenAI-compatible server 綁在 relay 主機的 `127.0.0.1:8080`，guest 就用
`http://192.168.127.254:8080/v1` 連到它（本地 E2E 就是這樣跑的）。

頁面可用 query string 設定：

```
https://yl01inve.github.io/qemucodeweb/demo/?netmode=relay&relay=wss://relay.example/&autoboot=1
```

### 3.3 瀏覽器內建 proxy（可選）— **不適用於 GitHub Pages**

`demo/net/` 提供 MSW + `c2w-net-proxy.wasm.gzip`，由 `Stack.Start(...)` 把
guest 的流量變成瀏覽器的 `fetch()`。優點是完全不需要 relay；缺點：

* **沒有 host-loopback mapping**（它是從瀏覽器發出，不是 relay 主機）。
* 受 **CORS** 限制（見 3.4）。
* 它會 **MITM TLS**，所以 guest 必須信任 proxy 憑證
  （`/etc/ssl/certs/proxy.crt` + `NODE_EXTRA_CA_CERTS`）。
* 在 GitHub Pages 上，MSW 的 service worker 與 `coi-serviceworker.js` 都要
  scope `/`，兩者只能有一個生效 → COOP/COEP 注入失敗。

因此瀏覽器模式只能在**自己會送 COOP/COEP header 的 host**（例如本機
`server.mjs`）上運作。**Pages 請用 relay 模式。**

### 3.4 CORS 對照表（瀏覽器模式，Origin `https://yl01inve.github.io`）

| endpoint | ACAO | 可用？ |
|---|---|---|
| `https://models.dev/api.json` | `*` | 可（GET） |
| `https://api.openai.com/v1/*` | `*`，preflight 允許 auth header | **可**（含 POST） |
| `https://generativelanguage.googleapis.com/...` | 反映 origin | 部分（OPTIONS 需金鑰） |
| `https://api.anthropic.com/v1/messages` | **無** | **不可** |

結論：純 serverless 的瀏覽器模式可打到 **OpenAI + models.dev**，但打不到
Anthropic；要支援所有 provider（含 Anthropic）請用 **relay 模式**（端到端 TLS，
不做 MITM）。

### 3.5 部署到 GitHub Pages

Repo 結構（`demo/` 是網站本體，root 是 landing page）：

```
qemucodeweb-repo/
  index.html          ← landing page，連結 ./demo/ 與 ./README.md
  README.md           ← 本教學
  LICENSE
  THIRD-PARTY.md
  .nojekyll           ← 告訴 Pages 不要跑 Jekyll
  demo/
    index.html        ← 互動頁
    engine/ images/ net/ vendor/ source/
    server.mjs test-live.mjs
```

推送並啟用 Pages：

```sh
cd qemucodeweb-repo
git init
git config http.postBuffer 524288000
git add -A
git commit -m "qemucodeweb: minimal Linux + opencode in-browser VM (qemu-wasm)"
git branch -M main
git remote add origin https://$GITHUB_TOKEN@github.com/yl01inve/qemucodeweb.git
git push -u origin main

# 啟用 Pages（Deploy from a branch: main / root）
curl -X POST -H "Authorization: Bearer $GITHUB_TOKEN" \
     -H "Accept: application/vnd.github+json" \
     https://api.github.com/repos/yl01inve/qemucodeweb/pages \
     -d '{"source":{"branch":"main","path":"/"}}'

# 輪詢直到 status = built
curl -s -H "Authorization: Bearer $GITHUB_TOKEN" \
     https://api.github.com/repos/yl01inve/qemucodeweb/pages
```

若 POST 回 `409`（已存在），改用 `PUT` 同一 body 更新 source。因為 GitHub
Pages 無法自行送 COOP/COEP，`coi-serviceworker.js` 會註冊 service worker，
對同源回應補上 `Cross-Origin-Opener-Policy: same-origin` 與
`Cross-Origin-Embedder-Policy: require-corp`，重新載入一次後
`crossOriginIsolated === true`，wasm pthread 就能跑。

### 3.6 在 guest 裡使用 opencode

開機到 shell 後，opencode 的 provider 設定放在
`/root/.config/opencode/opencode.json`。本專案頁面會依照「API key / Base URL /
Model」三個欄位自動產生（也可手動寫入）：

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "local": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Local (mock)",
      "options": {
        "baseURL": "http://192.168.127.254:8080/v1",
        "apiKey": "sk-mock"
      },
      "models": { "mock": { "name": "mock" } }
    }
  }
}
```

欄位對應：

| 欄位 | 意義 |
|---|---|
| `npm` | provider 實作，這裡用 `@ai-sdk/openai-compatible` |
| `options.baseURL` | 從 guest 看的 API 端點（relay host loopback 用 `192.168.127.254`）| 
| `options.apiKey` | API key（頁面欄位只留在瀏覽器記憶體，不上傳） |
| `models.<id>` | 對外模型名稱，例如 `mock`，呼叫時寫成 `local/mock` |

```sh
# guest 內
mkdir -p /root/.config/opencode
# 手動寫入上面的 JSON，或由頁面欄位自動注入

opencode --version                 # opencode v2.6.4
opencode auth login <provider>     # 互動式登入（需要 TTY）
opencode run -m local/mock "hello from the browser VM"
# MOCK_OK: hello from the local mock model
```

> 注意：opencode 本身會嘗試連 `models.dev` 取得 provider 清單，在 wasm TCG
> 下可能 timeout（~10 秒）；但自訂 `@ai-sdk/openai-compatible` provider 不受影響。

---

## 4. 驗證、限制與授權

### 4.1 自動化驗證（headless Chrome E2E）

`demo/test-live.mjs` 會在 headless Chrome 中開起 demo 頁面，等 guest shell，
執行 `opencode --version`，再發一次真實的模型呼叫（打到本地
OpenAI-compatible mock），並把序列埠輸出與截圖寫檔。

前置（host 端）：

```sh
# 1) OpenAI-compatible mock（綁在 relay 主機的 127.0.0.1:8080）
node e2e/mock-openai.mjs &
# 2) WebSocket relay
c2w-net --listen-ws 127.0.0.1:9999 &
# 3) 若測試本地頁面：
node qemucodeweb-repo/demo/server.mjs &      # http://127.0.0.1:8100
```

跑測試：

```sh
BASE_URL="http://127.0.0.1:8100" \
RELAY_URL="ws://127.0.0.1:9999" \
MOCK_BASE="http://192.168.127.254:8080/v1" \
MODEL="local/mock" \
node qemucodeweb-repo/demo/test-live.mjs
# -> 寫出 e2e-serial.txt + e2e-screenshot.png，並印出 RESULT: PASS/FAIL
```

可用的環境變數：`BASE_URL`、`RELAY_URL`、`MOCK_BASE`、`MODEL`、`NETMODE`、
`EXPECT`（預設 `MOCK_OK`）、`OUT`、`SHOT`、`BOOT_MS`、`CMD_MS`。

已捕捉的證據：

| 檔案 | 內容 |
|---|---|
| `demo-evidence/e2e-serial.txt` | 包含 `MOCK_OK: hello from the local mock model` |
| `demo-evidence/e2e-screenshot.png` | 瀏覽器畫面 |
| `boottest/serial-poptest.txt` | `RESULT: POPCNT OK`（修正驗證） |
| `boottest/serial-stock-control.txt` | stock engine 的 kernel panic（對照組） |
| `boottest/serial-min-version.txt` | minimal rootfs 開機 + `opencode v2.6.4` |

本地 headless-Chrome E2E **已 PASS**（relay 模式 + mock provider）。

### 4.2 限制與效能

**效能**

* 開機到 shell：約 **40–60 秒**（wasm TCG 軟體模擬 CPU）。
* 每次 `opencode` 啟動約 **40 秒**；standalone server 在 wasm TCG 下可能要
  **100–450 秒**。可妀，但需耐心。
* 首次載入需下載 **~313 MiB** disk（加 engine/kernel 約 355 MB）；之後靠瀏覽器
  HTTP cache。

**資源**

* 需要 **`SharedArrayBuffer`** → 必須 `crossOriginIsolated`（COOP/COEP）。在
  GitHub Pages 由 `coi-serviceworker.js` 補上。
* guest 用 `-m 1024M`，再加上 MEMFS 中 313 MiB 的 disk image，瀏覽器 tab 大約
  需要 **1.5 GB+** 記憶體。
* disk 全在記憶體，**重開即重置**，沒有持久化、快照或多人同時使用。

**網路**

* 純靜態頁面無法直接開 raw TCP → 要呼叫模型 API 就必須自架 **relay**。
* 瀏覽器內建 proxy 模式只能在會自行送 COOP/COEP header 的 host 用；在 Pages
  上會與 `coi-serviceworker.js` 的 service worker 衝突。
* 瀏覽器模式受 CORS 限制：OpenAI / models.dev 可以，**Anthropic 不行**。

**其他**

* 本專案**不**提供 QEMU 源碼重建；引擎是 prebuilt（源碼指標見
  `demo/source/BUILD-NOTES.md`）。trynix engine 除了 ctpop 修正外還帶了
  `0006–0009` 等 batching patch。
* opencode 會嘗試連 `models.dev`；在 wasm TCG 下常 timeout，但自訂 provider
  不受影響。

### 4.3 授權與致謝

本專案本體以 **MIT License** 釋出（見 `LICENSE`，Copyright © 2026 yl01inve）。

所有協力元件的授權與位置整理在 `THIRD-PARTY.md`：

| 元件 | 授權 | 位置 |
|---|---|---|
| **QEMU** 8.2.0（via qemu-wasm）| **GPL-2.0** | `demo/engine/qemu-system-x86_64.wasm` |
| **qemu-wasm**（ktock）| GPL-2.0 / Apache-2.0 | build tooling |
| **trynix**（ctpop 修正的 vendor）| MIT（wrapper）| engine binary 來源 |
| **container2wasm / c2w-net** v0.8.5 | Apache-2.0 | runtime relay（未捆綁） |
| **c2w-net-proxy / stack.js + MSW** | Apache-2.0 / MIT | `demo/net/`（可選） |
| **xterm.js / xterm-pty** | MIT | `demo/vendor/` |
| **coi-serviceworker** 0.1.6 | MIT | `demo/coi-serviceworker.js` |
| **Alpine Linux** 3.22.8 | 多種（MIT/GPL/…）| guest rootfs + kernel 6.12.43 |
| **opencode** `@opencode/cli-linux-x64-musl` 2.6.4 | 見上游 | guest `/usr/local/bin/opencode` |
| **Bun**（opencode runtime）| MIT | 已包在 opencode binary 內 |

> **GPL 提醒**：`demo/engine/qemu-system-x86_64.wasm` 是 QEMU（GPL-2.0）
> 二進位。對應源碼為 `ktock/qemu-wasm` @
> `0ef7b4e2814b231705d8371dd7997f5b72e70baf` 加上
> `demo/source/0004-wasm-tcg-pass-ctpop-the-right-operands.patch`。若你要再散布
> 這個 wasm，請保留 `THIRD-PARTY.md` 與來源說明。

---

_本教學描述的每一步都對應到 repo 裡的檔案；細節與建置說明見
`demo/source/BUILD-NOTES.md`、`demo/README.md` 與 `deploy-notes.md`。_

