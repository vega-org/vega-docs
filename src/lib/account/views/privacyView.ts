import { apiJson, showNotice } from "../clientApi";
import type { SyncSummary } from "../types";

export function initPrivacyView(): void {
  const root = document.getElementById("privacy-root");
  if (!root) return;
  const profileId = root.dataset.profileId || "";
  const notice = document.getElementById("privacy-notice");
  const clearSelect = document.getElementById("clear-category-select") as HTMLSelectElement | null;
  const clearPreview = document.getElementById("clear-category-preview");

  let summaryCategories: SyncSummary["categories"] = [];

  function updateClearPreview(): void {
    if (!clearSelect || !clearPreview) return;
    const cat = summaryCategories.find((c) => c.category === clearSelect.value);
    clearPreview.textContent = cat
      ? `Will clear ${cat.recordCount} active record(s) from "${cat.category}" (generation ${cat.generation} -> ${cat.generation + 1}).`
      : "No active records in this category.";
  }

  async function loadAll(): Promise<void> {
    try {
      const summary = await apiJson<SyncSummary>(
        `/profiles/${encodeURIComponent(profileId)}/sync/summary`,
      );
      summaryCategories = summary.categories;
      updateClearPreview();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not load account data.", "error");
    }
  }

  clearSelect?.addEventListener("change", updateClearPreview);

  document.getElementById("clear-category-btn")?.addEventListener("click", async () => {
    if (!clearSelect) return;
    const cat = clearSelect.value;
    if (!window.confirm(`Clear all cloud records in "${cat}"? This bumps the category generation.`)) {
      return;
    }
    try {
      await apiJson(`/profiles/${encodeURIComponent(profileId)}/sync/categories/${encodeURIComponent(cat)}`, {
        method: "DELETE",
      });
      showNotice(notice, `Cleared cloud category "${cat}".`, "ok");
      await loadAll();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Clear failed.", "error");
    }
  });

  document.getElementById("export-data-btn")?.addEventListener("click", async () => {
    try {
      const data = await apiJson("/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vega-account-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showNotice(notice, "Account export downloaded (avatar settings only, no image files).", "ok");
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Export failed.", "error");
    }
  });

  document.getElementById("delete-account-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const data = new FormData(form);
    const confirmUsername = String(data.get("confirmUsername") || "").trim();
    const password = String(data.get("password") || "");
    if (
      !window.confirm(
        "Permanently delete your Vega account and all cloud data? This cannot be undone.",
      )
    ) {
      return;
    }
    try {
      await apiJson("/me", {
        method: "DELETE",
        bodyObj: { confirmUsername, ...(password ? { password } : {}) },
      });
      window.location.href = "/";
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Account deletion failed.", "error");
    }
  });

  void loadAll();
}
