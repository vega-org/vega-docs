export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiJson<T = unknown>(
  path: string,
  init: RequestInit & { bodyObj?: unknown } = {},
): Promise<T> {
  const normalizedPath = path.startsWith("/api/v1")
    ? path
    : path.startsWith("/v1")
      ? `/api${path}`
      : `/api/v1${path.startsWith("/") ? path : `/${path}`}`;

  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  let body = init.body;
  if (init.bodyObj !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.bodyObj);
  }

  const res = await fetch(normalizedPath, {
    ...init,
    headers,
    body,
    credentials: "same-origin",
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const obj = parsed as { error?: { code?: string; message?: string; details?: unknown } | string; message?: string } | null;
    if (obj && typeof obj.error === "object" && obj.error) {
      throw new ApiClientError(
        res.status,
        obj.error.code || "request_failed",
        obj.error.message || `Request failed (${res.status})`,
        obj.error.details,
      );
    }
    const msg =
      (typeof obj?.error === "string" && obj.error) ||
      obj?.message ||
      `Request failed (${res.status})`;
    throw new ApiClientError(res.status, "request_failed", msg);
  }

  return parsed as T;
}

export function generateOpId(prefix = "web"): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes === 0) return "<1m";
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 && days === 0) parts.push(`${minutes}m`);
  return parts.join(" ") || "0m";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

export function formatDateTime(ms: number, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function showNotice(
  el: HTMLElement | null,
  message: string,
  tone: "ok" | "error" | "warn" = "ok",
): void {
  if (!el) return;
  el.textContent = message;
  el.className =
    tone === "error"
      ? "rounded-lg border border-red-400/25 bg-red-500/10 px-3.5 py-2.5 text-[13px] text-red-200"
      : tone === "warn"
        ? "rounded-lg border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-200"
        : "rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-[13px] text-emerald-200";
  el.classList.remove("hidden");
}
