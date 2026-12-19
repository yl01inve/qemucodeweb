# qemu-wasm engine — source & build notes (GPL compliance)

The browser demo ships a prebuilt **QEMU 8.2.0** WebAssembly binary
(`../engine/qemu-system-x86_64.wasm`) built with
[ktock/qemu-wasm](https://github.com/ktock/qemu-wasm), which is licensed under the
**GNU GPL v2** (QEMU's license). This file points at the exact source and the one
patch that was applied, as required when redistributing the binary.

## Base source

* Upstream project: <https://github.com/ktock/qemu-wasm>
* Base commit: `0ef7b4e2814b231705d8371dd7997f5b72e70baf` (QEMU 8.2.0)
* Build system: emscripten SDK **3.1.50**, see the project `Dockerfile`.
* Configure flags (upstream):
  `--without-default-features --enable-system --with-coroutine=fiber --enable-virtfs`

## The required fix

Stock qemu-wasm mis-compiles the guest `POPCNT` instruction in the 32-bit WASM TCG
backend. In `tcg/wasm32/tcg-target.c.inc` the `ctpop` opcode is declared as
`DEF(ctpop_i32, 1, 1, 0)` — one output (`args[0]`) and one input (`args[1]`) — but
the backend passed the wrong operand slots (`args[1]`, `args[2]`), writing the
population count into the *source* register and reading a non-existent operand.
Result: every guest `POPCNT` returns a stale register. Alpine's kernel panics in
the genetlink code and Bun/opencode's allocator (mimalloc) also depends on POPCNT.

Upstream issues: `ktock/qemu-wasm` **#52** (open), **#53** (closed unmerged, the
fix), **#54**. The fix is not merged as of writing.

The patch used here is
[`0004-wasm-tcg-pass-ctpop-the-right-operands.patch`](./0004-wasm-tcg-pass-ctpop-the-right-operands.patch)
(also present in the trynix fork, see below).

## The exact binary used

The prebuilt engine in `../engine/` was taken from **`fzakaria/trynix`**
(MIT-licensed wrapper around qemu-wasm), which vendors qemu-wasm at the base
commit above plus patches `0001..0009`, including the ctpop fix. That makes the
shipped wasm correspond to:

* `ktock/qemu-wasm` @ `0ef7b4e2814b231705d8371dd7997f5b72e70baf`
* `+ 0001..0009` (see `fzakaria/trynix`, e.g. `patches/0004-wasm-tcg-pass-ctpop-the-right-operands.patch`)

`engine/qemu-system-x86_64.wasm` sha256 prefix: `8e0f4f173528`.

## Rebuilding from scratch (optional)

```bash
git clone https://github.com/ktock/qemu-wasm
cd qemu-wasm
git checkout 0ef7b4e2814b231705d8371dd7997f5b72e70baf
git apply /path/to/0004-wasm-tcg-pass-ctpop-the-right-operands.patch
# then reproduce the emscripten build described in the upstream Dockerfile
# (emscripten/emsdk:3.1.50), producing qemu-system-x86_64.wasm + out.js + worker.
```

> Note: a full rebuild needs emscripten 3.1.50 and cross-builds of
> zlib/libffi/glib/pixman. The prebuilt artifacts above are provided so the demo
> works without that toolchain.
