import { apiJson, escapeHtml, generateOpId, showNotice } from "../clientApi";
import type { PushOpOutcome, SyncSummary } from "../types";

interface TitleRow {
  titleId: string;
  title: string;
  kind: "movie" | "series";
  releaseYear: number | null;
  status: "watching" | "watched" | null;
  statusRev: number;
  rating: number | null;
  ratingRev: number;
  updatedAt: number;
}

export function initTitlesView(): void {
  const root = document.getElementById("titles-root");
  if (!root) return;
  const profileId = root.dataset.profileId || "";
  const listEl = document.getElementById("titles-list");
  const filterSelect = document.getElementById("titles-filter") as HTMLSelectElement;
  const sortSelect = document.getElementById("titles-sort") as HTMLSelectElement;
  const searchInput = document.getElementById("titles-search") as HTMLInputElement;
  const notice = document.getElementById("titles-notice");

  let rows: TitleRow[] = [];
  let generations: Record<string, { generation: number; head: number }> = {};

  function render(): void {
    if (!listEl) return;
    const filter = filterSelect.value;
    const q = searchInput.value.trim().toLowerCase();
    const visible = rows.filter((row) => {
      if (q && !row.title.toLowerCase().includes(q) && !row.titleId.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === "watching") return row.status === "watching";
      if (filter === "watched") return row.status === "watched";
      if (filter === "rated") return row.rating !== null;
      if (filter === "unrated") return row.rating === null;
      return true;
    });

    const sort = sortSelect.value;
    visible.sort((a, b) => {
      if (sort === "rating") return (b.rating ?? 0) - (a.rating ?? 0) || b.updatedAt - a.updatedAt;
      if (sort === "title") return a.title.localeCompare(b.title);
      return b.updatedAt - a.updatedAt;
    });

    if (visible.length === 0) {
      listEl.innerHTML = `<div class="px-5 py-10 text-center text-sm text-[#9e9996]">No matching titles found.</div>`;
      return;
    }

    listEl.innerHTML = visible
      .map(
        (row) => `
          <div class="acct-row flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div class="min-w-0">
              <div class="truncate text-sm font-semibold text-white">${escapeHtml(row.title)}${row.releaseYear ? ` <span class="acct-tnum font-normal text-[#787370]">(${row.releaseYear})</span>` : ""}</div>
              <div class="mt-0.5 text-xs capitalize text-[#787370]">${escapeHtml(row.kind)}</div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="inline-flex rounded-lg border border-white/[0.085] bg-[#0a0a0a] p-0.5">
                <button type="button" data-set-status="watching" data-id="${escapeHtml(row.titleId)}" class="rounded-md px-2.5 py-1 text-xs font-semibold transition ${row.status === "watching" ? "bg-[#ff8f70] text-[#1f0802]" : "text-[#9e9996] hover:text-white"}">Watching</button>
                <button type="button" data-set-status="watched" data-id="${escapeHtml(row.titleId)}" class="rounded-md px-2.5 py-1 text-xs font-semibold transition ${row.status === "watched" ? "bg-emerald-400 text-[#052e16]" : "text-[#9e9996] hover:text-white"}">Watched</button>
              </div>
              ${row.status ? `<button type="button" data-clear-status="${escapeHtml(row.titleId)}" class="acct-btn acct-btn-ghost acct-btn-sm">Clear</button>` : ""}
              <select data-set-rating="${escapeHtml(row.titleId)}" aria-label="Personal rating for ${escapeHtml(row.title)}" class="acct-select acct-tnum h-8 w-auto min-w-[84px] text-xs font-semibold">
                <option value="">Rate</option>
                ${Array.from({ length: 10 }, (_, idx) => {
                  const score = idx + 1;
                  return `<option value="${score}" ${row.rating === score ? "selected" : ""}>${score}/10</option>`;
                }).join("")}
              </select>
            </div>
          </div>`,
      )
      .join("");

    listEl.querySelectorAll<HTMLButtonElement>("[data-set-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id!;
        const state = btn.dataset.setStatus as "watching" | "watched";
        void mutateStatus(id, state);
      });
    });
    listEl.querySelectorAll<HTMLButtonElement>("[data-clear-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        void mutateStatus(btn.dataset.clearStatus!, null);
      });
    });
    listEl.querySelectorAll<HTMLSelectElement>("[data-set-rating]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const score = sel.value ? Number(sel.value) : null;
        void mutateRating(sel.dataset.setRating!, score);
      });
    });
  }

  async function mutateStatus(titleId: string, state: "watching" | "watched" | null): Promise<void> {
    const row = rows.find((r) => r.titleId === titleId);
    if (!row) return;
    const cat = generations.status || { generation: 1, head: 0 };
    try {
      const res = await apiJson<{ results: PushOpOutcome[] }>(
        `/profiles/${encodeURIComponent(profileId)}/sync/push`,
        {
          method: "POST",
          bodyObj: {
            operations: [
              {
                opId: generateOpId("status"),
                category: "status",
                generation: cat.generation,
                cursor: cat.head,
                kind: "status",
                recordId: titleId,
                baseRevision: row.statusRev,
                titleId: state ? titleId : null,
                payload: state ? { state } : null,
                deleted: state === null,
              },
            ],
          },
        },
      );
      const outcome = res.results[0];
      if (outcome.status === "accepted") {
        showNotice(notice, `Saved status for ${row.title}.`, "ok");
      } else {
        showNotice(notice, `Conflict detected (${outcome.status}). Refreshing latest value.`, "warn");
      }
      await load();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not update status.", "error");
    }
  }

  async function mutateRating(titleId: string, score: number | null): Promise<void> {
    const row = rows.find((r) => r.titleId === titleId);
    if (!row) return;
    const cat = generations.ratings || { generation: 1, head: 0 };
    try {
      const res = await apiJson<{ results: PushOpOutcome[] }>(
        `/profiles/${encodeURIComponent(profileId)}/sync/push`,
        {
          method: "POST",
          bodyObj: {
            operations: [
              {
                opId: generateOpId("rating"),
                category: "ratings",
                generation: cat.generation,
                cursor: cat.head,
                kind: "rating",
                recordId: titleId,
                baseRevision: row.ratingRev,
                titleId: score !== null ? titleId : null,
                payload: score !== null ? { score } : null,
                deleted: score === null,
              },
            ],
          },
        },
      );
      const outcome = res.results[0];
      if (outcome.status === "accepted") {
        showNotice(
          notice,
          score !== null ? `Rated ${row.title} ${score}/10.` : `Cleared rating for ${row.title}.`,
          "ok",
        );
      } else {
        showNotice(notice, `Conflict detected (${outcome.status}). Refreshing latest value.`, "warn");
      }
      await load();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not update rating.", "error");
    }
  }

  let loadId = 0;
  async function load(): Promise<void> {
    const request = ++loadId;
    const base = `/profiles/${encodeURIComponent(profileId)}`;
    try {
      const summary = await apiJson<SyncSummary>(`${base}/sync/summary`);
      const titles: TitleRow[] = [];
      let after = "";
      do {
        const page: { titles: TitleRow[]; next: string | null } = await apiJson(
          `${base}/media/titles?after=${encodeURIComponent(after)}`,
        );
        if (request !== loadId) return;
        titles.push(...page.titles);
        after = page.next ?? "";
      } while (after);
      generations = Object.fromEntries(
        summary.categories.map((c) => [c.category, { generation: c.generation || 1, head: c.head }]),
      );
      rows = titles;
      render();
    } catch (err) {
      showNotice(notice, err instanceof Error ? err.message : "Could not load titles.", "error");
    }
  }

  filterSelect.addEventListener("change", render);
  sortSelect.addEventListener("change", render);
  searchInput.addEventListener("input", render);
  void load();
}
