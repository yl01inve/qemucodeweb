# Third-party components and licenses

This project bundles and/or redistributes the following third-party works.
Full license texts live in their upstream repositories.

| Component | Version / commit | License | Where | Notes |
|---|---|---|---|---|
| **QEMU** (via qemu-wasm) | 8.2.0 | **GPL-2.0** | `demo/engine/qemu-system-x86_64.wasm` | see `demo/source/BUILD-NOTES.md` for the exact source commit and patch |
| **qemu-wasm** | `0ef7b4e2814b231705d8371dd7997f5b72e70baf` | GPL-2.0 / Apache-2.0 (project glue) | build tooling | <https://github.com/ktock/qemu-wasm> |
| **trynix** (patched qemu-wasm vendoring) | ctpop fix (`patches/0004`) | MIT (wrapper) | source of `demo/engine/*` binary | <https://github.com/fzakaria/trynix> |
| **container2wasm / c2w-net** | v0.8.5 | Apache-2.0 | relay used at runtime (not bundled) | <https://github.com/container2wasm/container2wasm> |
| **c2w-net-proxy.wasm / stack.js** | from qemu-wasm example | Apache-2.0 | `demo/net/` (optional in-browser proxy) | includes MSW |
| **Mock Service Worker (msw)** | 2.6.8 | MIT | bundled inside `demo/net/stack.js`; `demo/mockServiceWorker.js` | <https://mswjs.io> |
| **xterm.js** | 5.x | MIT | `demo/vendor/xterm.js`, `xterm.css` | <https://xtermjs.org> |
| **xterm-pty** | – | MIT | `demo/vendor/xterm-pty.js` | |
| **coi-serviceworker** | 0.1.6 | MIT | `demo/coi-serviceworker.js` | Guido Zuidhof |
| **Alpine Linux** | 3.22.8 | various (MIT/GPL/others) | guest `rootfs` + kernel `6.12.43-0-virt` | <https://alpinelinux.org> |
| **opencode** | `@opencode/cli-linux-x64-musl` 2.6.4 | see upstream | guest `/usr/local/bin/opencode` | <https://opencode.ai> |
| **Bun** (runtime inside opencode) | bundled | MIT | part of the opencode binary | <https://bun.sh> |

## GPL note for the QEMU WebAssembly binary

`demo/engine/qemu-system-x86_64.wasm` is a binary of QEMU (GPL-2.0). Its
corresponding source is:

* `ktock/qemu-wasm` @ `0ef7b4e2814b231705d8371dd7997f5b72e70baf`, plus
* `demo/source/0004-wasm-tcg-pass-ctpop-the-right-operands.patch` (the only
  semantic change; the trynix fork additionally carries build-only patches
  `0001..0003` and `0005..0009`).

See `demo/source/BUILD-NOTES.md` for build instructions and links. If you
redistribute the `.wasm`, keep this notice and the source reference.
