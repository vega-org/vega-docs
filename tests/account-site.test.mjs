import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const helpersBundle = await build({
  stdin: {
    contents: `
      export { groupEntries, entryDetails } from "./src/lib/account/dataEntries.ts";
      export { dataCategories, inventoryCategories, categoryHref, selectedDataCategory } from "./src/lib/account/dashboardCategories.ts";
      export { activityBounds } from "./src/lib/account/activityDates.ts";
      export { proxyAccountApi, isPrivateAccountPath } from "./src/lib/account/proxy.ts";
      export { sanitizeNextPath } from "./src/lib/account/serverApi.ts";
      export {
        ANIMATED_DICEBEAR_STYLE_IDS,
        DICEBEAR_STYLE_IDS,
        PRESET_ICON_IDS,
        computeGravatarUrl,
        getPresetSvg,
        isAnimatedDiceBearStyle,
        parseDiceBearPresetId,
        renderAvatarMarkup,
        validatePublicAvatarUrl,
      } from "./src/lib/account/iconPresets.ts";
    `,
    resolveDir: process.cwd(),
    sourcefile: "account-helpers.ts",
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  external: ["cloudflare:workers"],
  define: { "import.meta.env": "{}" },
});
const {
  groupEntries, entryDetails, dataCategories,
  inventoryCategories,
  categoryHref,
  selectedDataCategory,
  activityBounds,
  proxyAccountApi,
  isPrivateAccountPath,
  sanitizeNextPath,
  ANIMATED_DICEBEAR_STYLE_IDS,
  DICEBEAR_STYLE_IDS,
  PRESET_ICON_IDS,
  computeGravatarUrl,
  getPresetSvg,
  isAnimatedDiceBearStyle,
  parseDiceBearPresetId,
  renderAvatarMarkup,
  validatePublicAvatarUrl,
} = await import(
  `data:text/javascript;base64,${Buffer.from(helpersBundle.outputFiles[0].text).toString("base64")}`
);

const workerBundle = await build({
  entryPoints: ["src/worker.js"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  external: ["cloudflare:workers", "node:*"],
  plugins: [
    {
      name: "test-astro-handler",
      setup(b) {
        b.onResolve({ filter: /^@astrojs\/cloudflare\/handler$/ }, () => ({
          path: "astro-handler",
          namespace: "test",
        }));
        b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
          contents:
            "export const handle = async (request) => new Response('page:' + new URL(request.url).pathname, { headers: { 'Content-Type': 'text/html' } });",
        }));
      },
    },
  ],
});

test("overview links open the requested records or inventory section", () => {
  for (const id of Object.keys(dataCategories)) {
    const url = new URL(categoryHref(id), "https://vega-app.in");
    assert.equal(url.pathname, "/dashboard/data");
    assert.equal(selectedDataCategory(url.searchParams.get("category")), id);
  }
  const sources = fs.readFileSync("src/pages/dashboard/sources.astro", "utf8");
  for (const id of Object.keys(inventoryCategories)) {
    assert.equal(categoryHref(id), "/dashboard/sources#" + id);
    assert.ok(sources.includes('id="' + id + '"'));
  }
  for (const value of [null, "", "providers", "unknown", "toString", "__proto__"]) {
    assert.equal(selectedDataCategory(value), "library");
  }
});

test("activity dates use the selected timezone, including 23 and 25 hour days", () => {
  const now = Date.parse("2026-12-24T20:00:00Z");
  assert.deepEqual(activityBounds("Asia/Colombo", "today", null, "", "", now), {
    fromMs: Date.parse("2026-12-24T18:30:00Z"),
    toMs: now,
  });
  for (const [date, hours] of [
    ["2026-03-08", 23],
    ["2026-11-01", 25],
  ]) {
    const { fromMs, toMs } = activityBounds("America/New_York", "all", date, "", "");
    assert.equal(toMs + 1 - fromMs, hours * 3600000);
  }
});

test("account proxy forwards streamed POST data, client IP, and origin to the Worker", async () => {
  const req = new Request("https://vega-app.in/api/v1/auth/start", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://vega-app.in",
      "CF-Connecting-IP": "203.0.113.10",
    },
    body: JSON.stringify({ deviceName: "Phone" }),
  });
  const res = await proxyAccountApi(req, {
    ACCOUNT_API: {
      async fetch(request) {
        assert.equal(request.method, "POST");
        assert.equal(request.headers.get("origin"), "https://vega-app.in");
        assert.equal(request.headers.get("cf-connecting-ip"), "203.0.113.10");
        assert.deepEqual(await request.json(), { deviceName: "Phone" });
        return new Response(null, { status: 204 });
      },
    },
  });
  assert.equal(res.status, 204);
});

