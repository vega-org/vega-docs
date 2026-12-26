import { Avatar, Style, type StyleDefinition, type StyleOptions } from "@dicebear/core/lite";
import botttsNeutralDef from "@dicebear/styles/bottts-neutral.json";
import catsDef from "@dicebear/styles/cats.json";
import crittersDef from "@dicebear/styles/critters.json";
import dogsDef from "@dicebear/styles/dogs.json";
import dylanDef from "@dicebear/styles/dylan.json";
import funEmojiDef from "@dicebear/styles/fun-emoji.json";
import loreleiNeutralDef from "@dicebear/styles/lorelei-neutral.json";
import micahDef from "@dicebear/styles/micah.json";
import moodsDef from "@dicebear/styles/moods.json";
import pixelArtDef from "@dicebear/styles/pixel-art.json";
import planetsDef from "@dicebear/styles/planets.json";
import shapesDef from "@dicebear/styles/shapes.json";
import thumbsDef from "@dicebear/styles/thumbs.json";
import voxelBotDef from "@dicebear/styles/voxel-bot.json";
import type { ProfileIconDisplay } from "./types";

export const ANIMATED_DICEBEAR_STYLE_IDS = [
  "critters",
  "cats",
  "dogs",
  "planets",
  "voxel-bot",
  "moods",
  "thumbs",
  "shapes",
] as const;

export type AnimatedDiceBearStyleId = (typeof ANIMATED_DICEBEAR_STYLE_IDS)[number];

export const STATIC_DICEBEAR_STYLE_IDS = [
  "bottts-neutral",
  "fun-emoji",
  "dylan",
  "lorelei-neutral",
  "micah",
  "pixel-art",
] as const;

export const DICEBEAR_STYLE_IDS = [
  ...ANIMATED_DICEBEAR_STYLE_IDS,
  ...STATIC_DICEBEAR_STYLE_IDS,
] as const;

export type DiceBearStyleId = (typeof DICEBEAR_STYLE_IDS)[number];
export const DEFAULT_DICEBEAR_STYLE: DiceBearStyleId = "thumbs";

export interface DiceBearStyleOption {
  id: DiceBearStyleId;
  label: string;
  animated: boolean;
}

export const ANIMATED_DICEBEAR_STYLE_OPTIONS: ReadonlyArray<DiceBearStyleOption> = [
  { id: "critters", label: "Critters", animated: true },
  { id: "cats", label: "Cats", animated: true },
  { id: "dogs", label: "Dogs", animated: true },
  { id: "planets", label: "Planets", animated: true },
  { id: "voxel-bot", label: "Voxel Bot", animated: true },
  { id: "moods", label: "Moods", animated: true },
  { id: "thumbs", label: "Thumbs", animated: true },
  { id: "shapes", label: "Shapes", animated: true },
];

export const STATIC_DICEBEAR_STYLE_OPTIONS: ReadonlyArray<DiceBearStyleOption> = [
  { id: "bottts-neutral", label: "Bottts", animated: false },
  { id: "fun-emoji", label: "Emoji", animated: false },
  { id: "dylan", label: "Dylan", animated: false },
  { id: "lorelei-neutral", label: "Lorelei", animated: false },
  { id: "micah", label: "Micah", animated: false },
  { id: "pixel-art", label: "Pixel Art", animated: false },
];

export const DICEBEAR_STYLE_OPTIONS: ReadonlyArray<DiceBearStyleOption> = [
  ...ANIMATED_DICEBEAR_STYLE_OPTIONS,
  ...STATIC_DICEBEAR_STYLE_OPTIONS,
];

export const LEGACY_PRESET_ICON_IDS = [
  "vega-orbit",
  "vega-nova",
  "vega-eclipse",
  "vega-prism",
  "vega-comet",
  "vega-nebula",
  "vega-aurora",
  "vega-pulse",
  "vega-quasar",
  "vega-zenith",
  "vega-horizon",
  "vega-starlight",
] as const;

