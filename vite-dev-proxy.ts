import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

// Dev-server equivalent of api/[...path].ts. Mounts the same /api/* proxy on the
// Vite dev server so `npm run dev` behaves exactly like the deployed Vercel
// function — including streaming SSE — without needing the Vercel CLI.

const STRIP_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "x-dify-base",
  "x-dify-key",
  "authorization",
]);

function readHeader(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

export function difyDevProxy(): Plugin {
  return {
    name: "dify-dev-proxy",
    configureServer(server) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || "";
        if (!rawUrl.startsWith("/api/") && rawUrl !== "/api") return next();

        const url = new URL(rawUrl, "http://localhost");
        const difyPath = url.pathname.replace(/^\/api\/?/, "");

        const base = (readHeader(req, "x-dify-base") || process.env.DIFY_API_BASE || "")
          .trim()
          .replace(/\/+$/, "");
        const key = (readHeader(req, "x-dify-key") || process.env.DIFY_APP_KEY || "").trim();

        if (!base || !key) {
          res.statusCode = 503;
          res.setHeader("content-type", "application/json");
          res.end(
            JSON.stringify({
              error: "proxy_not_configured",
              message:
                "Missing Dify API base URL or app key. Set them in the app's settings.",
            }),
          );
          return;
        }

        let targetUrl: string;
        if (difyPath === "_file") {
          const fileUrl = url.searchParams.get("url");
          if (!fileUrl) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: "missing_url" }));
            return;
          }
          targetUrl = /^https?:\/\//i.test(fileUrl)
            ? fileUrl
            : `${base.replace(/\/v1$/, "")}${fileUrl.startsWith("/") ? "" : "/"}${fileUrl}`;
        } else {
          targetUrl = `${base}/${difyPath}${url.search}`;
        }

        const headers = new Headers();
        for (const [name, value] of Object.entries(req.headers)) {
          if (value == null) continue;
          if (STRIP_REQUEST_HEADERS.has(name.toLowerCase())) continue;
          headers.set(name, Array.isArray(value) ? value.join(", ") : value);
        }
        headers.set("Authorization", `Bearer ${key}`);

        const hasBody = req.method !== "GET" && req.method !== "HEAD";

        // Buffer the request body and forward it with a real Content-Length —
        // streaming it (duplex: "half", chunked) makes upstream gateways like
        // Dify Cloud hang. Only the response needs to stream (for SSE).
        let bodyBuffer: Buffer | undefined;
        if (hasBody) {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
          }
          bodyBuffer = Buffer.concat(chunks);
          headers.set("Content-Length", String(bodyBuffer.byteLength));
        }

        let upstream: Response;
        try {
          upstream = await fetch(targetUrl, {
            method: req.method,
            headers,
            body: bodyBuffer,
            redirect: "manual",
          });
        } catch (err) {
          res.statusCode = 502;
          res.setHeader("content-type", "application/json");
          res.end(
            JSON.stringify({
              error: "upstream_unreachable",
              message: `Could not reach Dify at ${base}. ${(err as Error).message}`,
            }),
          );
          return;
        }

        res.statusCode = upstream.status;
        upstream.headers.forEach((value, name) => {
          const lower = name.toLowerCase();
          if (lower === "content-encoding" || lower === "content-length") return;
          res.setHeader(name, value);
        });

        if ((upstream.headers.get("content-type") || "").includes("text/event-stream")) {
          res.setHeader("Cache-Control", "no-cache, no-transform");
          res.setHeader("X-Accel-Buffering", "no");
        }

        if (!upstream.body) {
          res.end();
          return;
        }

        const reader = upstream.body.getReader();
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(value);
            // Flush SSE chunks promptly.
            (res as ServerResponse & { flush?: () => void }).flush?.();
          }
        } catch {
          // client disconnected / upstream error mid-stream
        } finally {
          res.end();
        }
      });
    },
  };
}
