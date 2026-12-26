import { entryDetails, groupEntries, type Entry } from "../dataEntries";
import { validatePublicAvatarUrl } from "../iconPresets";
import { apiJson, escapeHtml, formatDateTime, generateOpId, showNotice } from "../clientApi";
import type { PushOpOutcome, SyncRecordItem, SyncSummary } from "../types";
import { dataCategories, selectedDataCategory } from "../dashboardCategories";

type PruneMode = "delete_oldest" | "keep_recent" | "older_than";

interface PruneResponse {
  category: string;
  generation: number;
  head: number;
  deletedCount: number;
  remainingCount: number;
  dryRun: boolean;
}

export function initDataView(): void {
  const root = document.getElementById("data-root");
  if (!root) return;
  const profileId = root.dataset.profileId || "";
  const tabsWrap = document.getElementById("data-category-tabs");
  const searchInput = document.getElementById("data-search") as HTMLInputElement;
  const listEl = document.getElementById("data-records-list");
  const hintEl = document.getElementById("data-category-hint");
  const notice = document.getElementById("data-notice");

  const bulkBar = document.getElementById("data-bulk-bar");
  const bulkCountEl = document.getElementById("data-bulk-count");
  const selectPageBtn = document.getElementById("data-select-page");
  const clearSelBtn = document.getElementById("data-clear-selection");
  const deleteSelBtn = document.getElementById("data-delete-selected") as HTMLButtonElement | null;

  const pruneOpenBtn = document.getElementById("data-prune-open");
  const pruneDialog = document.getElementById("prune-dialog") as HTMLDialogElement | null;
  const pruneForm = document.getElementById("prune-form") as HTMLFormElement | null;
  const pruneCloseBtn = document.getElementById("prune-close");
  const pruneCancelBtn = document.getElementById("prune-cancel");
  const pruneConfirmBtn = document.getElementById("prune-confirm") as HTMLButtonElement | null;
  const pruneCategoryNote = document.getElementById("prune-category-note");
  const pruneCountPanel = document.getElementById("prune-count-panel");
  const pruneCountLabel = document.getElementById("prune-count-label");
  const pruneCountInput = document.getElementById("prune-count-input") as HTMLInputElement | null;
  const pruneAgePanel = document.getElementById("prune-age-panel");
  const prunePreviewEl = document.getElementById("prune-preview");
  const pruneNotice = document.getElementById("prune-notice");

  const requested = new URLSearchParams(location.search).get("category");
  let activeCategory = selectedDataCategory(requested);
  let summaryMap = new Map<string, { generation: number; head: number; recordCount: number }>();
  let currentPageRecords: Entry[] = [];
  const selectedRecords = new Map<string, Entry>();

  const cache = new Map<string, Entry[]>();
  let pruneMode: PruneMode = "delete_oldest";
  let pruneDays = 180;
  let prunePreviewSeq = 0;

  function recordKey(rec: SyncRecordItem): string {
    return `${rec.kind}:${rec.recordId}`;
  }

  function updateBulkBar(): void {
    const count = selectedRecords.size;
    if (bulkBar) bulkBar.hidden = count === 0;
    if (bulkCountEl) bulkCountEl.textContent = `${count.toLocaleString()} selected`;
    if (deleteSelBtn) deleteSelBtn.disabled = count === 0;
  }

  function clearSelection(): void {
    selectedRecords.clear();
    listEl?.querySelectorAll<HTMLInputElement>("input[data-sel-rec]").forEach((cb) => {
      cb.checked = false;
    });
    updateBulkBar();
  }

  function categoryHint(category: string): string {
    if (category === "library") return "Each title appears once, with all its collections.";
    if (category === "history")
      return "Removing a history entry keeps your place in Continue watching.";
    if (category === "progress")
      return "Removing a resume point keeps your watch history intact.";
    if (category === "feed")
      return "Use Up and Down to reorder your feed. Catalogs stay saved if a provider is missing.";
    return "Changes sync to devices that have this category enabled.";
  }

  const tabs = tabsWrap?.querySelectorAll<HTMLButtonElement>("[data-cat]");
  function renderTabs(): void {
    tabs?.forEach((button) => {
      const category = selectedDataCategory(button.dataset.cat ?? null);
      button.setAttribute("aria-pressed", String(category === activeCategory));
      const count = button.querySelector("span");
      if (count) count.textContent = cache.get(category)?.length.toLocaleString() ?? "";
    });
  }

  tabs?.forEach((button) => {
    button.addEventListener("click", () => {
      activeCategory = selectedDataCategory(button.dataset.cat ?? null);
      clearSelection();
      searchInput.value = "";
      const url = new URL(location.href);
      url.searchParams.set("category", activeCategory);
      history.replaceState(history.state, "", url);
      renderTabs();
      void loadRecords();
    });
  });
  renderTabs();

  async function removeEntries(entries: Entry[]): Promise<void> {
    if (!entries.length) return;
    const category = activeCategory;
    const target = entries.length === 1 ? '“' + entryDetails(entries[0]).title + '”' : entries.length + " selected entries";
    const scope = category === "library" ? " from your library and its collections" :
      category === "progress" ? " and all saved playback positions for the selected titles" : "";
    if (!window.confirm("Permanently remove " + target + scope + " across synced devices?")) return;
    const items = entries.flatMap(entry => [entry, ...(entry.related ?? [])]);
    if (deleteSelBtn) deleteSelBtn.disabled = true;
    let info = summaryMap.get(activeCategory) || { generation: 1, head: 0, recordCount: 0 };
    let failed = 0;

    try {
      for (let i = 0; i < items.length; i += 100) {
        const batch = items.slice(i, i + 100);
        const res = await apiJson<{ results: PushOpOutcome[] }>(
          `/profiles/${encodeURIComponent(profileId)}/sync/push`,
          {
            method: "POST",
            bodyObj: {
              operations: batch.map((rec) => ({
                opId: generateOpId("del"),
                category,
                generation: info.generation,
                cursor: info.head,
                kind: rec.kind,
                recordId: rec.recordId,
                baseRevision: rec.revision,
                titleId: null,
                episodeId: null,
                payload: null,
                deleted: true,
              })),
            },
          },
        );
        for (const out of res.results) {
          if (out.status === "accepted") {
            if (typeof out.revision === "number" && out.revision > info.head) {
              info = { ...info, head: out.revision };
            }
          } else {
            failed += 1;
          }
        }
      }
      if (activeCategory === category && entries.length === selectedRecords.size && entries.every(row => selectedRecords.has(recordKey(row)))) clearSelection();
      else if (activeCategory === category) {
        for (const row of entries) selectedRecords.delete(recordKey(row));
        updateBulkBar();
      }
      else updateBulkBar();
      if (failed === 0) {
        showNotice(notice, `Removed ${target}.`, "ok");
      } else {
        showNotice(
          notice,
          `Some changes could not be applied. Refreshing your data.`,
          "warn",
        );
      }
      await loadSummaryAndRecords();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Batch delete failed.", "error");
      updateBulkBar();
    }
  }

  selectPageBtn?.addEventListener("click", () => {
    for (const rec of currentPageRecords) {
      selectedRecords.set(recordKey(rec), rec);
    }
    listEl?.querySelectorAll<HTMLInputElement>("input[data-sel-rec]").forEach((cb) => {
      cb.checked = true;
    });
    updateBulkBar();
  });

  clearSelBtn?.addEventListener("click", clearSelection);
  deleteSelBtn?.addEventListener("click", () => void removeEntries([...selectedRecords.values()]));

  function buildPrunePayload(dryRun: boolean): Record<string, unknown> | null {
    if (pruneMode === "older_than") {
      const beforeMs = Math.max(0, Date.now() - pruneDays * 24 * 60 * 60 * 1000);
      return { mode: "older_than", beforeMs, dryRun };
    }
    const raw = Number(pruneCountInput?.value ?? "");
    const min = pruneMode === "keep_recent" ? 0 : 1;
    if (!Number.isInteger(raw) || raw < min || raw > 10_000) {
      return null;
    }
    return pruneMode === "delete_oldest"
      ? { mode: "delete_oldest", count: raw, dryRun }
      : { mode: "keep_recent", keep: raw, dryRun };
  }

  async function refreshPrunePreview(): Promise<void> {
    const payload = buildPrunePayload(true);
    if (!payload) {
      if (prunePreviewEl) {
        prunePreviewEl.textContent = "Enter a valid number between 1 and 10,000.";
      }
      if (pruneConfirmBtn) pruneConfirmBtn.disabled = true;
      return;
    }
    const seq = ++prunePreviewSeq;
    if (prunePreviewEl) prunePreviewEl.textContent = "Calculating…";
    if (pruneConfirmBtn) pruneConfirmBtn.disabled = true;

    try {
      const res = await apiJson<PruneResponse>(
        `/profiles/${encodeURIComponent(profileId)}/sync/categories/${encodeURIComponent(activeCategory)}/prune`,
        { method: "POST", bodyObj: payload },
      );
      if (seq !== prunePreviewSeq) return;
      if (prunePreviewEl) {
        if (res.deletedCount === 0) {
          prunePreviewEl.textContent = `No matching entries to remove in ${dataCategories[activeCategory]}.`;
        } else {
          prunePreviewEl.innerHTML = `<strong class="text-white acct-tnum">${res.deletedCount.toLocaleString()}</strong> ${
            res.deletedCount === 1 ? "entry" : "entries"
          } will be permanently deleted; <strong class="text-white acct-tnum">${res.remainingCount.toLocaleString()}</strong> most recent will be kept.`;
        }
      }
      if (pruneConfirmBtn) {
        pruneConfirmBtn.disabled = res.deletedCount === 0;
        pruneConfirmBtn.textContent =
          res.deletedCount > 0
            ? `Delete ${res.deletedCount.toLocaleString()} ${res.deletedCount === 1 ? "entry" : "entries"}`
            : "Delete entries";
      }
    } catch (err) {
      if (seq !== prunePreviewSeq) return;
      if (prunePreviewEl) {
        prunePreviewEl.textContent = err instanceof Error ? err.message : "Could not calculate preview.";
      }
    }
  }

  function setPruneMode(next: PruneMode): void {
    pruneMode = next;
    pruneDialog?.querySelectorAll<HTMLButtonElement>("[data-prune-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.pruneMode === next));
    });
    if (pruneCountPanel) pruneCountPanel.hidden = next === "older_than";
    if (pruneAgePanel) pruneAgePanel.hidden = next !== "older_than";
    if (pruneCountLabel) {
      pruneCountLabel.textContent =
        next === "delete_oldest"
          ? "Number of oldest entries to delete"
          : "Number of most recent entries to keep";
    }
    if (pruneCountInput) {
      pruneCountInput.min = next === "keep_recent" ? "0" : "1";
    }
    void refreshPrunePreview();
  }

  pruneDialog?.querySelectorAll<HTMLButtonElement>("[data-prune-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.pruneMode as PruneMode;
      if (mode) setPruneMode(mode);
    });
  });

  pruneDialog?.querySelectorAll<HTMLButtonElement>("[data-prune-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (pruneCountInput && btn.dataset.prunePreset) {
        pruneCountInput.value = btn.dataset.prunePreset;
        void refreshPrunePreview();
      }
    });
  });

  pruneDialog?.querySelectorAll<HTMLButtonElement>("[data-prune-days]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const days = Number(btn.dataset.pruneDays);
      if (!Number.isFinite(days)) return;
      pruneDays = days;
      pruneDialog.querySelectorAll<HTMLButtonElement>("[data-prune-days]").forEach((b) => {
        b.setAttribute("aria-pressed", String(Number(b.dataset.pruneDays) === days));
      });
      void refreshPrunePreview();
    });
  });

  pruneCountInput?.addEventListener("input", () => void refreshPrunePreview());

  pruneOpenBtn?.addEventListener("click", () => {
    if (!pruneDialog) return;
    if (pruneNotice) pruneNotice.className = "hidden";
    if (pruneCategoryNote) {
      pruneCategoryNote.textContent = `Clean up synced entries in ${dataCategories[activeCategory]}. Deletions sync across all linked devices.`;
    }
    pruneDialog.showModal();
    setPruneMode(pruneMode);
  });

  const closePrune = () => pruneDialog?.close();
  pruneCloseBtn?.addEventListener("click", closePrune);
  pruneCancelBtn?.addEventListener("click", closePrune);
  pruneDialog?.addEventListener("click", (event) => {
    if (event.target === pruneDialog) closePrune();
  });

  pruneForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = buildPrunePayload(false);
    if (!payload) return;
    if (pruneConfirmBtn) {
      pruneConfirmBtn.disabled = true;
      pruneConfirmBtn.textContent = "Deleting…";
    }
    try {
      const res = await apiJson<PruneResponse>(
        `/profiles/${encodeURIComponent(profileId)}/sync/categories/${encodeURIComponent(activeCategory)}/prune`,
        { method: "POST", bodyObj: payload },
      );
      closePrune();
      clearSelection();
      showNotice(
        notice,
        `Removed ${res.deletedCount.toLocaleString()} ${res.deletedCount === 1 ? "entry" : "entries"} from ${dataCategories[activeCategory]} (${res.remainingCount.toLocaleString()} kept).`,
        "ok",
      );
      await loadSummaryAndRecords();
    } catch (err) {
      showNotice(pruneNotice, err instanceof Error ? err.message : "Cleanup failed.", "error");
      void refreshPrunePreview();
    }
  });

  async function moveOrderItem(orderRec: SyncRecordItem, index: number, delta: -1 | 1): Promise<void> {
    const key = Array.isArray(orderRec.payload?.catalogIds) ? "catalogIds" : "orderedIds";
    const list = Array.isArray(orderRec.payload?.[key]) ? [...(orderRec.payload![key] as string[])] : [];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    const info = summaryMap.get(activeCategory) || { generation: 1, head: 0, recordCount: 0 };

    try {
      const res = await apiJson<{ results: PushOpOutcome[] }>(
        `/profiles/${encodeURIComponent(profileId)}/sync/push`,
        {
          method: "POST",
          bodyObj: {
            operations: [
              {
                opId: generateOpId("ord"),
                category: activeCategory,
                generation: info.generation,
                cursor: info.head,
                kind: orderRec.kind,
                recordId: orderRec.recordId,
                baseRevision: orderRec.revision,
                titleId: null,
                episodeId: null,
                payload: { ...orderRec.payload, [key]: list },
                deleted: false,
              },
            ],
          },
        },
      );
      if (res.results[0].status === "accepted") {
        showNotice(notice, "Order updated.", "ok");
      } else {
        showNotice(notice, `Order conflict (${res.results[0].status}). Refreshing.`, "warn");
      }
      await loadSummaryAndRecords();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Reorder failed.", "error");
    }
  }

  listEl?.addEventListener("error", event => {
    if (event.target instanceof HTMLImageElement) event.target.remove();
  }, true);
  let loadId = 0;
  async function loadRecords(offset = 0): Promise<void> {
    if (!listEl) return;
    const request = ++loadId;
    listEl.innerHTML = `<div class="px-5 py-4"><div class="vega-skeleton h-4 w-48 rounded"></div></div>`;
    if (hintEl) hintEl.textContent = categoryHint(activeCategory);
    const q = searchInput.value.trim();
    const category = activeCategory;
    try {
      let entries = cache.get(category);
      if (!entries) {
        const records: SyncRecordItem[] = [];
        for (;;) {
          const page = await apiJson<{records: SyncRecordItem[]}>(
            `/profiles/${encodeURIComponent(profileId)}/sync/records/${category}?limit=200&offset=${records.length}`,
          );
          if (request !== loadId) return;
          records.push(...page.records);
          if (page.records.length < 200) break;
        }
        entries = groupEntries(category, records);
        cache.set(category, entries);
        renderTabs();
      }
      const matches = !q ? entries : entries.filter(row => {
        const {title, details} = entryDetails(row);
        return [title,details,...(row.collections ?? [])].join(" ").toLowerCase().includes(q.toLowerCase());
      });
      currentPageRecords = matches.slice(offset, offset + 100);
      if (!matches.length) {
        listEl.innerHTML = `<div class="px-5 py-10 text-center text-sm text-[#9e9996]">${q ? "No matches" : "No entries"} in ${dataCategories[activeCategory]}.</div>`;
        return;
      }

      const labels = new Map(entries.map(item => [item.recordId, entryDetails(item).title]));
      listEl.innerHTML = currentPageRecords
        .map((rec, recIdx) => {
          const isOrder =
            rec.kind === "order" &&
            (Array.isArray(rec.payload?.catalogIds) || Array.isArray(rec.payload?.orderedIds));
          const orderItems = isOrder
            ? ((rec.payload?.catalogIds || rec.payload?.orderedIds) as string[])
            : [];
          const {title: summaryText, details, poster, date} = entryDetails(rec);
          const image = validatePublicAvatarUrl(poster);
          const artwork = rec.titleId || poster ? `<span class="data-poster" aria-hidden="true">
            <span>${escapeHtml(Array.from(summaryText)[0] || "•")}</span>
            ${image.ok ? '<img loading="lazy" referrerpolicy="no-referrer" alt="" src="' + escapeHtml(image.url) + '">' : ""}
          </span>` : "";
          const isChecked = selectedRecords.has(recordKey(rec));

          const orderControls = isOrder
            ? `<div class="acct-list mt-3 overflow-hidden rounded-lg border border-white/[0.085] bg-[#0a0a0a]">${orderItems
                .map(
                  (id, idx) => `
                    <div class="flex items-center justify-between px-3 py-2 text-xs">
                      <span class="text-[#f3f1f0]">${escapeHtml(labels.get(id) || "Catalog " + (idx + 1))}</span>
                      <div class="flex gap-1">
                        <button type="button" data-move-rec="${recIdx}" data-move-idx="${idx}" data-move-delta="-1" class="acct-btn acct-btn-ghost acct-btn-sm h-7 px-2">Up</button>
                        <button type="button" data-move-rec="${recIdx}" data-move-idx="${idx}" data-move-delta="1" class="acct-btn acct-btn-ghost acct-btn-sm h-7 px-2">Down</button>
                      </div>
                    </div>`,
                )
                .join("")}</div>`
            : "";

          return `
            <div class="acct-row px-5 py-3.5">
              <div class="data-entry">
                <input type="checkbox" data-sel-rec="${recIdx}" aria-label="Select ${escapeHtml(summaryText)}"
                  class="h-4 w-4 shrink-0 cursor-pointer accent-[var(--acct-accent)]" ${isChecked ? "checked" : ""} />
                ${artwork}
                <div class="data-copy">
                  <strong>${escapeHtml(summaryText)}</strong>
                  ${details ? '<div>' + escapeHtml(details) + '</div>' : ""}
                  <div class="data-meta">
                    ${(rec.collections ?? []).map(name => '<span class="acct-badge acct-badge-accent">' + escapeHtml(name) + '</span>').join("")}
                    <span>${category === "library" ? "Added " : ""}${escapeHtml(formatDateTime(date))}</span>
                  </div>
                  ${rec.progress != null ? '<progress max="100" value="' + rec.progress + '" aria-label="Watched"></progress>' : ""}
                </div>
                <button type="button" data-del-rec="${recIdx}" aria-label="Remove ${escapeHtml(summaryText)}" class="acct-btn acct-btn-danger acct-btn-sm">Remove</button>
              </div>
              ${orderControls}
            </div>`;
        })
        .join("");

      if (offset || matches.length > offset + 100) {
        const pages = document.createElement("div");
        pages.className = "flex justify-between gap-3 px-5 py-3";
        for (const [label, next] of [
          ["Previous", offset - 100],
          ["Next", offset + 100],
        ] as const) {
          if (next < 0 || (next > offset && matches.length <= offset + 100)) continue;
          const button = document.createElement("button");
          button.type = "button";
          button.className = "acct-btn acct-btn-secondary acct-btn-sm";
          button.textContent = label;
          button.addEventListener("click", () => void loadRecords(next));
          pages.append(button);
        }
        listEl.append(pages);
      }

      listEl.querySelectorAll<HTMLInputElement>("input[data-sel-rec]").forEach((cb) => {
        cb.addEventListener("change", () => {
          const rec = currentPageRecords[Number(cb.dataset.selRec)];
          if (!rec) return;
          if (cb.checked) {
            selectedRecords.set(recordKey(rec), rec);
          } else {
            selectedRecords.delete(recordKey(rec));
          }
          updateBulkBar();
        });
      });

      listEl.querySelectorAll<HTMLButtonElement>("[data-del-rec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const rec = currentPageRecords[Number(btn.dataset.delRec)];
          if (rec) void removeEntries([rec]);
        });
      });

      listEl.querySelectorAll<HTMLButtonElement>("[data-move-rec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const rec = currentPageRecords[Number(btn.dataset.moveRec)];
          const idx = Number(btn.dataset.moveIdx);
          const delta = Number(btn.dataset.moveDelta) as -1 | 1;
          if (rec) void moveOrderItem(rec, idx, delta);
        });
      });
    } catch (err) {
      if (request !== loadId) return;
      listEl.textContent = "";
      showNotice(notice, err instanceof Error ? err.message : "Could not load records.", "error");
    }
  }

  async function loadSummaryAndRecords(): Promise<void> {
    cache.clear();
    ++loadId;
    try {
      const summary = await apiJson<SyncSummary>(
        `/profiles/${encodeURIComponent(profileId)}/sync/summary`,
      );
      summaryMap = new Map(
        summary.categories.map((c) => [
          c.category,
          { generation: c.generation || 1, head: c.head, recordCount: c.recordCount },
        ]),
      );
      renderTabs();
      await loadRecords();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not load summary.", "error");
    }
  }

  searchInput.addEventListener("input", () => void loadRecords());
  void loadSummaryAndRecords();
}