export type LegacyPresetIconId = (typeof LEGACY_PRESET_ICON_IDS)[number];

export const PRESET_ICON_IDS = [
  "thumbs:orbit",
  "critters:nova",
  "cats:luna",
  "dogs:buddy",
  "planets:vega",
  "voxel-bot:spark",
  "moods:sunny",
  "shapes:prism",
  "bottts-neutral:nova",
  "fun-emoji:sunny",
  "dylan:echo",
  "micah:atlas",
] as const;

export type PresetIconId = (typeof PRESET_ICON_IDS)[number];
export const DEFAULT_PRESET_ICON_ID: PresetIconId = "thumbs:orbit";
export const DICEBEAR_SEED_MAX_LENGTH = 48;

const LEGACY_PRESET_TO_DICEBEAR: Record<LegacyPresetIconId, `${DiceBearStyleId}:${string}`> = {
  "vega-orbit": "thumbs:orbit",
  "vega-nova": "bottts-neutral:nova",
  "vega-eclipse": "fun-emoji:sunny",
  "vega-prism": "shapes:prism",
  "vega-comet": "thumbs:comet",
  "vega-nebula": "lorelei-neutral:luna",
  "vega-aurora": "dylan:echo",
  "vega-pulse": "bottts-neutral:spark",
  "vega-quasar": "micah:atlas",
  "vega-zenith": "dylan:kairo",
  "vega-horizon": "pixel-art:pixel",
  "vega-starlight": "micah:zephyr",
};

const PASTEL_BG_STYLES = new Set<DiceBearStyleId>(["lorelei-neutral", "micah", "pixel-art"]);
const SOFT_PASTEL_BACKGROUNDS = ["#b6e3f4", "#c0aede", "#d1d4f9", "#ffd5dc", "#ffdfbf", "#e2f0cb"];

const STYLE_INSTANCES: Record<DiceBearStyleId, Style<unknown>> = {
  critters: new Style(crittersDef as unknown as StyleDefinition),
  cats: new Style(catsDef as unknown as StyleDefinition),
  dogs: new Style(dogsDef as unknown as StyleDefinition),
  planets: new Style(planetsDef as unknown as StyleDefinition),
  "voxel-bot": new Style(voxelBotDef as unknown as StyleDefinition),
  moods: new Style(moodsDef as unknown as StyleDefinition),
  thumbs: new Style(thumbsDef as unknown as StyleDefinition),
  shapes: new Style(shapesDef as unknown as StyleDefinition),
  "bottts-neutral": new Style(botttsNeutralDef as unknown as StyleDefinition),
  "fun-emoji": new Style(funEmojiDef as unknown as StyleDefinition),
  dylan: new Style(dylanDef as unknown as StyleDefinition),
  "lorelei-neutral": new Style(loreleiNeutralDef as unknown as StyleDefinition),
  micah: new Style(micahDef as unknown as StyleDefinition),
  "pixel-art": new Style(pixelArtDef as unknown as StyleDefinition),
};

const MAX_AVATAR_URL_LENGTH = 2048;

export function isAnimatedDiceBearStyle(value: string): value is AnimatedDiceBearStyleId {
  return (ANIMATED_DICEBEAR_STYLE_IDS as readonly string[]).includes(value);
}

export function isDiceBearStyleId(value: string): value is DiceBearStyleId {
  return (DICEBEAR_STYLE_IDS as readonly string[]).includes(value);
}

export function sanitizeDiceBearSeed(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._ -]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, DICEBEAR_SEED_MAX_LENGTH)
    .trim();
  return cleaned || "orbit";
}

export function makeDiceBearPresetId(style: DiceBearStyleId, seed: string): string {
  return `${style}:${sanitizeDiceBearSeed(seed)}`;
}