test("proxyAccountApi rewrites /api/v1, preserves query and multi Set-Cookie, and adds no-store", async () => {
  let seenUrl = "";
  let seenCookie = "";
  const mockBinding = {
    async fetch(req) {
      seenUrl = req.url;
      seenCookie = req.headers.get("cookie") || "";
      const headers = new Headers({ "Content-Type": "application/json" });
      headers.append("Set-Cookie", "better-auth.session_token=abc; Path=/; HttpOnly");
      headers.append("Set-Cookie", "vega.pref=1; Path=/; SameSite=Lax");
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    },
  };

  const req = new Request("https://vega-app.in/api/v1/health?foo=bar", {
    headers: { Cookie: "better-auth.session_token=old" },
  });
  const res = await proxyAccountApi(req, {
    ACCOUNT_API: mockBinding,
    ACCOUNT_API_URL: "https://api.vega-app.in",
  });

  assert.equal(res.status, 200);
  assert.equal(seenUrl, "https://api.vega-app.in/v1/health?foo=bar");
  assert.equal(seenCookie, "better-auth.session_token=old");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.getSetCookie().length, 2);
});

test("proxyAccountApi rejects path traversal and degrades gracefully on outage", async () => {
  const normalizedTraversal = await proxyAccountApi(new Request("https://vega-app.in/api/v1/%2e%2e/secret"), {
    ACCOUNT_API_URL: "https://api.vega-app.in",
  });
  assert.equal(normalizedTraversal.status, 404);

  const encodedBackslash = await proxyAccountApi(new Request("https://vega-app.in/api/v1/me%5Csecret"), {
    ACCOUNT_API_URL: "https://api.vega-app.in",
  });
  assert.equal(encodedBackslash.status, 400);

  const down = await proxyAccountApi(new Request("https://vega-app.in/api/v1/me"), {
    ACCOUNT_API: {
      async fetch() {
        throw new Error("connection refused");
      },
    },
  });
  assert.equal(down.status, 503);
  const body = await down.json();
  assert.equal(body.error.code, "account_service_unavailable");
});

test("worker isolates private account paths from Cast host and proxies /api/v1/*", async () => {
  const mf = new Miniflare({
    modules: true,
    script: workerBundle.outputFiles[0].text,
    compatibilityDate: "2026-04-03",
    compatibilityFlags: ["nodejs_compat"],
    bindings: {
      CAST_PUBLIC_URL: "https://cast.vega-app.in/",
      CAST_SITE_ORIGIN: "https://vega-app.in",
      ACCOUNT_API_URL: "https://api.vega-app.in",
    },
    serviceBindings: {
      ASSETS: async (request) => new Response("asset:" + new URL(request.url).pathname),
      ACCOUNT_API: async (request) =>
        new Response(JSON.stringify({ proxied: new URL(request.url).pathname }), {
          headers: { "Content-Type": "application/json" },
        }),
    },
  });

  try {
    for (const p of ["/login", "/activate", "/dashboard", "/dashboard/activity", "/api/v1/me"]) {
      assert.equal(isPrivateAccountPath(p), true, p);
      const castBlocked = await mf.dispatchFetch(`https://cast.vega-app.in${p}`);
      assert.equal(castBlocked.status, 404, `cast should block ${p}`);
      assert.equal(castBlocked.headers.get("cache-control"), "no-store");
    }

    const api = await mf.dispatchFetch("https://vega-app.in/api/v1/me");
    assert.equal(api.status, 200);
    assert.deepEqual(await api.json(), { proxied: "/v1/me" });
    assert.equal(api.headers.get("cache-control"), "no-store");
    assert.equal(api.headers.get("x-robots-tag"), "noindex, nofollow");

    for (const p of ["/login", "/activate", "/dashboard", "/dashboard/activity"]) {
      const page = await mf.dispatchFetch(`https://vega-app.in${p}`);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("cache-control"), "no-store");
      assert.equal(page.headers.get("x-robots-tag"), "noindex, nofollow");
    }

    const home = await mf.dispatchFetch("https://vega-app.in/");
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("x-robots-tag"), null);
  } finally {
    await mf.dispose();
  }
});

