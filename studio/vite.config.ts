import { defineConfig } from "vite";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1:5173";
let running = false;
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    cors: false,
    headers: { "X-Frame-Options": "DENY" },
    proxy: {
      "^/api/": {
        target: "http://127.0.0.1:8080",
        changeOrigin: true,
        rewrite: (p) => p.slice(4),
        configure(proxy) {
          proxy.on("proxyReq", (req) => req.removeHeader("origin"));
        },
      },
    },
  },
  plugins: [
    {
      name: "local-ket",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = req.url || "";
          if (
            req.headers.host !== host ||
            (req.headers.origin && req.headers.origin !== "http://" + host)
          ) {
            res.writeHead(403).end();
            return;
          }
          if (!path.startsWith("/api/")) return next();
          if (
            req.headers["x-ket-studio"] !== "1" ||
            !/^\/api\/(health|bench|collections(\/[a-zA-Z0-9_-]+)*)$/.test(path)
          ) {
            res.writeHead(403).end();
            return;
          }
          if (path !== "/api/bench") return next();
          if (req.method !== "POST" || running) {
            res.writeHead(409).end();
            return;
          }
          running = true;
          execFile(
            fileURLToPath(new URL("../ket", import.meta.url)),
            ["bench"],
            { timeout: 30000 },
            (err, out) => {
              running = false;
              res
                .writeHead(err ? 500 : 200, {
                  "Content-Type": "application/json",
                })
                .end(
                  JSON.stringify(
                    err
                      ? { error: "Build the Ket release executable first." }
                      : out,
                  ),
                );
            },
          );
        });
      },
    },
  ],
});
