import { apiJson, escapeHtml, generateOpId, showNotice } from "../clientApi";
import { inventoryCategories } from "../dashboardCategories";
import type { PushOpOutcome, SyncRecordItem, SyncSummary } from "../types";

export function initSourcesView(): void {
  const root = document.getElementById("sources-root");
  if (!root) return;
  const profileId = root.dataset.profileId || "";
  const notice = document.getElementById("sources-notice");

  let summaryMap = new Map<string, { generation: number; head: number }>();
  let feedCatalogs: SyncRecordItem[] = [];

  function dependentCatalogNames(
    category: "sources" | "providers" | "imports",
    rec: SyncRecordItem,
  ): string[] {
    const names: string[] = [];
    for (const cat of feedCatalogs) {
      const src = (cat.payload?.source || {}) as Record<string, unknown>;
      const name = String(cat.payload?.name || cat.recordId);
      if (
        category === "sources" &&
        src.sourceRef &&
        src.sourceRef === (rec.payload?.sourceId || rec.recordId)
      ) {
        names.push(name);
      } else if (
        category === "providers" &&
        src.providerValue &&
        src.providerValue === rec.payload?.providerValue &&
        (!src.sourceRef || src.sourceRef === rec.payload?.sourceRef)
      ) {
        names.push(name);
      } else if (category === "imports" && src.importedListId && src.importedListId === rec.recordId) {
        names.push(name);
      }
    }
    return names;
  }

  async function removeCloudEntry(
    category: "sources" | "providers" | "imports",
    rec: SyncRecordItem,
  ): Promise<void> {
    const deps = dependentCatalogNames(category, rec);
    if (deps.length > 0) {
      const ok = window.confirm(
        `Removing this cloud entry will leave these Feed catalogs missing a reference:\n- ${deps.join("\n- ")}\n\nYour local installations and third-party accounts will not be changed. Continue?`,
      );
      if (!ok) return;
    }

    const info = summaryMap.get(category) || { generation: 1, head: 0 };
    try {
      const res = await apiJson<{ results: PushOpOutcome[] }>(
        `/profiles/${encodeURIComponent(profileId)}/sync/push`,
        {
          method: "POST",
          bodyObj: {
            operations: [
              {
                opId: generateOpId("srcdel"),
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
              },
            ],
          },
        },
      );
      if (res.results[0].status === "accepted") {
        showNotice(
          notice,
          `Removed cloud entry from ${category}. Local device installations are untouched.`,
          "ok",
        );
      } else {
        showNotice(notice, `Conflict (${res.results[0].status}). Refreshing.`, "warn");
      }
      await load();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not remove entry.", "error");
    }
  }

  function renderSection(
    elementId: string,
    category: "sources" | "providers" | "imports",
    records: SyncRecordItem[],
  ): void {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (records.length === 0) {
      el.innerHTML = `<div class="px-5 py-6 text-sm text-[#787370]">No saved ${category} in your cloud inventory.</div>`;
      return;
    }
    el.innerHTML = records
      .map((rec, idx) => {
        const deps = dependentCatalogNames(category, rec);
        const title = String(
          rec.payload?.displayName || rec.payload?.name || rec.payload?.providerValue || rec.recordId,
        );
        const meta =
          category === "sources"
            ? `Author: ${rec.payload?.author || "Unknown"}`
            : category === "providers"
              ? `Source: ${rec.payload?.sourceRef || "Unknown"} · ${rec.payload?.enabled ? "Enabled" : "Disabled"}`
              : `Service: ${rec.payload?.service || "Unknown"}`;
        return `
          <div class="acct-row flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0">
              <div class="truncate text-sm font-semibold text-white">${escapeHtml(title)}</div>
              <div class="mt-0.5 text-xs text-[#787370]">${escapeHtml(meta)}</div>
              ${deps.length ? `<div class="mt-1.5"><span class="acct-badge acct-badge-warn">Feed: ${escapeHtml(deps.join(", "))}</span></div>` : ""}
            </div>
            <button type="button" data-rm-${category}="${idx}" class="acct-btn acct-btn-danger acct-btn-sm shrink-0">Remove from cloud</button>
          </div>`;
      })
      .join("");

    el.querySelectorAll<HTMLButtonElement>(`[data-rm-${category}]`).forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute(`data-rm-${category}`));
        if (records[idx]) void removeCloudEntry(category, records[idx]);
      });
    });
  }

  async function inventory(category: string, kind?: string) {
    const records: SyncRecordItem[] = [];
    const query = new URLSearchParams({ limit: "200" });
    if (kind) query.set("kind", kind);
    for (;;) {
      query.set("offset", String(records.length));
      const page = await apiJson<{ records: SyncRecordItem[] }>(
        `/profiles/${encodeURIComponent(profileId)}/sync/records/${category}?${query}`,
      );
      records.push(...page.records);
      if (page.records.length < 200) return { records };
    }
  }

  async function load(): Promise<void> {
    try {
      const [summary, sourcesRes, providersRes, importsRes, feedRes] = await Promise.all([
        apiJson<SyncSummary>(`/profiles/${encodeURIComponent(profileId)}/sync/summary`),
        inventory("sources"),
        inventory("providers"),
        inventory("imports"),
        inventory("feed", "catalog"),
      ]);
      summaryMap = new Map(
        summary.categories.map((c) => [c.category, { generation: c.generation || 1, head: c.head }]),
      );
      feedCatalogs = feedRes.records;
      renderSection("sources-list", "sources", sourcesRes.records);
      renderSection("providers-list", "providers", providersRes.records);
      renderSection("imports-list", "imports", importsRes.records);
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not load inventory.", "error");
    }
  }

  void load().then(() => {
    const section = location.hash.slice(1);
    if (Object.hasOwn(inventoryCategories, section)) {
      document.getElementById(section)?.scrollIntoView();
    }
  });
}
