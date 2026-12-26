import type { APIRoute } from "astro";
import { proxyAccountApi } from "../../../lib/account/proxy";
import { getRuntimeAccountEnv } from "../../../lib/account/runtimeEnv";

export const prerender = false;

export const ALL: APIRoute = async ({ request }) => {
  const env = await getRuntimeAccountEnv();
  return proxyAccountApi(request, env);
};
