import { apiJson, formatDateTime, showNotice } from "../clientApi";
import {
  DEFAULT_DICEBEAR_STYLE,
  DEFAULT_PRESET_ICON_ID,
  computeGravatarUrl,
  generateRandomDiceBearSeed,
  getPresetSvg,
  makeDiceBearPresetId,
  parseDiceBearPresetId,
  renderAvatarMarkup,
  sanitizeDiceBearSeed,
  validatePublicAvatarUrl,
  type DiceBearStyleId,
} from "../iconPresets";
import type { IconType, ProfileData, SyncSummary } from "../types";

export function initOverviewView(): void {
  const root = document.getElementById("overview-root");
  if (!root) return;
  const profileId = root.dataset.profileId || "";

  initUsernameForm();
  initIconPicker();
  document.querySelector("#overview-sync-error button")?.addEventListener("click", () => void loadSyncCounts(profileId));
  void loadSyncCounts(profileId);
}

function initUsernameForm(): void {
  const form = document.getElementById("username-form") as HTMLFormElement | null;
  const input = document.getElementById("username-input") as HTMLInputElement | null;
  const notice = document.getElementById("username-notice");
  const dialog = document.querySelector<HTMLDialogElement>("#username-dialog");
  if (!form || !input || !dialog) return;
  const save = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  document.getElementById("edit-username")?.addEventListener("click", () => {
    form.reset();
    notice?.classList.add("hidden");
    dialog.showModal();
  });
  document.getElementById("username-cancel")?.addEventListener("click", () => dialog.close());

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = input.value.trim();
    if (!username) {
      showNotice(notice, "Enter a username.", "error");
      return;
    }
    save.disabled = true;
    try {
      const res = await apiJson<{ username: string }>("/me", {
        method: "PATCH",
        bodyObj: { username },
      });
      input.defaultValue = res.username;
      document.querySelectorAll("[data-username]").forEach((el) => {
        el.textContent = "@" + res.username;
      });
      dialog.close();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not update username.", "error");
    } finally {
      save.disabled = false;
    }
  });
}

