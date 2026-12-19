import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ? Number(process.env.PORT) : 8099;

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".wasm": "application/wasm",
    ".data": "application/octet-stream",
    ".gzip": "application/gzip",
    ".bin": "application/octet-stream",
    ".crt": "application/x-x509-ca-cert",
};

const server = http.createServer(async (req, res) => {
    try {
        let urlPath = decodeURIComponent(req.url.split("?")[0]);
        if (urlPath === "/") urlPath = "/index.html";
        const filePath = path.join(root, urlPath);
        if (!filePath.startsWith(root)) { res.writeHead(403); res.end("forbidden"); return; }
        const st = await stat(filePath);
        if (!st.isFile()) { res.writeHead(404); res.end("not found"); return; }
        const data = await readFile(filePath);
        res.writeHead(200, {
            "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
            "Content-Length": data.length,
            // required for SharedArrayBuffer / emscripten pthread wasm
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
            "Cross-Origin-Resource-Policy": "cross-origin",
            "Cache-Control": "no-store",
        });
        res.end(data);
    } catch (e) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("not found: " + e.message);
    }
});

server.listen(PORT, "127.0.0.1", () => {
    console.log(`serving ${root} at http://127.0.0.1:${PORT}/`);
});
