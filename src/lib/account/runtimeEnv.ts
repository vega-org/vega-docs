import { ACCOUNT_API_URL_DEFAULT } from "../../config/site";
import type { AccountProxyEnv } from "./proxy";

const SESSION_COOKIE_NAMES = [
  "better-auth.session_token=",
  "__Secure-better-auth.session_token=",
];

export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return SESSION_COOKIE_NAMES.some((name) => cookieHeader.includes(name));
}

export async function getRuntimeAccountEnv(): Promise<AccountProxyEnv> {
  try {
    const cfSpecifier = "cloudflare:workers";
    const mod = (await import(/* @vite-ignore */ cfSpecifier)) as {
      env?: AccountProxyEnv;
    };
    if (mod?.env) {
      return {
        ACCOUNT_API: mod.env.ACCOUNT_API,
        ACCOUNT_API_URL:
          mod.env.ACCOUNT_API_URL ||
          import.meta.env.ACCOUNT_API_URL ||
          ACCOUNT_API_URL_DEFAULT,
        TURNSTILE_SITE_KEY:
          mod.env.TURNSTILE_SITE_KEY ||
          import.meta.env.TURNSTILE_SITE_KEY ||
          "",
      };
    }
  } catch {
    // Non-Cloudflare runtime (Node dev / unit tests).
  }

  const nodeProcess = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return {
    ACCOUNT_API_URL:
      nodeProcess?.env?.ACCOUNT_API_URL ||
      import.meta.env.ACCOUNT_API_URL ||
      ACCOUNT_API_URL_DEFAULT,
    TURNSTILE_SITE_KEY:
      nodeProcess?.env?.TURNSTILE_SITE_KEY ||
      import.meta.env.TURNSTILE_SITE_KEY ||
      "",
  };
}
