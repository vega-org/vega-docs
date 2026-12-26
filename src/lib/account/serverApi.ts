import { applyPrivateResponseHeaders, proxyAccountApi } from "./proxy";
import { getRuntimeAccountEnv, hasSessionCookie } from "./runtimeEnv";
import type { MeResponse } from "./types";

export function setPrivatePageHeaders(headers: Headers): void {
  applyPrivateResponseHeaders(headers);
}

export function sanitizeNextPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("\\") || /[\r\n\0]/.test(trimmed)) return fallback;
  if (
    trimmed === "/dashboard" ||
    trimmed.startsWith("/dashboard/") ||
    trimmed.startsWith("/dashboard?") ||
    trimmed === "/activate" ||
    trimmed.startsWith("/activate?")
  ) {
    return trimmed;
  }
  return fallback;
}

export async function fetchServerAccountApi(
  request: Request,
  apiPath: string,
  init: { timeoutMs?: number; method?: string; body?: string } = {},
): Promise<Response> {
  const env = await getRuntimeAccountEnv();
  const origin = new URL(request.url).origin;
  const normalizedPath = apiPath.startsWith("/api/v1")
    ? apiPath
    : apiPath.startsWith("/v1")
      ? `/api${apiPath}`
      : `/api/v1${apiPath.startsWith("/") ? apiPath : `/${apiPath}`}`;

  const headers = new Headers();
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const userAgent = request.headers.get("user-agent");
  if (userAgent) headers.set("user-agent", userAgent);
  headers.set("accept", "application/json");
  if (init.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  const proxyRequest = new Request(new URL(normalizedPath, origin).toString(), {
    method: init.method || "GET",
    headers,
    body: init.body,
  });

  const controller = init.timeoutMs ? new AbortController() : null;
  const timer =
    controller && init.timeoutMs
      ? setTimeout(() => controller.abort(), init.timeoutMs)
      : null;
  try {
    return await proxyAccountApi(proxyRequest, env, controller?.signal);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getServerSession(
  request: Request,
  timeoutMs = 4000,
): Promise<MeResponse | null> {
  if (!hasSessionCookie(request.headers.get("cookie"))) {
    return null;
  }
  try {
    const res = await fetchServerAccountApi(request, "/v1/me", { timeoutMs });
    if (!res.ok) return null;
    return (await res.json()) as MeResponse;
  } catch {
    return null;
  }
}