export function parseDiceBearPresetId(
  value?: string | null,
): { style: DiceBearStyleId; seed: string } {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) {
    return { style: DEFAULT_DICEBEAR_STYLE, seed: "orbit" };
  }
  const mapped = (LEGACY_PRESET_TO_DICEBEAR as Record<string, string | undefined>)[trimmed];
  const canonical = mapped ?? trimmed;
  const sep = canonical.indexOf(":");
  if (sep > 0) {
    const style = canonical.slice(0, sep);
    const seed = canonical.slice(sep + 1);
    if (isDiceBearStyleId(style)) {
      return { style, seed: sanitizeDiceBearSeed(seed) };
    }
  }
  return { style: DEFAULT_DICEBEAR_STYLE, seed: "orbit" };
}

export function generateRandomDiceBearSeed(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function isPrivateOrLoopbackIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) {
    return false;
  }
  const nums = parts.map(Number);
  if (nums.some((n) => n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isDisallowedIpv6(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!clean.includes(":")) return false;
  if (clean === "::" || clean === "::1") return true;
  if (clean.startsWith("fc") || clean.startsWith("fd")) return true;
  if (/^fe[89ab]/i.test(clean)) return true;
  if (clean.startsWith("::ffff:") || clean.startsWith("0:0:0:0:0:ffff:")) return true;
  if (clean.startsWith("ff")) return true;
  return false;
}

export function validatePublicAvatarUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "Image URL cannot be empty." };
  if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
    return { ok: false, reason: `Image URL exceeds ${MAX_AVATAR_URL_LENGTH} characters.` };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "Enter a valid HTTPS URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Only public https:// image URLs are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "URL must not include embedded credentials." };
  }
  const lowerHost = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !lowerHost ||
    lowerHost === "localhost" ||
    lowerHost.endsWith(".localhost") ||
    lowerHost.endsWith(".local") ||
    lowerHost.endsWith(".internal") ||
    isDisallowedIpv6(lowerHost) ||
    isPrivateOrLoopbackIpv4(lowerHost)
  ) {
    return { ok: false, reason: "URL host must be a public internet address." };
  }
  return { ok: true, url: parsed.toString() };
}

export async function computeGravatarUrl(verifiedEmail: string): Promise<string> {
  const bytes = new TextEncoder().encode(verifiedEmail.trim().toLowerCase());
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `https://gravatar.com/avatar/${hex}?s=256&d=404`;
}

export function getPresetSvg(presetId?: string | null, opts?: { animated?: boolean }): string {
  const { style, seed } = parseDiceBearPresetId(presetId);
  const animated = (opts?.animated ?? isAnimatedDiceBearStyle(style)) && isAnimatedDiceBearStyle(style);
  const options: StyleOptions<unknown> = {
    seed,
    idRandomization: true,
    ...(PASTEL_BG_STYLES.has(style) ? { backgroundColor: SOFT_PASTEL_BACKGROUNDS } : {}),
    ...(animated ? { animation: true } : {}),
  };
  const svg = new Avatar(STYLE_INSTANCES[style], options).toString();
  return svg.replace(/^<svg\s/, '<svg class="h-full w-full block" aria-hidden="true" ');
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderAvatarMarkup(
  icon: ProfileIconDisplay,
  displayName: string,
  sizeClass = "h-10 w-10",
): string {
  const fallbackSvg = getPresetSvg(icon.fallbackPresetId || DEFAULT_PRESET_ICON_ID);
  const src =
    icon.iconType === "url"
      ? icon.url
      : icon.iconType === "gravatar"
        ? icon.gravatarUrl
        : null;

  if (!src) {
    return `<span class="inline-flex ${escapeAttr(sizeClass)} shrink-0 overflow-hidden rounded-full border border-white/15" title="${escapeAttr(displayName)}">${getPresetSvg(icon.presetId)}</span>`;
  }

  return `<span class="relative inline-flex ${escapeAttr(sizeClass)} shrink-0 overflow-hidden rounded-full border border-white/15" data-vega-avatar><span class="absolute inset-0">${fallbackSvg}</span><img src="${escapeAttr(src)}" alt="${escapeAttr(displayName)}" referrerpolicy="no-referrer" crossorigin="anonymous" class="relative h-full w-full object-cover" onerror="this.remove()" /></span>`;
}