function initIconPicker(): void {
  const root = document.getElementById("icon-picker");
  const dialog = document.querySelector<HTMLDialogElement>("#profile-dialog");
  const save = document.querySelector<HTMLButtonElement>("#icon-save-btn");
  if (!root || !dialog || !save) return;

  const profileId = root.dataset.profileId || "";
  const verifiedEmail = root.dataset.verifiedEmail || "";
  const preview = document.getElementById("icon-preview");
  const notice = document.getElementById("icon-picker-notice");
  const displayNameInput = document.getElementById("profile-display-name") as HTMLInputElement | null;
  const seedInput = document.getElementById("icon-seed-input") as HTMLInputElement | null;
  const urlInput = document.getElementById("icon-url-input") as HTMLInputElement | null;
  const modeButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-icon-mode]"));
  const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-icon-panel]"));
  const styleButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-dicebear-style]"));

  const initialParsed = parseDiceBearPresetId(root.dataset.initialPreset || DEFAULT_PRESET_ICON_ID);
  let savedType = (root.dataset.initialType as IconType) || "preset";
  let savedStyle: DiceBearStyleId =
    (root.dataset.initialStyle as DiceBearStyleId) || initialParsed.style;
  let savedSeed = root.dataset.initialSeed || initialParsed.seed;
  let savedUrl = root.dataset.initialUrl || "";
  let savedName = root.dataset.initialDisplayName || "";

  let mode: IconType = savedType;
  let selectedStyle: DiceBearStyleId = savedStyle;
  let lastRenderedSeed = "";

  function currentSeed(): string {
    return sanitizeDiceBearSeed(seedInput?.value || displayNameInput?.value || savedName || "orbit");
  }

  function updateStylePreviews(seed: string): void {
    if (seed === lastRenderedSeed) return;
    lastRenderedSeed = seed;
    styleButtons.forEach((btn) => {
      const styleId = btn.dataset.dicebearStyle as DiceBearStyleId | undefined;
      const slot = btn.querySelector<HTMLElement>("[data-style-preview]");
      if (styleId && slot) {
        slot.innerHTML = getPresetSvg(makeDiceBearPresetId(styleId, seed));
      }
    });
  }

  async function renderPreview(): Promise<void> {
    if (!preview) return;
    const label = displayNameInput?.value.trim() || savedName || "Vega";
    const seed = currentSeed();
    updateStylePreviews(seed);
    if (mode === "preset") {
      preview.innerHTML = getPresetSvg(makeDiceBearPresetId(selectedStyle, seed));
      return;
    }
    if (mode === "url") {
      const candidate = urlInput?.value.trim() || "";
      const checked = validatePublicAvatarUrl(candidate);
      if (!checked.ok) {
        preview.innerHTML = getPresetSvg(DEFAULT_PRESET_ICON_ID);
        return;
      }
      preview.innerHTML = renderAvatarMarkup(
        {
          iconType: "url",
          presetId: null,
          url: checked.url,
          gravatarUrl: null,
          fallbackPresetId: DEFAULT_PRESET_ICON_ID,
        },
        label,
        "h-full w-full",
      );
      return;
    }
    if (!verifiedEmail) {
      preview.innerHTML = getPresetSvg(DEFAULT_PRESET_ICON_ID);
      return;
    }
    const gravatarUrl = await computeGravatarUrl(verifiedEmail);
    preview.innerHTML = renderAvatarMarkup(
      {
        iconType: "gravatar",
        presetId: null,
        url: null,
        gravatarUrl,
        fallbackPresetId: DEFAULT_PRESET_ICON_ID,
      },
      label,
      "h-full w-full",
    );
  }

  function applyModeUI(): void {
    modeButtons.forEach((btn) => {
      const active = btn.dataset.iconMode === mode;
      btn.setAttribute("aria-pressed", String(active));
    });
    panels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.iconPanel !== mode);
    });
    styleButtons.forEach((btn) => {
      const selected = mode === "preset" && btn.dataset.dicebearStyle === selectedStyle;
      btn.setAttribute("aria-pressed", String(selected));
    });
    void renderPreview();
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.iconMode as IconType | undefined;
      if (next) {
        mode = next;
        applyModeUI();
      }
    });
  });

  styleButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const styleId = btn.dataset.dicebearStyle as DiceBearStyleId | undefined;
      if (styleId) {
        selectedStyle = styleId;
        mode = "preset";
        applyModeUI();
      }
    });
  });

  seedInput?.addEventListener("input", () => {
    if (mode === "preset") void renderPreview();
  });

  document.getElementById("icon-randomize-btn")?.addEventListener("click", () => {
    if (seedInput) {
      seedInput.value = generateRandomDiceBearSeed();
    }
    mode = "preset";
    applyModeUI();
  });

  urlInput?.addEventListener("input", () => {
    if (mode === "url") void renderPreview();
  });

  document.getElementById("icon-cancel-btn")?.addEventListener("click", () => dialog.close());
  document.getElementById("profile-close")?.addEventListener("click", () => dialog.close());
  document.getElementById("edit-profile")?.addEventListener("click", () => {
    mode = savedType;
    selectedStyle = savedStyle;
    if (seedInput) seedInput.value = savedSeed;
    if (urlInput) urlInput.value = savedUrl;
    if (displayNameInput) displayNameInput.value = savedName;
    notice?.classList.add("hidden");
    dialog.showModal();
    applyModeUI();
    root.querySelector(".dialog-body")?.scrollTo(0, 0);
  });

  document.getElementById("icon-reset-btn")?.addEventListener("click", () => {
    mode = "preset";
    selectedStyle = DEFAULT_DICEBEAR_STYLE;
    if (seedInput) {
      seedInput.value = sanitizeDiceBearSeed(displayNameInput?.value || savedName || "orbit");
    }
    if (urlInput) urlInput.value = "";
    applyModeUI();
  });

  save.addEventListener("click", async () => {
    const displayName = displayNameInput?.value.trim();
    if (!displayName) {
      showNotice(notice, "Display name cannot be empty.", "error");
      return;
    }

    let iconPayload: { iconType: "preset"; iconValue: string } | { iconType: "url"; iconValue: string } | { iconType: "gravatar" };
    if (mode === "preset") {
      iconPayload = {
        iconType: "preset",
        iconValue: makeDiceBearPresetId(selectedStyle, seedInput?.value || displayName),
      };
    } else if (mode === "url") {
      const checked = validatePublicAvatarUrl(urlInput?.value || "");
      if (!checked.ok) {
        showNotice(notice, checked.reason, "error");
        return;
      }
      iconPayload = { iconType: "url", iconValue: checked.url };
    } else {
      if (!verifiedEmail) {
        showNotice(notice, "Verify your email before enabling Gravatar.", "error");
        return;
      }
      iconPayload = { iconType: "gravatar" };
    }

    save.disabled = true;
    try {
      const res = await apiJson<{ profile: ProfileData }>(`/profiles/${encodeURIComponent(profileId)}`, {
        method: "PATCH",
        bodyObj: { displayName, icon: iconPayload },
      });
      const parsed = parseDiceBearPresetId(res.profile.icon.presetId || DEFAULT_PRESET_ICON_ID);
      savedType = res.profile.icon.iconType;
      savedStyle = parsed.style;
      savedSeed = parsed.seed;
      savedUrl = res.profile.icon.url || "";
      savedName = res.profile.displayName;
      document.querySelectorAll("[data-display-name]").forEach((el) => {
        el.textContent = savedName;
      });
      document.querySelectorAll("[data-header-avatar]").forEach((slot) => {
        slot.innerHTML = renderAvatarMarkup(res.profile.icon, savedName, "size-full");
      });
      dialog.close();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not save profile.", "error");
    } finally {
      save.disabled = false;
    }
  });
}

async function loadSyncCounts(profileId: string): Promise<void> {
  const container = document.getElementById("overview-categories");
  const lastSync = document.getElementById("overview-last-sync");
  const total = document.getElementById("overview-total-records");
  const error = document.getElementById("overview-sync-error");
  if (!container || !lastSync || !total || !error) return;
  const counts = container.querySelectorAll<HTMLElement>("[data-record-count]");
  error.hidden = true;
  container.setAttribute("aria-busy", "true");
  lastSync.textContent = "…";
  try {
    const summary = await apiJson<SyncSummary>("/profiles/" + encodeURIComponent(profileId) + "/sync/summary");
    const categories = new Map(summary.categories.map((cat) => [cat.category, cat]));
    let records = 0;
    let latest = 0;
    for (const el of counts) {
      const category = categories.get(el.dataset.recordCount!);
      const count = category?.recordCount ?? 0;
      records += count;
      latest = Math.max(latest, category?.device.lastSuccessAt ?? 0);
      el.textContent = count.toLocaleString();
    }
    total.textContent = records.toLocaleString() + (records === 1 ? " record" : " records");
    lastSync.textContent = latest ? formatDateTime(latest) : "Never";
  } catch {
    error.hidden = false;
    lastSync.textContent = "Unavailable";
    counts.forEach((el) => { el.textContent = "—"; });
  } finally {
    container.setAttribute("aria-busy", "false");
  }
}
