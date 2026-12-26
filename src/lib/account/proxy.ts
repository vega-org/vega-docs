export const PRIVATE_ACCOUNT_PREFIXES = ["/login", "/activate", "/dashboard", "/api/v1"] as const;

const FORWARDED_REQUEST_HEADERS = [
  "cookie",
  "origin",
  "referer",
  "authorization",
  "content-type",
  "accept",
  "user-agent",
  "cf-connecting-ip",
  "x-forwarded-for",
] as const;

export interface AccountProxyEnv {
  ACCOUNT_API?: { fetch: typeof fetch };
  ACCOUNT_API_URL?: string;
  TURNSTILE_SITE_KEY?: string;
}

export function isPrivateAccountPath(pathname: string): boolean {
  let normalized = pathname;
  try {
    normalized = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  normalized = normalized.replace(/\/+/g, "/");
  return PRIVATE_ACCOUNT_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

export function applyPrivateResponseHeaders(headers: Headers): void {
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("X-Content-Type-Options", "nosniff");
}

function copySetCookieHeaders(from: Headers, to: Headers): void {
  const getSetCookie = (from as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const cookies = typeof getSetCookie === "function" ? getSetCookie.call(from) : [];
  if (cookies.length > 0) {
    for (const cookie of cookies) {
      to.append("Set-Cookie", cookie);
    }
    return;
  }
  const single = from.get("set-cookie");
  if (single) {
    to.append("Set-Cookie", single);
  }
}

export async function proxyAccountApi(
  request: Request,
  env: AccountProxyEnv,
  signal?: AbortSignal,
): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const rawPathname = incomingUrl.pathname;

  if (rawPathname !== "/api/v1" && !rawPathname.startsWith("/api/v1/")) {
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
    applyPrivateResponseHeaders(headers);
    return new Response(
      JSON.stringify({ error: { code: "not_found", message: "Account API route not found" } }),
      { status: 404, headers },
    );
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPathname);
  } catch {
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
    applyPrivateResponseHeaders(headers);
    return new Response(
      JSON.stringify({ error: { code: "invalid_path", message: "Invalid request path" } }),
      { status: 400, headers },
    );
  }

  if (decodedPath.includes("..") || decodedPath.includes("\\") || decodedPath.includes("\0")) {
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
    applyPrivateResponseHeaders(headers);
    return new Response(
      JSON.stringify({ error: { code: "invalid_path", message: "Path traversal rejected" } }),
      { status: 400, headers },
    );
  }

  const upstreamPath = rawPathname.slice("/api".length) + incomingUrl.search;
  const baseUrl = (env.ACCOUNT_API_URL || "http://localhost:8787").replace(/\/+$/, "");
  const upstreamUrl = new URL(upstreamPath, `${baseUrl}/`);

  const outgoingHeaders = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) {
      outgoingHeaders.set(name, value);
    }
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  // Node's fetch implementation requires duplex for streamed request bodies.
  const init: RequestInit & { duplex?: "half" } = {
    method,
    headers: outgoingHeaders,
    ...(hasBody && request.body ? { body: request.body, duplex: "half" as const } : {}),
    redirect: "manual",
    signal,
  };
  const upstreamRequest = new Request(upstreamUrl.toString(), init);

  let upstreamResponse: Response;
  try {
    upstreamResponse = env.ACCOUNT_API
      ? await env.ACCOUNT_API.fetch(upstreamRequest)
      : await fetch(upstreamRequest);
  } catch {
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
    applyPrivateResponseHeaders(headers);
    return new Response(
      JSON.stringify({
        error: {
          code: "account_service_unavailable",
          message: "Vega account service is currently unavailable. Please try again shortly.",
        },
      }),
      { status: 503, headers },
    );
  }

  const responseHeaders = new Headers();
  upstreamResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    responseHeaders.set(key, value);
  });
  copySetCookieHeaders(upstreamResponse.headers, responseHeaders);
  applyPrivateResponseHeaders(responseHeaders);

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
