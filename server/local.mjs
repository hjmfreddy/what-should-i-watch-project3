import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./api.mjs";

try { process.loadEnvFile(); } catch (error) { if (error.code !== "ENOENT") throw error; }

const port = Number(process.env.PORT || 5178);
const api = createApi({ env: process.env });
const root = fileURLToPath(new URL("../dist", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".otf": "font/otf", ".svg": "image/svg+xml",
  ".map": "application/json; charset=utf-8",
};

const server = createServer(async (req, res) => {
  try {
    const base = "http://localhost:" + port;
    const host = req.headers.host;
    if (![new URL(base).host, "127.0.0.1:" + port].includes(host)) {
      res.writeHead(403).end("This server accepts only localhost requests.");
      return;
    }
    const url = new URL(req.url, "http://" + host);
    if (url.host !== host) {
      res.writeHead(400).end("Invalid request URL.");
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const canHaveBody = !["GET", "HEAD"].includes(req.method);
      const response = await api(new Request(url, {
        method: req.method, headers: req.headers,
        ...(canHaveBody ? { body: Readable.toWeb(req), duplex: "half" } : {}),
      }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
      return;
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405).end("Method not allowed.");
      return;
    }
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!path.startsWith(root + sep) || !types[extname(path)] ||
        !(await stat(path).catch(() => null))?.isFile()) {
      res.writeHead(404).end("Not found.");
      return;
    }
    res.writeHead(200, { "Content-Type": types[extname(path)], "X-Content-Type-Options": "nosniff" });
    if (req.method === "HEAD") res.end();
    else await pipeline(createReadStream(path), res);
  } catch {
    if (!res.headersSent) res.writeHead(500).end("Request failed.");
    else res.destroy();
  }
});

server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? "Port is in use. Set a different PORT." : error.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => console.log(
  "Movie Finder: http://localhost:" + port,
));