test("DiceBear avatar styles match backend contract and URL/Gravatar validators enforce safety", async () => {
  const contractConstants = fs.readFileSync(
    path.resolve("../vega-mobile/backend/packages/sync-contract/src/constants.ts"),
    "utf8",
  );
  assert.equal(ANIMATED_DICEBEAR_STYLE_IDS.length, 8);
  assert.equal(DICEBEAR_STYLE_IDS.length, 14);
  for (const style of DICEBEAR_STYLE_IDS) {
    assert.ok(contractConstants.includes(`'${style}'`), `style missing in backend: ${style}`);
    const svg = getPresetSvg(`${style}:test-seed`);
    assert.match(svg, /^<svg\b/);
    assert.ok(svg.includes("</svg>"), `invalid svg for style: ${style}`);
    if (isAnimatedDiceBearStyle(style)) {
      assert.ok(svg.includes("@keyframes"), `missing keyframes for animated style: ${style}`);
    } else {
      assert.equal(svg.includes("@keyframes"), false, `unexpected keyframes for static style: ${style}`);
    }
  }
  for (const id of PRESET_ICON_IDS) {
    assert.ok(contractConstants.includes(`'${id}'`), `preset missing in backend: ${id}`);
  }
  assert.equal(PRESET_ICON_IDS.length, 12);
  assert.deepEqual(parseDiceBearPresetId("vega-orbit"), { style: "thumbs", seed: "orbit" });

  const markup = renderAvatarMarkup(
    {
      iconType: "preset",
      presetId: "bottts-neutral:astro",
      url: null,
      gravatarUrl: null,
      fallbackPresetId: "thumbs:orbit",
    },
    "Astro",
  );
  assert.ok(markup.includes("<svg"));

  for (const bad of [
    "http://example.org/a.png",
    "data:image/png;base64,AA==",
    "javascript:alert(1)",
    "https://user:pass@example.org/a.png",
    "https://localhost/a.png",
    "https://127.0.0.1/a.png",
    "https://192.168.1.1/a.png",
    "https://[::1]/a.png",
  ]) {
    assert.equal(validatePublicAvatarUrl(bad).ok, false, bad);
  }
  assert.equal(validatePublicAvatarUrl("https://cdn.example.org/avatar.png").ok, true);

  const gravatar = await computeGravatarUrl("  Alice@Example.COM ");
  assert.match(gravatar, /^https:\/\/gravatar\.com\/avatar\/[a-f0-9]{64}\?s=256&d=404$/);
});

test("sanitizeNextPath blocks open redirects and keeps safe account paths", () => {
  assert.equal(sanitizeNextPath("/dashboard/activity"), "/dashboard/activity");
  assert.equal(sanitizeNextPath("/activate?code=ABCD-EFGH"), "/activate?code=ABCD-EFGH");
  assert.equal(sanitizeNextPath("//evil.example/phish"), "/dashboard");
  assert.equal(sanitizeNextPath("https://evil.example/phish"), "/dashboard");
  assert.equal(sanitizeNextPath("javascript:alert(1)"), "/dashboard");
  assert.equal(sanitizeNextPath("/dashboard\\evil"), "/dashboard");
});

test("built dist excludes private routes from static output and sitemaps", () => {
  const distClient = path.resolve("dist/client");
  const distRoot = fs.existsSync(distClient) ? distClient : path.resolve("dist");
  if (!fs.existsSync(distRoot)) return;

  for (const forbidden of [
    "login/index.html",
    "activate/index.html",
    "dashboard/index.html",
    "dashboard/activity/index.html",
  ]) {
    assert.equal(fs.existsSync(path.join(distRoot, forbidden)), false, `should not prerender ${forbidden}`);
  }

  const sitemaps = fs.readdirSync(distRoot).filter((name) => /^sitemap.*\.xml$/.test(name));
  for (const file of sitemaps) {
    const xml = fs.readFileSync(path.join(distRoot, file), "utf8");
    for (const prefix of ["/login", "/activate", "/dashboard", "/api/"]) {
      assert.equal(xml.includes(prefix), false, `${file} must not include ${prefix}`);
    }
  }
});

test("library groups memberships with the saved poster and preserves independent titles", () => {
  const rows = groupEntries("library", [
    {kind:"membership",titleId:"one",payload:{containerId:"watchlist"}},
    {kind:"item",titleId:"two",payload:{title:"Dexter"}},
    {kind:"collection",recordId:"c",payload:{name:"Favorites"}},
    {kind:"membership",titleId:"one",payload:{containerId:"c"}},
    {kind:"item",titleId:"one",media:{kind:"series",title:"Dexter"},payload:{poster:"https://example.org/a.jpg"}},
  ]);
  assert.equal(rows.length,3);
  assert.deepEqual(rows[0].collections,["Watchlist","Favorites"]);
  assert.equal(rows[0].related.length,2);
  assert.equal(entryDetails(rows[0]).poster,"https://example.org/a.jpg");
  assert.equal(entryDetails(rows[0]).details,"Series");
});

test("continue watching uses the current episode and its matching checkpoint", () => {
  const [entry] = groupEntries("progress", [
    {kind:"checkpoint",titleId:"one",recordId:"old",payload:{positionMs:99,durationMs:100}},
    {kind:"resume",titleId:"one",payload:{checkpointId:"now",card:{title:"Dexter",seasonNumber:2,episodeNumber:8}}},
    {kind:"checkpoint",titleId:"one",recordId:"now",payload:{positionMs:25,durationMs:100}},
  ]);
  assert.equal(entry.progress,25);
  assert.match(entryDetails(entry).details,/S2 · E8 · 25% watched/);
});
