// Vercel Edge Function — same-origin proxy to the Dify Service API.
//
// The browser never talks to Dify directly. It calls /api/<dify-path>; a rewrite
// in vercel.json routes every /api/* request here as /api/proxy?__path=<dify-path>
// (a statically-named function is always detected, unlike a catch-all filename).
// This function forwards to <base>/<dify-path>, injecting `Authorization: Bearer <key>`.
//
// Base URL + key come from request headers (x-dify-base / x-dify-key) so attendees
// can configure their own instance from the UI. They fall back to env vars
// (DIFY_API_BASE / DIFY_APP_KEY) when present, which lets an organizer lock them in.
//
// SSE (text/event-stream) responses are piped straight through the Edge runtime
// without buffering, so workflow pauses surface live in the UI.

export const config = { runtime: "edge" };

// Hop-by-hop / sensitive headers we must not forward upstream.
const STRIP_REQUEST_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "x-dify-base",
  "x-dify-key",
  "authorization",
  // Vercel-injected
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-for",
  "x-real-ip",
  "x-vercel-id",
  "x-vercel-deployment-url",
  "x-vercel-forwarded-for",
]);

function resolveBase(req: Request): string | null {
  const fromHeader = req.headers.get("x-dify-base");
  const base = (fromHeader || process.env.DIFY_API_BASE || "").trim();
  return base ? base.replace(/\/+$/, "") : null;
}

function resolveKey(req: Request): string | null {
  const fromHeader = req.headers.get("x-dify-key");
  return (fromHeader || process.env.DIFY_APP_KEY || "").trim() || null;
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const params = url.searchParams;

  // The Dify path comes from the `__path` query param injected by the rewrite,
  // falling back to the literal pathname after /api/ (e.g. local `vercel dev`).
  const difyPath = (params.get("__path") ?? url.pathname.replace(/^\/api\/?/, "")).replace(
    /^\/+/,
    "",
  );
  params.delete("__path");
  const search = params.toString();

  const base = resolveBase(req);
  const key = resolveKey(req);

  if (!base || !key) {
    return Response.json(
      {
        error: "proxy_not_configured",
        message:
          "Missing Dify API base URL or app key. Set them in the app's settings, or as DIFY_API_BASE / DIFY_APP_KEY env vars.",
      },
      { status: 503 },
    );
  }

  // `_file` passthrough: download an output file by its (possibly absolute) URL.
  // Dify file URLs point at the Dify origin (not the /v1 API base) and would be
  // blocked by mixed-content / lack auth if fetched from the browser directly.
  let targetUrl: string;
  if (difyPath === "_file") {
    const fileUrl = params.get("url");
    if (!fileUrl) {
      return Response.json({ error: "missing_url" }, { status: 400 });
    }
    targetUrl = /^https?:\/\//i.test(fileUrl)
      ? fileUrl
      : `${base.replace(/\/v1$/, "")}${fileUrl.startsWith("/") ? "" : "/"}${fileUrl}`;
  } else {
    targetUrl = `${base}/${difyPath}${search ? `?${search}` : ""}`;
  }

  const headers = new Headers();
  req.headers.forEach((value, name) => {
    if (!STRIP_REQUEST_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  });
  headers.set("Authorization", `Bearer ${key}`);

  const hasBody = req.method !== "GET" && req.method !== "HEAD";

  // Buffer the request body and forward it with a real Content-Length. Streaming
  // the body with `duplex: "half"` (chunked, no length) makes some upstream
  // gateways — including Dify Cloud's — hang waiting for the request to finish,
  // so the run never starts. Request bodies here (JSON, a contract file) are
  // small; only the *response* needs to stream (for SSE).
  let bodyBuffer: ArrayBuffer | undefined;
  if (hasBody) {
    bodyBuffer = await req.arrayBuffer();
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
    return Response.json(
      {
        error: "upstream_unreachable",
        message: `Could not reach Dify at ${base}. ${(err as Error).message}`,
      },
      { status: 502 },
    );
  }

  // Pass the upstream body straight through (streams SSE without buffering).
  const respHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    const lower = name.toLowerCase();
    if (lower === "content-encoding" || lower === "content-length") return;
    respHeaders.set(name, value);
  });

  const contentType = upstream.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream")) {
    respHeaders.set("Cache-Control", "no-cache, no-transform");
    respHeaders.set("X-Accel-Buffering", "no");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders,
  });
}
