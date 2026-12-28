import type { NextRequest } from "next/server";

// Default to the public Sepolia testnet relayer — no API key required.
// For production or private deployments, set RELAYER_URL and RELAYER_API_KEY in .env.local.
// Bare relayer host, no /v2 suffix.
const RELAYER_URL = process.env.RELAYER_URL ?? "https://relayer.testnet.zama.org";
const RELAYER_API_KEY = process.env.RELAYER_API_KEY;

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

// Allowlist of request headers to forward to the upstream relayer.
// Using an allowlist (rather than stripping hop-by-hop headers) prevents accidentally
// forwarding browser cookies, Authorization headers, or other sensitive credentials.
// The web() relayer sends content-type, accept, content-length and its x-zama-sdk-* usage headers.
const REQUEST_ALLOW = new Set(["content-type", "accept", "content-length"]);

function forwardHeaders(incoming: Headers): Headers {
  const out = new Headers();
  for (const [key, value] of incoming) {
    const name = key.toLowerCase();
    if (REQUEST_ALLOW.has(name) || name.startsWith("x-zama-sdk-")) {
      out.set(key, value);
    }
  }
  if (RELAYER_API_KEY) {
    out.set("x-api-key", RELAYER_API_KEY);
  }
  return out;
}

// Headers that must not be forwarded from the relayer response back to the browser.
// Includes all hop-by-hop headers (must not cross proxy boundaries) plus content-encoding
// and content-length: Node.js fetch() auto-decompresses gzip/brotli bodies, so
// re-forwarding content-encoding would cause the browser to attempt a second decompression
// pass, producing garbage. content-length is dropped because the decompressed body length
// differs from the compressed length declared by the upstream server.
const RESPONSE_DROP = new Set([...HOP_BY_HOP, "content-encoding", "content-length"]);

// Only allow alphanumeric characters, dots, hyphens, and underscores in path segments.
// This prevents path traversal or injection attempts from being forwarded to the relayer.
const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;

async function proxy(req: NextRequest, path: string[]) {
  for (const segment of path) {
    // Reject segments that fail the character allowlist or are dot-only (`.`, `..`).
    // Dot-only segments would resolve to parent directories via URL normalization,
    // allowing a request like /api/relayer/../admin to escape the base path.
    if (!SAFE_SEGMENT.test(segment) || segment === "." || segment === "..") {
      return new Response(JSON.stringify({ error: "Invalid path" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
  }

  const url = new URL(path.join("/"), RELAYER_URL + "/");
  url.search = req.nextUrl.search;

  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      method: req.method,
      headers: forwardHeaders(req.headers),
      body: req.body,
      redirect: "error",
      // Abort after 30 s so a hanging relayer doesn't block the Next.js server indefinitely.
      signal: AbortSignal.timeout(30_000),
      // @ts-expect-error -- Node fetch supports duplex for streaming bodies
      duplex: "half",
    });
  } catch (err) {
    // Network failure (unreachable host, DNS error, timeout) — return a JSON error so
    // the browser relayer worker gets valid JSON instead of an HTML 500 page from Next.js.
    console.error("[relayer-proxy]", url.toString(), err);
    return new Response(JSON.stringify({ error: "Relayer unreachable" }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  }

  const headers = new Headers();
  for (const [key, value] of resp.headers) {
    if (!RESPONSE_DROP.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  }

  return new Response(resp.body, { status: resp.status, headers });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return proxy(req, (await params).path);
}
