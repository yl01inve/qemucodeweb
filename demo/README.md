# opencode in a browser VM — demo

A static page that boots a **minimal x86_64 Alpine Linux** in the browser with
[qemu-wasm](https://github.com/ktock/qemu-wasm) and runs
[opencode](https://opencode.ai) inside it. No install, no server for the VM
itself — the CPU, disk and kernel all run in WebAssembly.

## Run it

```bash
node server.mjs                 # serves this folder on http://127.0.0.1:8100
```

Then open <http://127.0.0.1:8100/> and press **Boot**. In the guest shell:

```
opencode --version
opencode --help
```

Boot takes ~1 min under the wasm TCG backend; the disk (313 MiB) is downloaded
in 6 chunks while booting.

## Give the guest network (for real model calls)

The page speaks to a **WebSocket relay** (`c2w-net` from container2wasm). On the
host:

```bash
c2w-net --listen-ws 127.0.0.1:9999
```

and use `ws://127.0.0.1:9999` in the page. For an `https://` deployment the relay
must be `wss://` (TLS). See `../deploy-notes.md`.

Inside the guest, the relay host's loopback is `192.168.127.254`, e.g. a local
OpenAI-compatible server on the relay host's `:8080` is
`http://192.168.127.254:8080/v1`.

The **API key / Base URL / Model** fields are kept in the page and typed into the
guest after boot (a `@ai-sdk/openai-compatible` provider is written to
`/root/.config/opencode/opencode.json`). Nothing is uploaded.

## Layout

```
index.html                     the page (xterm + qemu-wasm + chunked disk loader)
engine/                        ctpop-fixed qemu-wasm build (wasm + out.js + worker)
images/                        kernel, initramfs, ROMs, chunked rootfs + manifest
net/                           optional in-browser proxy (MSW) — see deploy notes
vendor/                        xterm.js / xterm-pty (vendored, no CDN)
test-live.mjs                  headless-Chrome E2E against any BASE_URL
mockServiceWorker.js           MSW worker for the optional in-browser proxy
```

## Why the custom qemu-wasm build

Stock qemu-wasm's WASM TCG backend mis-executes the guest `POPCNT` instruction
(`tcg/wasm32/tcg-target.c.inc:3691` passes the wrong operand slots), which panics
the Alpine kernel. This demo uses a build carrying the one-line operand fix, so
`-cpu max` exposes SSE4.2 + POPCNT and both the kernel and Bun (opencode's
runtime, whose allocator uses POPCNT) work.
